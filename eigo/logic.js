/* 英語ドリル — 採点と出題。画面には触らない（Node からは require('./logic.js')） */
(function(root){
'use strict';

/* ---------- 文字をそろえる ---------- */
function clean(s){
  return String(s == null ? '' : s)
    .replace(/[\u2018\u2019\u201B\u02BC\u2032\uFF07`´]/g, "'")
    .toLowerCase()
    .replace(/[.,?!;:"“”。、？！]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/* 's を is と読んでよい語（所有の 's にならない語） */
var IS_WORDS = { it:1, he:1, she:1, that:1, there:1, what:1, who:1, where:1, how:1, here:1 };
var SUFFIX = { m:'am', re:'are', ve:'have', ll:'will', d:'would' };

/* 1語を、短縮形を開いた語の並びにする。allS は名前などの 's も is と読む */
function openWord(w, allS){
  if (w === "can't" || w === 'cannot') return ['can','not'];
  if (w === "won't") return ['will','not'];
  if (w === "let's") return ['let','us'];
  var m;
  if ((m = /^(.+)n't$/.exec(w))) return [m[1], 'not'];
  if ((m = /^(.+)'(m|re|ve|ll|d)$/.exec(w))) return [m[1], SUFFIX[m[2]]];
  if ((m = /^(.+)'s$/.exec(w)) && (allS || IS_WORDS[m[1]])) return [m[1], 'is'];
  return [w];
}

/* 比べる単位の並び。src は元の何語目か */
function tokens(s, allS){
  var words = clean(s).split(' ').filter(Boolean), out = [];
  words.forEach(function(w, i){
    openWord(w, allS).forEach(function(t){ out.push({ t:t, src:i }); });
  });
  return out;
}
function joinT(a){ return a.map(function(x){ return x.t; }).join(' '); }

/* 打った答えが正解と同じか（短縮形は同じと見る） */
function same(input, answer){
  var k = joinT(tokens(answer, false));
  return joinT(tokens(input, false)) === k || joinT(tokens(input, true)) === k;
}

/* ---------- 型の展開  "if (you aren't|you're not) busy" ---------- */
function expandTemplate(t){
  var parts = String(t).split(/(\([^()]*\))/), out = [''];
  parts.forEach(function(p){
    var alts = (/^\([^()]*\)$/.test(p)) ? p.slice(1,-1).split('|') : [p];
    var next = [];
    out.forEach(function(h){ alts.forEach(function(a){ next.push(h + a); }); });
    if (next.length > 20000) next.length = 20000;
    out = next;
  });
  var seen = {}, res = [];
  out.forEach(function(s){
    s = s.replace(/\s+/g,' ').replace(/ ([,.?!])/g,'$1').trim();
    if (s && !seen[s]) { seen[s] = 1; res.push(s); }
  });
  return res;
}

/* ---------- 文字の違い ---------- */
/* 編集の道のり（となりの入れかえは1）。印のために、どの字が合わないかも返す */
function charDiff(a, b){
  var n = a.length, m = b.length, d = [], i, j;
  for (i = 0; i <= n; i++){ d[i] = [i]; }
  for (j = 0; j <= m; j++){ d[0][j] = j; }
  for (i = 1; i <= n; i++) for (j = 1; j <= m; j++){
    var c = a.charAt(i-1) === b.charAt(j-1) ? 0 : 1;
    d[i][j] = Math.min(d[i-1][j]+1, d[i][j-1]+1, d[i-1][j-1]+c);
    if (i>1 && j>1 && a.charAt(i-1)===b.charAt(j-2) && a.charAt(i-2)===b.charAt(j-1))
      d[i][j] = Math.min(d[i][j], d[i-2][j-2]+1);
  }
  var badA = {}, badB = {};
  i = n; j = m;
  while (i>0 || j>0){
    if (i>0 && j>0 && a.charAt(i-1)===b.charAt(j-1) && d[i][j]===d[i-1][j-1]){ i--; j--; }
    else if (i>1 && j>1 && a.charAt(i-1)===b.charAt(j-2) && a.charAt(i-2)===b.charAt(j-1) && d[i][j]===d[i-2][j-2]+1){
      badA[i-1]=badA[i-2]=badB[j-1]=badB[j-2]=true; i-=2; j-=2; }
    else if (i>0 && j>0 && d[i][j]===d[i-1][j-1]+1){ badA[i-1]=true; badB[j-1]=true; i--; j--; }
    else if (i>0 && d[i][j]===d[i-1][j]+1){ badA[i-1]=true; i--; }
    else { badB[j-1]=true; j--; }
  }
  return { dist:d[n][m], badA:badA, badB:badB };
}

/* 不規則に変わる動詞。無いと give と gave を「つづりが惜しい」と言ってしまう */
var VERBS = ('be is am are was were been being/have has had/go went gone/come came/become became/run ran/give gave given/take took taken/' +
  'make made/get got gotten/forget forgot forgotten/see saw seen/eat ate eaten/drink drank drunk/sing sang sung/swim swam swum/' +
  'ring rang rung/begin began begun/sit sat/win won/write wrote written/ride rode ridden/drive drove driven/rise rose risen/' +
  'speak spoke spoken/break broke broken/steal stole stolen/wake woke woken/choose chose chosen/know knew known/grow grew grown/' +
  'throw threw thrown/fly flew flown/draw drew drawn/wear wore worn/show showed shown/fall fell fallen/feel felt/keep kept/' +
  'sleep slept/leave left/meet met/lose lost/build built/send sent/spend spent/lend lent/buy bought/bring brought/think thought/' +
  'teach taught/catch caught/fight fought/find found/hear heard/hold held/say said/pay paid/sell sold/tell told/stand stood/' +
  'understand understood/mean meant/shine shone/lead led/feed fed/hang hung/lie lay lain/do does did done doing/bite bit bitten/hide hid hidden').split('/').map(function(x){ return x.split(' '); });
/* VERBS に、もとの形の -s と -ing を足したもの（makes と made も形の違い） */
var VERB_FORMS = VERBS.map(function(x){
  var w = x[0];
  if (/^(be|have|do)$/.test(w)) return x;
  return x.concat(/(s|sh|ch|x|o)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0,-1) + 'ies' : w + 's',
    /ie$/.test(w) ? w.slice(0,-2) + 'ying' : /[^e]e$/.test(w) ? w.slice(0,-1) + 'ing' :
    /[^aeiou][aeiou][bdgmnpt]$/.test(w) ? w + w.slice(-1) + 'ing' : w + 'ing');
});
/* つづりではなく「形」の違い（複数形・三単現・過去形・-ing・do/does など） */
var FORM_SETS = [['do','does','did'],["don't","doesn't","didn't"],['is','am','are','was','were'],
  ["isn't","aren't","wasn't","weren't"],['a','an','the'],['this','these'],['that','those'],
  ['i','my','me','mine'],['you','your','yours'],['he','she','his','him','her','hers'],['it','its',"it's"],['they','their','them','theirs'],['we','our','us','ours'],['who','whose','whom']]
  .concat(VERBS, ('child children/man men/woman women/person people/tooth teeth/foot feet/mouse mice/leaf leaves/knife knives/wife wives/life lives/' +
  'sun sunny/rain rainy/cloud cloudy/snow snowy/wind windy/good well better best/bad worse worst/many much more most/little less least').split('/').map(function(x){ return x.split(' '); }));
function together(sets, a, b){ return sets.some(function(s){ return s.indexOf(a)>=0 && s.indexOf(b)>=0; }); }
function inSet(a, b){ return together(FORM_SETS, a, b); }
function formDiff(a, b){
  if (a === b) return false;
  if (inSet(a, b) || together(VERB_FORMS, a, b)) return true;
  function forms(w){
    var f = [w, w+'s', w+"'s", w+'es', w+'ed', w+'ing', w+'er', w+'est', w+'ly'];
    if (/y$/.test(w)) f.push(w.slice(0,-1)+'ies', w.slice(0,-1)+'ied', w.slice(0,-1)+'ier', w.slice(0,-1)+'iest', w.slice(0,-1)+'ily');
    if (/e$/.test(w)) f.push(w+'d', w+'r', w+'st', w.slice(0,-1)+'ing');
    var last = w.charAt(w.length-1);
    if (/[bdgmnpt]/.test(last)) f.push(w+last+'ing', w+last+'ed', w+last+'er');
    return f;
  }
  var short = a.length <= b.length ? a : b, long = short === a ? b : a;
  if (forms(short).indexOf(long) >= 0) return true;
  /* 比べる形どうし（taller と tallest・easier と easily） */
  var c = COMP.exec(a), e = COMP.exec(b);
  if (c && e && c[1] === e[1] && c[2] !== e[2]) return true;
  /* 同じ動詞の2つの形（plays と played）。語尾が同じ種類（studyed と studied）はつづりの違い */
  var m = SUF.exec(a);
  return !!m && SUF.test(b) && !sameEnding(a, b) && forms(m[1]).indexOf(b) >= 0;
}
var SUF = /^(.{2,}?)('s|s|es|ed|ing)$/, COMP = /^(.{2,}?)(er|est|ly)$/;
function sameEnding(a, b){
  var m = SUF.exec(a), k = SUF.exec(b);
  return !!m && !!k && m[2].replace('es','s') === k[2].replace('es','s');
}
function nearWord(a, b){
  if (a === b || formDiff(a, b)) return false;
  var d = charDiff(a, b).dist;
  return d <= 2 && d * 2 < Math.max(a.length, b.length);
}

/* ---------- 打つ答え（動詞・単語・聞き取りの空所） ---------- */
/* others は、別の語として知っている語（{語:true}）。それを打ったのなら、つづりの違いとは言わない */
function gradeTyped(input, answers, base, others){
  var list = [].concat(answers).filter(function(x){ return x != null && x !== ''; }).map(String);
  if (list.some(function(a){ return same(input, a); })) return { ok:true };
  var mine = clean(input), best = null;
  list.forEach(function(a){
    var k = clean(a), d = charDiff(mine, k);
    if (!best || d.dist < best.d.dist) best = { a:a, k:k, d:d };
  });
  if (!best) return { ok:false };
  var w1 = mine.split(' '), w2 = best.k.split(' ');
  var near = false, form = false;
  /* もとの動詞のままか、その形を変えたものか（maked → made は形の違い。studyed → studied はつづりの違い） */
  var bases = clean(base).split(' ').filter(function(w){ return w && w !== 'not'; });
  function fromBase(w){ return bases.some(function(b){ return w === b || formDiff(w, b); }); }
  function wrongForm(w, k){
    if (formDiff(w, k)) return true;
    return fromBase(w) && !(sameEnding(w, k) && !bases.some(function(b){ return inSet(b, k); }));
  }
  if (mine && w1.length === w2.length){
    var diffs = [];
    w1.forEach(function(w,i){ if (w !== w2[i]) diffs.push([w,w2[i]]); });
    form = diffs.some(function(p){ return wrongForm(p[0],p[1]); });
    near = !form && best.d.dist <= 2 && diffs.every(function(p){ return nearWord(p[0],p[1]); });
  } else if (mine){
    near = best.d.dist <= 2 && best.d.dist * 3 < best.k.length && mine.replace(/ /g,'') === best.k.replace(/ /g,'');
    form = !near && w1.some(fromBase);
  }
  var other = !form && !!(others && others[mine]);
  if (other) near = false;
  return { ok:false, near:near, form:form, other:other, input:mine, answer:best.k, shown:best.a, badInput:best.d.badA, badAnswer:best.d.badB };
}

/* ---------- 日本語を英文に ---------- */
/* 同じ語を最も多く順に対応させる（LCS） */
function align(a, b){
  var n = a.length, m = b.length, L = [], i, j;
  for (i = n; i >= 0; i--){ L[i] = []; for (j = m; j >= 0; j--){
    L[i][j] = (i===n || j===m) ? 0 : (a[i].t===b[j].t ? L[i+1][j+1]+1 : Math.max(L[i+1][j], L[i][j+1]));
  }}
  var pairs = []; i = 0; j = 0;
  while (i<n && j<m){
    if (a[i].t===b[j].t && L[i][j]===L[i+1][j+1]+1){ pairs.push([i,j]); i++; j++; }
    else if (L[i+1][j] >= L[i][j+1]) i++; else j++;
  }
  return pairs;
}

function gradeWrite(input, templates, tags){
  var keys = [];
  [].concat(templates).forEach(function(t){ keys = keys.concat(expandTemplate(t)); });
  var mineA = tokens(input, false), mineB = tokens(input, true), best = null;
  for (var x = 0; x < keys.length; x++){
    var key = tokens(keys[x], false), ks = joinT(key);
    if (joinT(mineA) === ks || joinT(mineB) === ks){ return { score:10, ok:true, answer:keys[x], mine:[], key:[], notes:[] }; }
    var p = align(mineA, key);
    var sc = p.length / Math.max(mineA.length, key.length, 1);
    var extra = mineA.length + key.length - 2*p.length;
    if (!best || sc > best.sc || (sc === best.sc && extra < best.extra)) best = { sc:sc, extra:extra, p:p, key:key, text:keys[x] };
  }
  if (!best) return { score:0, ok:false, answer:'', mine:[], key:[], notes:[] };

  var mine = mineA, key2 = best.key, mc = [], kc = [], subs = [], pi = -1, pj = -1;
  best.p.concat([[mine.length, key2.length]]).forEach(function(q){
    var gi = [], gj = [], i, j;
    for (i = pi+1; i < q[0]; i++) gi.push(i);
    for (j = pj+1; j < q[1]; j++) gj.push(j);
    var k = Math.min(gi.length, gj.length);
    for (i = 0; i < k; i++){ mc[gi[i]] = 'diff'; kc[gj[i]] = 'diff'; subs.push([mine[gi[i]].t, key2[gj[i]].t, gi[i], gj[i]]); }
    for (i = k; i < gi.length; i++) mc[gi[i]] = 'extra';
    for (j = k; j < gj.length; j++) kc[gj[j]] = 'miss';
    pi = q[0]; pj = q[1];
  });

  /* 同じ語が「余った」「足りない」の両方にあれば、語の順の違い */
  var left = {};
  mine.forEach(function(tk,i){ if (mc[i]) left[tk.t] = (left[tk.t]||0) + 1; });
  var moved = {};
  key2.forEach(function(tk,j){ if (kc[j] && left[tk.t] > 0){ left[tk.t]--; moved[tk.t] = true; } });

  var notes = [], add = function(s){ if (notes.indexOf(s) < 0) notes.push(s); };
  if (Object.keys(moved).length) add('語の順（' + Object.keys(moved).join('・') + '）');
  var against = {};   /* 正解の語の番号 → 代わりに打った語 */
  subs.forEach(function(s){
    against[s[3]] = s[0];
    if (nearWord(s[0], s[1])){ mc[s[2]] = kc[s[3]] = 'spell'; add('つづりが惜しい（' + keyWord(s[3]) + '）'); }
  });
  /* 要点の語を名指しして言う。「過去形」とだけ言うと、動詞をまちがえた時（visited と went など）に食い違う */
  (tags || []).forEach(function(tag){
    var words = {};
    [].concat(tag.w || []).forEach(function(w){ tokens(w, false).forEach(function(t){ words[t.t] = true; }); });
    var j = -1;
    key2.some(function(tk,n){ if (kc[n] && kc[n] !== 'spell' && !moved[tk.t] && words[tk.t]){ j = n; return true; } return false; });
    if (j < 0) return;
    var lab = tag.label || '', miss = kc[j] === 'miss';
    /* 語が無い・形がちがう時は、つづりの話ではない */
    if (/のつづり/.test(lab)) lab = miss ? '' : formDiff(against[j] || '', key2[j].t) ? '語の形' : lab;
    add('「' + keyWord(j) + '」' + (miss ? 'が足りない' : 'の所') + (lab ? '：' + lab : ''));
  });

  function wordsOf(src){ return String(src).replace(/\s+/g,' ').trim().split(' ').filter(function(w){ return clean(w); }); }
  function keyWord(j){ return (wordsOf(best.text)[key2[j].src] || key2[j].t).replace(/[.,?!;:]+$/, ''); }
  /* 画面に出す形（元の語ごと） */
  function byWord(src, toks, cls){
    return wordsOf(src).map(function(w, i){
      var c = '';
      toks.forEach(function(tk, j){ if (tk.src === i && cls[j]) c = cls[j]; });
      return { w:w, c:c };
    });
  }
  var shownMine = String(input).replace(/[.,?!;:]/g,' ');
  return {
    score: Math.min(9, Math.floor(best.sc * 10)), ok:false, answer:best.text,
    mine: byWord(shownMine, mine, mc), key: byWord(best.text, key2, kc), notes:notes
  };
}

/* ---------- 並べかえ ---------- */
function cardLine(cards){
  return [].concat(cards).join(' ').replace(/[\u2019\u2018]/g,"'").toLowerCase().replace(/\s+/g,' ').trim();
}
function gradeReorder(chosen, ans){
  var mine = cardLine(chosen);
  return [].concat(ans).some(function(a){ return cardLine(a) === mine; });
}
/* pre・カード・post を1つの文にする */
function sentence(pre, cards, post){
  var s = [pre||''].concat(cards).concat([post||'']).join(' ')
    .replace(/\s+/g,' ').replace(/ ([,.?!;:])/g,'$1').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ---------- 出題とレベル ---------- */
var LV_MAX = 5, WIN = 10;

function newState(){ return { level:1, win:[], total:0, ok:0, seen:{}, retry:[], run:0, n:0, cur:null, last:null }; }
function isMap(o){ return !!o && typeof o === 'object' && !Array.isArray(o); }
function loadState(o){
  var s = newState();
  if (!o || typeof o !== 'object') return s;
  if (o.level >= 1 && o.level <= LV_MAX) s.level = Math.floor(o.level);
  if (Array.isArray(o.win)) s.win = o.win.slice(-WIN);
  s.total = o.total || 0; s.ok = o.ok || 0; s.n = o.n || 0; s.run = o.run || 0;
  /* 形の違うものは捨てる（そのまま使うと、そのメニューが開けなくなる） */
  if (isMap(o.seen)) Object.keys(o.seen).forEach(function(k){
    if (Array.isArray(o.seen[k])) s.seen[k] = o.seen[k];
  });
  if (Array.isArray(o.retry)) s.retry = o.retry.filter(function(r){ return r && r.id; });
  if (o.cur && o.cur.id) s.cur = o.cur;
  s.last = o.last || null;
  return s;
}

function usable(q, term3){ return term3 || q.term !== 3; }

/* その時のレベルに問題が無ければ、いちばん近いレベル（同じ近さなら下） */
function levelPool(list, level){
  for (var d = 0; d < LV_MAX; d++){
    var lows = [level - d, level + d];
    for (var i = 0; i < 2; i++){
      var p = list.filter(function(q){ return q.lv === lows[i]; });
      if (p.length) return { lv:lows[i], list:p };
    }
  }
  return { lv:level, list:list };
}

/* 次の問題を選ぶ。返すのは { q, retry }。出せる問題が1つも無ければ null。
   can は、いま出せる問題かどうか（オフラインで音が無いなど）。出せない問題の控えは残す */
function pick(st, questions, term3, rng, can){
  rng = rng || Math.random;
  var list = questions.filter(function(q){ return usable(q, term3) && (!can || can(q)); });
  var byId = {}; list.forEach(function(q){ byId[q.id] = q; });
  if (!list.length) return null;   /* 音の一覧が読めない時など。待っている問題の控えは消さない */
  var exists = {}; questions.forEach(function(q){ exists[q.id] = true; });
  st.retry = st.retry.filter(function(r){ return exists[r.id]; });

  /* 出したまま答えていない問題は、もう一度同じものを出す */
  if (st.cur && byId[st.cur.id] && (st.cur.retry || st.cur.level === st.level)){
    return { q:byId[st.cur.id], retry:!!st.cur.retry };
  }

  /* 出し直しが2回続いたら、新しい問題を1つはさむ。はさまないと、まちがいが多い時に
     同じ数問だけが回り、レベルに数える問題が出ず、レベルも下がらない */
  var due = st.run >= 2 ? null : st.retry.filter(function(r){ return byId[r.id] && r.at <= st.n; })
    .sort(function(a,b){ return a.at - b.at; })[0];
  if (due){ st.cur = { id:due.id, retry:true }; return { q:byId[due.id], retry:true }; }

  var waiting = {}; st.retry.forEach(function(r){ waiting[r.id] = true; });
  var pool = levelPool(list, st.level);
  function hadOf(lv){
    var had = {}; (st.seen[lv] || []).forEach(function(id){ had[id] = true; });
    return had;
  }
  var had = hadOf(pool.lv);
  var fresh = pool.list.filter(function(q){ return !had[q.id] && !waiting[q.id]; });
  if (!fresh.length && pool.list.every(function(q){ return had[q.id]; })){
    /* このレベルは一回り出した。下のレベルのまだ出ていない問題を、近いレベルから出す */
    for (var lv = pool.lv - 1; lv >= 1 && !fresh.length; lv--){
      var low = hadOf(lv);
      fresh = list.filter(function(q){ return q.lv === lv && !low[q.id] && !waiting[q.id]; });
    }
    if (!fresh.length){
      /* このレベル以下を全部出した。控えを消して一回りをやり直す。
         今は出せない問題（3学期を切っている間など）の控えは残す */
      for (var k = 1; k <= pool.lv; k++){
        st.seen[k] = (st.seen[k] || []).filter(function(id){ return !byId[id]; });
      }
      had = {};
      fresh = pool.list.filter(function(q){ return !waiting[q.id] && q.id !== st.last; });
    }
  }
  /* このレベルのまだ出ていない分が出し直し待ちだけなら、待っている分を先に出す */
  if (!fresh.length) fresh = pool.list.filter(function(q){ return waiting[q.id] && !had[q.id] && q.id !== st.last; });
  if (!fresh.length) fresh = pool.list.filter(function(q){ return q.id !== st.last; });
  if (!fresh.length) fresh = pool.list;
  var q = fresh[Math.floor(rng() * fresh.length)];
  var isRetry = !!waiting[q.id];
  st.cur = { id:q.id, retry:isRetry, level:st.level };
  return { q:q, retry:isRetry };
}

/* 答えを記録する。返すのはお知らせの文 */
function record(st, q, correct, isRetry, rng){
  rng = rng || Math.random;
  st.n++; st.total++; if (correct) st.ok++;
  st.cur = null; st.last = q.id;
  st.run = isRetry ? st.run + 1 : 0;
  var arr = st.seen[q.lv] || (st.seen[q.lv] = []);
  if (arr.indexOf(q.id) < 0) arr.push(q.id);
  st.retry = st.retry.filter(function(r){ return r.id !== q.id; });
  if (!correct) st.retry.push({ id:q.id, at: st.n + 3 + Math.floor(rng() * 3) });  /* 間に3〜5問 */
  if (isRetry) return '';

  var note = '';
  st.win.push(!!correct);
  if (st.win.length >= WIN){
    var c = st.win.filter(Boolean).length;
    if (c >= 9){
      if (st.level < LV_MAX){ st.level++; st.win = []; note = 'レベルアップ！ Level ' + st.level + ' へ'; }
      else { st.win = []; note = 'Level ' + LV_MAX + ' を維持中。この調子！'; }
    } else if (c <= 5){
      if (st.level > 1){ st.level--; st.win = []; note = 'Level ' + st.level + ' に戻って基礎固めをしよう'; }
      else { st.win = []; note = 'Level 1 でもう少し練習しよう'; }
    } else st.win.shift();
  }
  return note;
}

/* 出せない問題（音が無いなど）を、数えずに飛ばす */
function skip(st, q){
  st.cur = null; st.last = q.id; st.n++;
  var arr = st.seen[q.lv] || (st.seen[q.lv] = []);
  if (arr.indexOf(q.id) < 0) arr.push(q.id);
  st.retry = st.retry.filter(function(r){ return r.id !== q.id; });
}

function shuffle(a, rng){
  rng = rng || Math.random;
  a = a.slice();
  for (var i = a.length - 1; i > 0; i--){ var j = Math.floor(rng() * (i+1)), t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

/* 並べかえのカードを混ぜる。余りを除いた並びが、初めから正解の順にならないようにする */
function shuffleCards(cards, extra, ans, rng){
  var all = cards.concat(extra || []), out, i;
  for (i = 0; i < 50; i++){
    out = shuffle(all, rng);
    var left = (extra || []).slice();
    var rest = out.filter(function(c){ var k = left.indexOf(c); if (k < 0) return true; left.splice(k, 1); return false; });
    if (!gradeReorder(rest, ans)) return out;
  }
  return out;
}

/* ---------- 単語とつづり（周回） ----------
   レベルは10。データの lv 1〜5 を id の順に前半・後半に分ける。
   1周目はそのレベルの語を全部、2周目からはまちがえた語だけ。まちがえた語が無くなったら次のレベル。
   語ごとの控え stat[id] = [出た回数, 正解の回数, 最後に出た日, 最後の結果, まちがえた語か] */
var W_MAX = 10, REVIEW_TURNS = { 3:1, 8:1 };

function num(id){ return parseInt(String(id).replace(/\D/g, ''), 10) || 0; }
function wordLevels(words){
  var by = {}, out = {};
  words.forEach(function(w){ (by[w.lv] || (by[w.lv] = [])).push(w.id); });
  Object.keys(by).forEach(function(lv){
    /* 番号の数の順（文字の順だと w1000 が w101 の前に来る） */
    var ids = by[lv].sort(function(a, b){ return num(a) - num(b); }), half = Math.ceil(ids.length / 2);
    ids.forEach(function(id, i){ out[id] = lv * 2 - (i < half ? 1 : 0); });
  });
  return out;
}
function newWords(){ return { level:1, round:1, queue:[], stat:{}, turn:0, n:0, last:null, lastKind:null, cur:null }; }
function loadWords(o){
  var s = newWords();
  if (!o || typeof o !== 'object' || !isMap(o.stat)) return s;
  if (o.level >= 1 && o.level <= W_MAX + 1) s.level = Math.floor(o.level);
  s.round = o.round >= 1 ? Math.floor(o.round) : 1;
  if (Array.isArray(o.queue)) s.queue = o.queue;
  Object.keys(o.stat).forEach(function(id){
    if (Array.isArray(o.stat[id]) && o.stat[id].length >= 5) s.stat[id] = o.stat[id];
  });
  s.turn = o.turn || 0; s.n = o.n || 0;
  s.last = o.last || null; s.lastKind = o.lastKind || null;
  if (o.cur && o.cur.id) s.cur = o.cur;
  return s;
}
/* いま数える語。3学期を切っている間、その語は残りにもまちがえた語にも数えない */
function wordView(st, words, term3){
  var lv = wordLevels(words);
  var list = words.filter(function(w){ return usable(w, term3); });
  var wrong = list.filter(function(w){ var s = st.stat[w.id]; return s && s[4]; });
  var unseen = list.filter(function(w){ return !st.stat[w.id] && lv[w.id] <= st.level; });
  var queued = {}; st.queue.forEach(function(id){ queued[id] = true; });
  var remain = st.level > W_MAX || st.round === 1 ? unseen : wrong.filter(function(w){ return queued[w.id]; });
  return { lv:lv, list:list, wrong:wrong, unseen:unseen, remain:remain };
}
/* 周と レベルを進める。返すのはお知らせ */
function advance(st, words, term3){
  var note = '';
  while (st.level <= W_MAX){
    var v = wordView(st, words, term3);
    if (v.remain.length) break;
    if (!v.wrong.length){
      st.level++; st.round = 1; st.queue = [];
      note = st.level > W_MAX ? '全部のレベルが終わりました！' : 'レベル' + st.level + ' に上がりました！';
    } else {
      st.round++; st.queue = v.wrong.map(function(w){ return w.id; });
      note = st.round + '周目へ（まちがえた語 ' + v.wrong.length + '）';
      break;
    }
  }
  return note;
}

/* 次の語。返すのは { q, kind:'new'|'wrong'|'review', note }。day は日の番号 */
function pickWord(st, words, term3, day, rng){
  rng = rng || Math.random;
  if (!words.some(function(w){ return usable(w, term3); })) return null;
  var note = advance(st, words, term3);
  var v = wordView(st, words, term3), done = st.level > W_MAX;
  var byId = {}; v.list.forEach(function(w){ byId[w.id] = w; });
  if (st.cur && byId[st.cur.id]) return { q:byId[st.cur.id], kind:st.cur.kind, note:note };

  function any(a){ return a[Math.floor(rng() * a.length)]; }
  function oldest(a){
    if (!a.length) return null;
    var min = Math.min.apply(null, a.map(function(w){ return st.stat[w.id][2]; }));
    return any(a.filter(function(w){ return st.stat[w.id][2] === min; }));
  }
  /* 復習：前に正解した語を、日がたった順に */
  function review(todayToo){
    return oldest(v.list.filter(function(w){
      var s = st.stat[w.id];
      return s && s[3] && !s[4] && w.id !== st.last && (done || v.lv[w.id] <= st.level) && (todayToo || s[2] !== day);
    }));
  }
  function notLast(a){ var b = a.filter(function(w){ return w.id !== st.last; }); return b.length ? any(b) : null; }

  var q = null, kind = null, turn = st.turn++ % 10;
  function take(w, k){ if (!q && w){ q = w; kind = k; } }
  if (done){
    take(v.unseen.length ? any(v.unseen) : null, 'new');
    var w = v.wrong.filter(function(x){ return x.id !== st.last; });
    if (st.lastKind !== 'wrong') take(oldest(w), 'wrong');
    take(review(false), 'review');
    take(oldest(w), 'wrong');
    take(review(true), 'review');
    take(any(v.wrong.length ? v.wrong : v.list), v.wrong.length ? 'wrong' : 'review');
  } else {
    var k = st.round === 1 ? 'new' : 'wrong';
    if (REVIEW_TURNS[turn]) take(review(false), 'review');
    /* まちがえた語が少ないときは、間に別の語をはさむ */
    if (st.round > 1 && v.wrong.length <= 3 && st.lastKind === 'wrong'){
      take(review(false), 'review'); take(review(true), 'review');
    }
    take(notLast(v.remain), k);
    take(review(false), 'review'); take(review(true), 'review');
    take(any(v.remain), k);
  }
  if (!q) return null;
  st.cur = { id:q.id, kind:kind };
  return { q:q, kind:kind, note:note };
}

function recordWord(st, words, term3, q, correct, day){
  var s = st.stat[q.id] || [0,0,0,0,0];
  st.stat[q.id] = [s[0] + 1, s[1] + (correct ? 1 : 0), day, correct ? 1 : 0, correct ? 0 : 1];
  st.n++; st.last = q.id; st.lastKind = st.cur ? st.cur.kind : null; st.cur = null;
  st.queue = st.queue.filter(function(id){ return id !== q.id; });
  return advance(st, words, term3);
}
/* 音が無いなどで飛ばす。数えないので、あとでまた出る */
function skipWord(st, q){ st.last = q.id; st.lastKind = st.cur ? st.cur.kind : null; st.cur = null; }

/* 画面の上に出す、いまの位置 */
function wordStatus(st, words, term3){
  var v = wordView(st, words, term3);
  if (st.level > W_MAX) return { level:'全レベル終了', text:'復習中　まちがえた語 ' + v.wrong.length };
  var text;
  if (st.round === 1){
    var seen = v.list.filter(function(w){ return v.lv[w.id] === st.level && st.stat[w.id]; }).length;
    text = '1周目 ' + seen + '/' + (seen + v.remain.length);
  } else text = st.round + '周目 のこり ' + v.remain.length;
  return { level:'レベル' + st.level, text:text + '　まちがえた語 ' + v.wrong.length };
}

/* ---------- 期末対策（形の混ざった問題の周回） ----------
   レベルは無い。1周目は全部、2周目からはまちがえた問題だけ。まちがえた問題が無くなったら控えを消して初めから。
   ids はいまの周で出す順、done はいまの周で答えた問題、stat[id] は最後の結果（1＝正解・0＝まちがい） */
function newFinal(){ return { round:1, ids:[], done:{}, stat:{}, n:0 }; }
function loadFinal(o){
  var s = newFinal();
  if (!o || typeof o !== 'object' || !isMap(o.stat)) return s;
  s.round = o.round >= 1 ? Math.floor(o.round) : 1;
  if (Array.isArray(o.ids)) s.ids = o.ids;
  if (isMap(o.done)) s.done = o.done;
  s.stat = o.stat; s.n = o.n || 0;
  return s;
}
/* 出す順。同じ長文の問いは1まとまり（番号の順）にし、各形を全体にならして、同じ形が続かないようにする */
function finalOrder(list, rng){
  rng = rng || Math.random;
  var kinds = {}, texts = {};
  list.slice().sort(function(a, b){ return num(a.id) - num(b.id); }).forEach(function(q){
    var units = kinds[q.kind] || (kinds[q.kind] = []);
    if (q.kind !== 'read') units.push([q.id]);
    else if (texts[q.text]) texts[q.text].push(q.id);
    else units.push(texts[q.text] = [q.id]);
  });
  var rows = Object.keys(kinds).map(function(k){
    var units = shuffle(kinds[k], rng);
    return { kind:k, units:units.map(function(u, i){ return { ids:u, at:(i + rng()) / units.length }; }) };
  });
  var out = [], prev = null;
  function first(a){ return a.sort(function(x, y){ return x.units[0].at - y.units[0].at; })[0]; }
  for (;;){
    var left = rows.filter(function(r){ return r.units.length; });
    if (!left.length) return out;
    var r = first(left.filter(function(x){ return x.kind !== prev; })) || first(left);
    out = out.concat(r.units.shift().ids);
    prev = r.kind;
  }
}
/* まだ一度も答えていない、順番に無い問題（初回と、あとから増えた分）を足す */
function syncFinal(st, list, rng){
  var has = {}; st.ids.forEach(function(id){ has[id] = true; });
  var more = list.filter(function(q){ return !has[q.id] && st.stat[q.id] === undefined; });
  if (!more.length) return;
  var byId = {}; list.forEach(function(q){ byId[q.id] = q; });
  finalOrder(more, rng).forEach(function(id){
    var q = byId[id], at = st.ids.length;
    if (q.kind === 'read') st.ids.forEach(function(x, i){
      if (!st.done[x] && byId[x] && byId[x].text === q.text) at = i + 1;
    });
    st.ids.splice(at, 0, id);
  });
}
function finalView(st, list){
  var byId = {}; list.forEach(function(q){ byId[q.id] = q; });
  var round = st.ids.filter(function(id){ return byId[id]; });
  return { round:round.map(function(id){ return byId[id]; }),
    remain:round.filter(function(id){ return !st.done[id]; }).map(function(id){ return byId[id]; }),
    wrong:list.filter(function(q){ return st.stat[q.id] === 0; }) };
}
var FINAL_CLEAR = '全部できた！';
/* いまの周が終わっていれば進める。返すのはお知らせ */
function advanceFinal(st, list, rng){
  var v = finalView(st, list);
  if (v.remain.length || !list.length) return '';
  if (v.wrong.length){
    st.round++; st.ids = finalOrder(v.wrong, rng); st.done = {};
    return st.round + '周目へ（まちがえた問題 ' + v.wrong.length + '）';
  }
  if (!Object.keys(st.stat).length) return '';
  st.round = 1; st.ids = []; st.done = {}; st.stat = {};
  return FINAL_CLEAR;
}
/* 次の問題。返すのは { q, note }。can は、いま出せるか（出せない問題は順番に残す） */
function pickFinal(st, list, rng, can){
  syncFinal(st, list, rng);
  var note = advanceFinal(st, list, rng);
  if (note === FINAL_CLEAR) syncFinal(st, list, rng);
  var q = finalView(st, list).remain.filter(function(x){ return !can || can(x); })[0];
  return q ? { q:q, note:note } : null;
}
function recordFinal(st, list, q, correct, rng){
  st.stat[q.id] = correct ? 1 : 0;
  st.done[q.id] = 1; st.n++;
  syncFinal(st, list, rng);
  return advanceFinal(st, list, rng);
}
/* 音が無いなどで飛ばす。数えず、いまの周の後ろに回す */
function skipFinal(st, q){
  var i = st.ids.indexOf(q.id);
  if (i >= 0){ st.ids.splice(i, 1); st.ids.push(q.id); }
}
function finalStatus(st, list){
  var v = finalView(st, list), total = st.ids.length ? v.round.length : list.length;
  var done = st.ids.length ? v.round.length - v.remain.length : 0;
  return { level:st.round + '周目', text:done + '/' + total + '　まちがえた ' + v.wrong.length };
}

var API = { clean:clean, tokens:tokens, same:same, expandTemplate:expandTemplate, charDiff:charDiff,
  formDiff:formDiff, gradeTyped:gradeTyped, gradeWrite:gradeWrite, gradeReorder:gradeReorder, sentence:sentence,
  newState:newState, loadState:loadState, pick:pick, record:record, skip:skip, shuffle:shuffle, shuffleCards:shuffleCards, wordLevels:wordLevels, newWords:newWords, loadWords:loadWords,
  pickWord:pickWord, recordWord:recordWord, skipWord:skipWord, wordStatus:wordStatus,
  newFinal:newFinal, loadFinal:loadFinal, finalOrder:finalOrder, pickFinal:pickFinal, recordFinal:recordFinal, skipFinal:skipFinal,
  finalStatus:finalStatus, FINAL_CLEAR:FINAL_CLEAR, W_MAX:W_MAX, LV_MAX:LV_MAX };

if (typeof module !== 'undefined' && module.exports) module.exports = API;
else root.EigoLogic = API;
})(this);
