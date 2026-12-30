/* 英語ドリル — 画面・専用キーボード・音 */
(function(){
'use strict';
var L = window.EigoLogic;
var $ = function(id){ return document.getElementById(id); };

var MENUS = [
  { key:'verb',    name:'動詞の形',         color:'#2563eb', desc:'過去形・三単現・to と ing などの形を選ぶ・打つ' },
  { key:'reorder', name:'並べかえ',         color:'#0f766e', desc:'語のカードを正しい順にならべる' },
  { key:'words',   name:'単語とつづり',     color:'#6d28d9', desc:'意味と文から、または音を聞いて、単語を書く' },
  { key:'write',   name:'日本語を英文に',   color:'#b45309', desc:'文の続きを英語で書く。部分点つき' },
  { key:'trans',   name:'日本語訳を選ぶ',   color:'#be185d', desc:'英文を読んで、正しい訳を4つから選ぶ' },
  { key:'listen',  name:'リスニング',       color:'#0369a1', desc:'聞いて選ぶ・順にならべる・空所を書く' },
  { key:'final',   name:'3学期の期末対策',  color:'#4d7c0f', desc:'長文・会話もふくむ、7つの形がまざった問題' }
];

function el(tag, cls, text){
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function add(parent){ for (var i=1;i<arguments.length;i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }

/* ---------- 保存 ---------- */
function get(k){ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } }
function put(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
/* 書いて読み返せるか。できない端末では、閉じると進み具合が消える */
function canKeep(){
  try{
    localStorage.setItem('eigo-test', '1');
    var ok = localStorage.getItem('eigo-test') === '1';
    localStorage.removeItem('eigo-test');
    return ok;
  }catch(e){ return false; }
}
var term3 = get('eigo-term3') !== false;
var states = {};
function stateOf(m){
  var load = m === 'words' ? L.loadWords : m === 'final' ? L.loadFinal : L.loadState;
  return states[m] || (states[m] = load(get('eigo-' + m + '-v1')));
}
/* 今日の日の番号（端末の日付） */
function today(){ var d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
function saveState(m){ put('eigo-' + m + '-v1', states[m]); }

/* ---------- データ ---------- */
var dataCache = {};
function loadData(m){
  if (dataCache[m]) return Promise.resolve(dataCache[m]);
  return fetch('data/' + m + '.json').then(function(r){
    if (!r.ok) throw new Error('no data');
    return r.json();
  }).then(function(a){
    if (!Array.isArray(a)) throw new Error('bad data');
    a = a.filter(function(q){ return q && q.id && q.lv; });
    if (a.length) dataCache[m] = a;
    return a;
  });
}
/* 期末対策は、問題（final）と長文（final_text）の組。kind は出し方の名前 */
var KINDS = { verb:'verb', reorder:'reorder', word:'words', write:'write', listen:'listen', talk:'talk', read:'read' };
var texts = {};
function loadFinalData(){
  if (dataCache.final) return Promise.resolve(dataCache.final);
  return Promise.all(['final', 'final_text'].map(function(name){
    return fetch('data/' + name + '.json').then(function(r){
      if (!r.ok) throw new Error('no data');
      return r.json();
    }).then(function(a){
      if (!Array.isArray(a)) throw new Error('bad data');
      return a;
    });
  })).then(function(r){
    r[1].forEach(function(t){ if (t && t.id && t.body) texts[t.id] = t; });
    var a = r[0].filter(function(q){ return q && q.id && KINDS[q.kind] && (q.kind !== 'read' || texts[q.text]); });
    if (a.length) dataCache.final = a;
    return a;
  });
}
/* 1回読めたら、開いている間は同じ一覧を使う（問題の文と音の組を崩さない） */
var audioList = null;
function loadAudioList(){
  if (audioList) return Promise.resolve(audioList);
  return fetch('data/audio.json').then(function(r){
    if (!r.ok) throw new Error('no list');
    return r.json();
  }).then(function(o){ audioList = audioList || o || {}; return audioList; })
    .catch(function(){ return audioList; });
}

/* ---------- アップデートを確認（押した時だけ。取り寄せと入れ替えは sw.js） ---------- */
var updating = false;
/* この画面を開いた時の控えの組（全部そろったものの名前）。端末の控えが別の組に替わっていたら、
   画面の中の古い分と混ざらないように、メニューにいる時に読み直す。
   （押したあとアプリを離れて返事を受け取れなかった時や、別の画面で押した時に起きる） */
var opened = null;
function group(){
  if (!window.caches) return Promise.resolve(null);
  return caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return /^eigo-drill-v\d+$/.test(k); }).map(function(k){
      return caches.match('__done__', { cacheName:k }).then(function(hit){ return hit ? k : null; });
    }));
  }).then(function(a){ return a.filter(Boolean).sort().pop() || null; }).catch(function(){ return null; });
}
function noteGroup(){ return group().then(function(now){ opened = opened || now; }); }
/* 読み直す時は true */
function follow(){
  return group().then(function(now){
    if (menuKey || !opened || !now || now === opened) return false;
    location.reload();
    return true;
  });
}
function within(ms, p){
  return new Promise(function(ok, ng){
    var t = setTimeout(function(){ ng(new Error('timeout')); }, ms);
    p.then(function(v){ clearTimeout(t); ok(v); }, function(e){ clearTimeout(t); ng(e); });
  });
}
function reached(worker, states){
  return new Promise(function(ok){
    function look(){ if (states.indexOf(worker.state) >= 0){ worker.removeEventListener('statechange', look); ok(); } }
    worker.addEventListener('statechange', look);
    look();
  });
}
/* 英語の Service Worker を、いちばん新しい sw.js にして返す */
function freshWorker(){
  var scope = new URL('./', location.href).href;
  return navigator.serviceWorker.getRegistration('./').then(function(r){
    return r && r.scope === scope ? r : navigator.serviceWorker.register('sw.js');
  }).then(function(reg){
    /* 新しい sw.js が見つからない・返事が無い時は、今のもので中身だけ確かめる */
    return within(10000, reg.update()).catch(function(){}).then(function(){
      var w = reg.installing;
      return w && within(60000, reached(w, ['installed', 'activated', 'redundant'])).catch(function(){});
    }).then(function(){
      var w = reg.waiting;
      if (!w) return null;
      w.postMessage({ type:'skip' });
      /* 別の窓が音を保存している時は、入れ替わらないことがある。そのまま進むと、古い sw.js のファイルの一覧で
         組を作ったり、入れ替わりと読み直しが重なったりするので、ここでやめる */
      return within(10000, reached(w, ['activated', 'redundant'])).catch(function(){ throw new Error('stuck'); });
    }).then(function(){
      var w = reg.active || reg.installing;
      if (!w) throw new Error('no worker');
      return within(30000, reached(w, ['activated'])).then(function(){ return w; });
    });
  });
}
function askUpdate(worker, say){
  return within(90000, new Promise(function(ok){
    var ch = new MessageChannel();
    ch.port1.onmessage = function(e){
      if (e.data.changing) return say('新しくしています…');
      ok(e.data.result);
      if (!updating) follow();   /* 時間切れのあとに届いた返事 */
    };
    worker.postMessage({ type:'update' }, [ch.port2]);
  }));
}
/* 確かめている間はメニューを開けない（替わる途中の、新旧が混ざった組を読まないように） */
function lockMenu(on){
  updating = on;
  [].forEach.call(document.querySelectorAll('#list .drill, #update'), function(b){ b.disabled = on; });
}
function checkUpdate(){
  if (updating) return;
  var say = function(t){ $('update-state').textContent = t; };
  var failed = '電波のよい所でもう一度押してください';
  if (navigator.onLine === false) return say('ネットにつながっていません');
  if (!('serviceWorker' in navigator)) return say(failed);
  lockMenu(true);
  say('確かめています…');
  pauseAudio().then(freshWorker).then(function(w){ return askUpdate(w, say); }).catch(function(e){ return e && e.message === 'stuck' ? 'stuck' : 'failed'; }).then(function(result){
    if (result === 'updated') return location.reload();   /* 音は、読み直したあとで替わった分を取る */
    return follow().then(function(moved){
      if (moved) return;
      lockMenu(false);
      saveAudio();   /* 止めていた保存の続き */
      say(result === 'latest' ? (gone ? '最新です。音が見つからないままなら、10分ほどたってからもう一度押してください' : '最新です') : result === 'stuck' ? 'アプリを閉じて開き直してから、もう一度押してください' : failed);
    });
  });
}
$('update').addEventListener('click', checkUpdate);

/* ---------- 音 ---------- */
var AUDIO_CACHE = 'eigo-drill-audio';
var player = new Audio(); player.preload = 'auto';
var actx = null, asrc = null, snd = null;   /* snd = いまの問題の音 */
function audioURL(file){ return new URL('audio/' + file, location.href).href; }
function cachedAudio(url){
  if (!window.caches) return Promise.resolve(null);
  return caches.open(AUDIO_CACHE).then(function(c){ return c.match(url); }).catch(function(){ return null; });
}
/* オフラインの時だけ、控えにある音を調べる（オンラインなら null） */
var offHave = null;
function offlineSounds(){
  if (navigator.onLine !== false || !window.caches) return Promise.resolve(null);
  return caches.open(AUDIO_CACHE).then(function(c){ return c.keys(); }).then(function(keys){
    var have = {}; keys.forEach(function(req){ have[req.url] = true; });
    return have;
  }).catch(function(){ return null; });
}
function playable(id){
  var file = audioList && audioList[id];
  return !!file && (!offHave || !!offHave[audioURL(file)]);
}
/* 押した瞬間に鳴らせるように、問題を出した時に丸ごと読んでおく */
function prepareSound(id){
  dropSound();
  var file = audioList && audioList[id];
  if (!file) return null;
  var s = { url:null, buf:null, dead:false };
  var url = audioURL(file);
  s.load = function(){
    s.ready = cachedAudio(url).then(function(hit){
      if (hit) return hit.arrayBuffer();
      /* 電波はあるのに返事が来ない時は20秒であきらめて、「とばす」を出す */
      return within(20000, fetch(url).then(function(r){
        if (r.status === 404){ s.gone = true; soundGone(); }
        if (r.status !== 200) throw new Error('http');
        return r.arrayBuffer();
      }));
    }).then(function(buf){
      if (s.dead) return false;
      s.buf = buf;
      s.url = URL.createObjectURL(new Blob([buf], { type:'audio/mp4' }));
      return true;
    }).catch(function(){ return false; });
    return s.ready;
  };
  s.load();
  snd = s;
  return s;
}
function stopSound(){
  player.pause();
  if (asrc){ try{ asrc.stop(); }catch(e){} asrc = null; }
}
function dropSound(){
  stopSound();
  if (snd){ snd.dead = true; if (snd.url){ player.removeAttribute('src'); URL.revokeObjectURL(snd.url); } }
  snd = null;
}
function playSound(rate, say){
  var s = snd;
  if (!s) return;
  say('');
  var AC = window.AudioContext || window.webkitAudioContext;
  if (AC){ if (!actx) actx = new AC(); 
    /* iPad は、ほかのアプリや電話のあとで 'interrupted' になることがある。失敗しても audio の部品で鳴らす */
    if (actx.state !== 'running'){ var w = actx.resume(); if (w && w.catch) w.catch(function(){}); } }
  stopSound();
  function viaWebAudio(){
    var fail = function(){ say('音を鳴らせませんでした。もう一度押してください。'); };
    if (!actx) return fail();
    var d = actx.decodeAudioData(s.buf.slice(0), function(b){
      if (s.dead) return;
      stopSound();
      asrc = actx.createBufferSource();
      asrc.buffer = b; asrc.playbackRate.value = rate;
      asrc.connect(actx.destination); asrc.start();
    }, fail);
    if (d && d.catch) d.catch(function(){});   /* 失敗は fail が画面に出す。赤い帯には出さない */
  }
  function go(){
    if (player.src !== s.url) player.src = s.url;
    try{ player.currentTime = 0; }catch(e){}
    player.preservesPitch = true; player.webkitPreservesPitch = true;
    player.defaultPlaybackRate = rate; player.playbackRate = rate;
    /* 鳴り始めに速さが 1 に戻るブラウザでも、決めた速さで鳴るように。Safari は戻っても playbackRate の値に出ないので、比べずに入れ直す */
    player.onplaying = function(){ player.playbackRate = rate; };
    var p = player.play();
    if (p && p.catch) p.catch(function(e){ if (!e || e.name !== 'AbortError') viaWebAudio(); });
  }
  if (s.url) return go();
  say('読みこんでいます…');
  s.ready.then(function(ok){ return ok || s.load(); }).then(function(ok){
    if (s.dead) return;
    if (ok){ say(''); go(); }
    else say(s.gone ? GONE : navigator.onLine === false ? 'この音はまだ保存していません。ネットにつないで開いてください。' : '音を読めませんでした。ネットを確かめて、もう一度押してください。');
  });
}

/* 音を順に保存する（途中で閉じても、次に開いたとき続きから） */
var saving = false, saveAgain = false, saveTimer = null, saved = 0, savedOf = 0;
var saveRun = Promise.resolve(), saveStop = null;   /* いまの保存の終わりと、取っている1本を止める物 */
var failed = {};   /* 取れなかった回数。やり直しでは後ろに回し、1本のために残りが止まらないようにする */
/* 公開先に無い音がある（音は作り直すと名前が変わる）。端末の一覧が古いので、アップデートで直る */
var GONE = 'この音は公開先にありません。メニューの「アップデートを確認」を押してください。';
var gone = false;
var noStart = false;   /* 最初の取り込みに失敗した */
function soundGone(){ gone = true; showAudioState(); }
function showAudioState(){
  if (savedOf && saved >= savedOf) gone = false;   /* あとから全部取れた */
  var t = savedOf ? '音の保存 ' + saved + '/' + savedOf : noStart ? '読みこみきれませんでした。ネットのよい所で、アプリを開き直してください' : '';
  if (gone) t += (t ? '　' : '') + '見つからない音があります。「アップデートを確認」を押してください';
  $('audio-state').textContent = t;
}
function ownWorker(){
  var sw = navigator.serviceWorker;
  if (!sw) return Promise.resolve(false);
  var mine = new URL('sw.js', location.href).href;
  if (sw.controller) return Promise.resolve(sw.controller.scriptURL === mine);
  /* 強制の読み直しでは controller が無い。そのときはどの SW も音を横取りしない */
  return sw.getRegistration('./').then(function(r){ return !!(r && r.active && r.active.scriptURL === mine); });
}
/* 1本を30秒で打ち切って取り、保存する */
function saveOne(c, u){
  var ac = window.AbortController ? new AbortController() : null;
  var t = ac && setTimeout(function(){ ac.abort(); }, 30000);
  saveStop = ac;
  return fetch(u, { cache:'no-store', signal: ac ? ac.signal : undefined }).then(function(r){
    if (r.status === 404){ soundGone(); return null; }   /* 1本が無くても次へ */
    if (r.status !== 200) throw new Error('http');
    return c.put(u, r).then(function(){ saved++; showAudioState(); });
  }).then(function(){ clearTimeout(t); }, function(e){
    clearTimeout(t);
    if (!updating) failed[u] = (failed[u] || 0) + 1;
    throw e;
  });
}
/* 「アップデートを確認」の間は保存を止める。保存の通信が続くと古い Service Worker が止まらず、
   新しいものと入れ替わる途中で読み直しが始まって、画面が返らなくなる（Chromium で起きる） */
function pauseAudio(){
  if (saveStop) saveStop.abort();
  return within(5000, saveRun).catch(function(){});
}
function saveAudio(){
  if (!window.caches || updating) return;
  if (saving){ saveAgain = true; return; }
  saving = true;
  saveRun = ownWorker().then(function(ok){
    if (!ok) return null;
    return loadAudioList().then(function(list){
      if (!list) return null;
      var want = Object.keys(list).map(function(k){ return audioURL(list[k]); });
      if (!want.length) return null;
      return caches.open(AUDIO_CACHE).then(function(c){
        return c.keys().then(function(keys){
          var wanted = {}; want.forEach(function(u){ wanted[u] = true; });
          var have = {}, drop = [];
          keys.forEach(function(req){ if (wanted[req.url]) have[req.url] = true; else drop.push(c.delete(req)); });
          var todo = want.filter(function(u){ return !have[u]; });
          todo.sort(function(a, b){ return (failed[a] || 0) - (failed[b] || 0); });
          savedOf = want.length; saved = want.length - todo.length; showAudioState();
          var i = 0;
          function step(){
            if (updating || i >= todo.length) return null;
            return saveOne(c, todo[i++]).then(step);
          }
          return Promise.all(drop).then(step);
        });
      });
    });
  }).catch(function(){
    /* 電波が切れた・返事が来ない・サーバーが断った。30秒あけて続きから */
    saveAgain = false;                 /* 失敗のすぐ後には走り直さない */
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveAudio, 30000);
  }).then(function(){
    saving = false;
    if (saveAgain){ saveAgain = false; saveAudio(); }
  });
}

/* ---------- 専用キーボード ---------- */
var fields = [], active = null, shift = false, answered = false, onSubmit = null;
function makeField(cls){
  var f = { text:'', pos:0, el:el('div', 'field en ' + cls) };
  f.el.setAttribute('role','textbox');
  f.el.addEventListener('pointerdown', function(e){
    e.preventDefault();
    if (answered) return;
    setActive(f);
    f.pos = posAt(f, e.clientX, e.clientY);
    drawField(f);
  });
  fields.push(f);
  drawField(f);
  return f;
}
/* 押した場所にいちばん近い文字のすき間 */
function posAt(f, x, y){
  var spans = f.el.querySelectorAll('span[data-i]'), best = f.text.length, bd = Infinity;
  for (var i = 0; i < spans.length; i++){
    var rs = spans[i].getClientRects();
    if (!rs.length) continue;
    var r = rs[0];
    var dy = y < r.top ? r.top - y : (y > r.bottom ? y - r.bottom : 0);
    [[r.left, i], [r.right, i+1]].forEach(function(p){
      var d = dy * 1000 + Math.abs(x - p[0]);
      if (d < bd){ bd = d; best = p[1]; }
    });
  }
  return best;
}
function drawField(f){
  var frag = document.createDocumentFragment();
  for (var i = 0; i < f.text.length; i++){
    var s = el('span', i === f.pos ? 'at' : '', f.text.charAt(i));
    s.setAttribute('data-i', i);
    frag.appendChild(s);
  }
  frag.appendChild(el('span', f.pos >= f.text.length ? 'end' : '', '\u200b'));
  f.el.textContent = '';
  f.el.appendChild(frag);
}
function setActive(f){
  active = f;
  fields.forEach(function(x){ x.el.classList.toggle('active', x === f); });
}
function setShift(v){
  shift = v;
  var keys = $('kb').querySelectorAll('.key[data-ch]');
  for (var i = 0; i < keys.length; i++){
    var c = keys[i].getAttribute('data-ch');
    if (/^[a-z]$/.test(c)) keys[i].textContent = v ? c.toUpperCase() : c;
  }
  var s = $('kb').querySelector('.shift');
  if (s) s.classList.toggle('on', v);
}
function press(k){
  if (answered) return;
  if (k === 'go'){ if (onSubmit) onSubmit(); return; }
  if (k === 'shift'){ setShift(!shift); return; }
  var f = active;
  if (!f) return;
  if (k === 'left'){ f.pos = Math.max(0, f.pos - 1); }
  else if (k === 'right'){ f.pos = Math.min(f.text.length, f.pos + 1); }
  else if (k === 'back'){
    if (!f.pos) return;
    f.text = f.text.slice(0, f.pos - 1) + f.text.slice(f.pos); f.pos--;
  } else {
    if (f.text.length >= 200) return;
    if (shift && /^[a-z]$/.test(k)){ k = k.toUpperCase(); setShift(false); }
    f.text = f.text.slice(0, f.pos) + k + f.text.slice(f.pos); f.pos++;
  }
  drawField(f);
  updateCheck();
}
var holdTimer = null;
function stopHold(){ clearTimeout(holdTimer); holdTimer = null; }
function holdKey(k){
  stopHold();
  holdTimer = setTimeout(function again(){ press(k); holdTimer = setTimeout(again, 80); }, 450);
}
['pointerup', 'pointercancel', 'blur', 'pagehide'].forEach(function(t){ window.addEventListener(t, stopHold); });
document.addEventListener('visibilitychange', stopHold);
(function buildKeyboard(){
  var rows = [
    ['q','w','e','r','t','y','u','i','o','p',{k:'back',t:'⌫',c:'fn'}],
    ['a','s','d','f','g','h','j','k','l',"'"],
    [{k:'shift',t:'⇧',c:'fn shift'},'z','x','c','v','b','n','m',',','.'],
    ['?','-',{k:'left',t:'←',c:'fn'},{k:' ',t:'空白',c:'space'},{k:'right',t:'→',c:'fn'},{k:'go',t:'答え合わせ',c:'go'}]
  ];
  rows.forEach(function(row, i){
    var r = el('div', 'krow r' + (i+1));
    row.forEach(function(d){
      if (typeof d === 'string') d = { k:d, t:d, c:'' };
      var b = el('button', 'key ' + d.c, d.t);
      b.type = 'button'; b.tabIndex = -1;
      b.setAttribute('data-k', d.k);
      if (d.k.length === 1) b.setAttribute('data-ch', d.k);
      /* click でなく押した瞬間に取る（速く打っても落とさない） */
      b.addEventListener('pointerdown', function(e){
        e.preventDefault();
        if (b.disabled) return;
        b.classList.add('down');
        setTimeout(function(){ b.classList.remove('down'); }, 90);
        press(d.k);
        /* ⌫ と ← → は、押し続けている間くり返す */
        if (d.k === 'back' || d.k === 'left' || d.k === 'right') holdKey(d.k);
      });
      r.appendChild(b);
    });
    $('kb').appendChild(r);
  });
  $('kb').addEventListener('touchstart', function(e){ e.preventDefault(); }, { passive:false });
})();
/* 外付けのキーボード（日本語入力のままでも英字で取る） */
document.addEventListener('keydown', function(e){
  if ($('drill').hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Enter'){
    e.preventDefault();
    if (e.repeat) return;
    if (!$('next').hidden) $('next').click();
    else if (onSubmit) onSubmit();
    return;
  }
  if ($('kb').hidden || answered) return;
  var k = e.key, m;
  if (k === 'Process' || k === 'Unidentified' || k === 'Dead'){
    if ((m = /^Key([A-Z])$/.exec(e.code))) k = e.shiftKey ? m[1] : m[1].toLowerCase();
    else k = ({ Space:' ', Quote:"'", Comma:',', Period:'.', Minus:'-', Slash: e.shiftKey ? '?' : '' })[e.code] || '';
  }
  if (k === 'Backspace') k = 'back';
  else if (k === 'ArrowLeft') k = 'left';
  else if (k === 'ArrowRight') k = 'right';
  else if (k === '\u2019') k = "'";
  else if (!/^[A-Za-z '.,?\-]$/.test(k)) return;
  e.preventDefault();
  press(k);
});

/* ---------- 画面の切りかえ ---------- */
var menuKey = null, cur = null, nextGuard = 0, showSeq = 0;
var canSubmit = function(){ return false; };
function updateCheck(){
  var ok = !!canSubmit();
  $('check').disabled = !ok;
  var go = $('kb').querySelector('.go');
  go.disabled = !ok;
}

function renderMenu(){
  showSeq++; menuKey = null; cur = null; answered = false; onSubmit = null; dropSound();
  $('menu').hidden = false; $('drill').hidden = true; $('back').hidden = true;
  $('title').textContent = '英語ドリル';
  document.documentElement.style.setProperty('--c', '#1e293b');
  var list = $('list'); list.textContent = '';
  MENUS.forEach(function(m){
    var b = el('button', 'drill'); b.type = 'button';
    b.style.setProperty('--c', m.color); b.setAttribute('data-menu', m.key);
    var st = get('eigo-' + m.key + '-v1');
    var lv = el('span', 'lv');
    if (m.key === 'final' && st && st.n) add(lv, document.createTextNode('いま'), el('b', '', st.round + '周目'));
    else if (st && (st.total || st.n)){
      var over = m.key === 'words' && st.level > L.W_MAX;
      add(lv, document.createTextNode('いまのレベル'), el('b', '', over ? '完' : st.level));
    }
    else lv.textContent = 'まだやっていない';
    add(b, add(el('span','body'), el('span','name',m.name), el('span','desc',m.desc)), lv);
    b.disabled = updating;
    b.addEventListener('click', function(){ openMenu(m); });
    list.appendChild(b);
  });
  $('t3').setAttribute('aria-pressed', String(term3));
  showAudioState();
}
$('t3').addEventListener('click', function(){
  term3 = !term3; put('eigo-term3', term3);
  this.setAttribute('aria-pressed', String(term3));
});
$('back').addEventListener('click', function(){ renderMenu(); follow(); saveAudio(); });

function openMenu(m){
  menuKey = m.key;
  document.documentElement.style.setProperty('--c', m.color);
  $('menu').hidden = true; $('drill').hidden = false; $('back').hidden = false;
  $('title').textContent = m.name;
  nextQuestion();
}

function renderStatus(note){
  var st = stateOf(menuKey);
  $('win').hidden = menuKey === 'words' || menuKey === 'final';
  $('msg').style.color = note ? '#1d4ed8' : '';
  if (menuKey === 'final'){
    var f = dataCache.final ? L.finalStatus(st, dataCache.final) : { level:'', text:'' };
    $('lvn').textContent = note === L.FINAL_CLEAR ? note : f.level;
    $('msg').textContent = note === L.FINAL_CLEAR ? '' : f.text;
    return;
  }
  if (menuKey === 'words'){
    var list = dataCache.words;
    var s = list ? L.wordStatus(st, list, term3) : { level:'', text:'' };
    $('lvn').textContent = s.level;
    $('msg').textContent = s.text;
    return;
  }
  $('lvn').textContent = 'Level ' + st.level;
  var w = $('win'); w.textContent = '';
  for (var i = 0; i < 10; i++) w.appendChild(el('i', i < st.win.length ? (st.win[i] ? 'o' : 'x') : ''));
  var c = st.win.filter(Boolean).length;
  $('msg').textContent = note || ('直近 ' + st.win.length + '/10 問中 ' + c + ' 問正解');
}

function resetStage(){
  fields = []; active = null; answered = false; onSubmit = null; setShift(false);
  canSubmit = function(){ return false; };
  $('colA').textContent = ''; $('colB').textContent = '';
  $('cols').className = 'cols';
  $('stage').classList.remove('reading');
  $('check').hidden = true; $('next').hidden = true; $('kb').hidden = true; $('dock').hidden = true;
  $('stage').scrollTop = 0;
  dropSound();
}
function message(text){
  resetStage();
  $('colA').appendChild(el('div', 'card ja', text));
}

function nextQuestion(){
  var m = menuKey, seq = ++showSeq;
  resetStage();
  renderStatus('');
  var jobs = [m === 'final' ? loadFinalData() : loadData(m)];
  if (m === 'listen' || m === 'words' || m === 'final') jobs.push(loadAudioList(), offlineSounds());
  /* 単語を書く問題は、別の語を打ったかを words.json で見る */
  if (m === 'final') jobs.push(loadData('words'));
  Promise.all(jobs).then(function(r){
    if (seq !== showSeq) return;
    offHave = r[2] || null;
    var list = r[0];
    if (m === 'listen') list = list.filter(function(q){ return audioList && audioList[q.id]; });
    var st = stateOf(m);
    /* 聞き取りは、音がある問題だけを数える（オフラインで音が無い分は順番に残る） */
    if (m === 'final') list = list.filter(function(q){ return q.kind !== 'listen' || (audioList && audioList[q.id]); });
    var p = m === 'words' ? L.pickWord(st, list, term3, today()) :
      m === 'final' ? L.pickFinal(st, list, null, function(q){ return q.kind !== 'listen' || playable(q.id); }) :
      L.pick(st, list, term3, null, m === 'listen' ? function(q){ return playable(q.id); } : null);
    if (!p){
      message(m === 'final' && offHave && list.length ? 'のこりの聞き取りの音は、まだ保存していません。ネットにつないで開いてください。' :
        m === 'listen' && offHave && list.length ? 'この音はまだ保存していません。ネットにつないで開いてください。' :
        m === 'listen' && r[0].length ? '問題の音がまだありません。' : '問題がまだありません。');
      return;
    }
    saveState(m);
    cur = p;
    renderStatus('');
    var text = m === 'final' ? (st.round > 1 ? 'まちがえた問題' : '') :
      m !== 'words' ? (p.retry ? 'もう一度（レベルに数えない）' : '') :
      p.kind === 'review' ? '復習' : p.kind === 'wrong' ? 'まちがえた語' : '';
    var head = text ? el('div', 'badge', text) : null;
    var kind = m === 'final' ? KINDS[p.q.kind] : m;
    RENDER[kind](p.q, head);
    if (p.note){
      var top = $(kind === 'read' ? 'colB' : 'colA');
      top.insertBefore(el('div', 'result up', p.note), top.firstChild);
    }
    $('dock').hidden = $('check').hidden && $('next').hidden && $('kb').hidden;
    updateCheck();
  }, function(){
    if (seq !== showSeq) return;
    message('問題を読みこめませんでした。ネットにつないで開き直してください。');
  });
}

function wide(){ return window.matchMedia('(orientation:landscape) and (min-width:701px)').matches; }

/* 答えたあと。correct と、画面に足すもの */
function finish(correct, title, details, col){
  answered = true;
  fields.forEach(function(f){ f.el.classList.remove('active'); });
  var sk = document.querySelector('.skip'); if (sk) sk.hidden = true;
  var st = stateOf(menuKey);
  var words = menuKey === 'words', final = menuKey === 'final';
  var note = words ? L.recordWord(st, dataCache.words, term3, cur.q, correct, today()) :
    final ? L.recordFinal(st, dataCache.final.filter(function(q){ return q.kind !== 'listen' || (audioList && audioList[q.id]); }), cur.q, correct) :
    L.record(st, cur.q, correct, cur.retry);
  saveState(menuKey);
  renderStatus(note);
  $('check').hidden = true; $('kb').hidden = true; $('next').hidden = false; $('dock').hidden = false;
  nextGuard = Date.now() + 350;
  var res = el('div', 'result ' + (correct ? 'ok' : 'ng'), title || (correct ? '○ 正解！' : '× ざんねん'));
  var d = el('div', 'card detail');
  (details || []).forEach(function(x){ if (x) d.appendChild(x); });
  if (cur.q.ex) add(d, el('div','lb','解説'), el('div','ex',cur.q.ex));
  /* 横画面では右の列に出す（問題を見ながら、スクロールせずに読める） */
  if (!col && wide()){ $('cols').classList.add('two'); col = $('colB'); }
  var target = col || $('colA');
  /* 単語と期末対策は、レベルや周が変わったことを大きく知らせる */
  add(target, (words || final) && note ? el('div', 'result up', note) : null, res, d.childNodes.length ? d : null);
  if (res.scrollIntoView) res.scrollIntoView({ block:'nearest' });
}
$('next').addEventListener('click', function(){ if (Date.now() >= nextGuard){ nextGuard = Date.now() + 350; nextQuestion(); } });
$('check').addEventListener('click', function(){ if (onSubmit) onSubmit(); });

/* ---------- 共通の部品 ---------- */
function label(t){ return el('div', 'lb', t); }
function marked(text, bad, cls){
  var e = el('div', 'en');
  for (var i = 0; i < text.length; i++){
    if (bad && bad[i]) e.appendChild(el('mark', cls || '', text.charAt(i)));
    else e.appendChild(document.createTextNode(text.charAt(i)));
  }
  return e;
}
/* "___" を blank() の返すものに置きかえて並べる */
function withBlanks(parent, text, blank){
  String(text).split(/_{2,}/).forEach(function(part, i){
    if (i) parent.appendChild(blank(i - 1));
    if (part) parent.appendChild(document.createTextNode(part));
  });
  return parent;
}
function typedDetails(g){
  if (g.ok) return [];
  var out = [];
  if (g.input){ out.push(label('あなたの答え'), marked(g.input, g.near ? g.badInput : null)); }
  out.push(label('正しい答え'), g.near ? marked(g.answer, g.badAnswer, 'g') : el('div','en',g.shown));
  return out;
}
function typedTitle(g){
  return g.ok ? '○ 正解！' : g.near ? '× つづりが惜しい' : g.form ? '× 形がちがう' : g.other ? '× 別の語' : '× ざんねん';
}
function keyboardOn(submit){
  onSubmit = function(){ if (!answered && canSubmit()) submit(); };
  canSubmit = function(){ return fields.every(function(f){ return L.clean(f.text); }); };
  $('kb').hidden = false;
  if (fields.length) setActive(fields[0]);
}
/* 選ぶ問題。opts は [{t, why}]（1つ目が正しい） */
function choices(opts, cls, onPick){
  var box = el('div', 'opts ' + (cls || ''));
  var shownAt = Date.now();
  var items = L.shuffle(opts.map(function(o, i){ return { o:o, right:i === 0 }; }));
  items.forEach(function(it){
    var b = el('button', 'opt', it.o.t); b.type = 'button';
    it.btn = b;
    b.addEventListener('click', function(){
      if (answered || Date.now() - shownAt < 300) return;
      items.forEach(function(x){ x.btn.disabled = true; if (x.right) x.btn.classList.add('ok'); });
      if (!it.right){
        b.classList.add('ng');
        if (it.o.why) b.appendChild(el('small', '', it.o.why));
      }
      onPick(it.right);
    });
    box.appendChild(b);
  });
  return box;
}
function asOpt(o){
  if (typeof o === 'string') return { t:o };
  return { t: o.t != null ? o.t : o.ja, why:o.why };
}
function soundButtons(id, canSkip){
  var box = el('div'), row = el('div', 'plays'), msg = el('div', 'amsg');
  var s = prepareSound(id);
  if (!s){ msg.textContent = 'この問題の音はまだありません。'; return add(box, msg); }
  [['▶ 聞く', 0.78, 'play'], ['▶ ゆっくり', 0.63, 'play slow']].forEach(function(d){
    var b = el('button', d[2], d[0]); b.type = 'button';
    b.addEventListener('click', function(){ playSound(d[1], function(t){ msg.textContent = t; }); });
    row.appendChild(b);
  });
  var skip = el('button', 'play slow skip', 'とばす（数えない）'); skip.type = 'button'; skip.hidden = true;
  skip.addEventListener('click', function(){
    if (answered) return;
    var st = stateOf(menuKey);
    if (menuKey === 'words') L.skipWord(st, cur.q);
    else if (menuKey === 'final') L.skipFinal(st, cur.q);
    else L.skip(st, cur.q);
    saveState(menuKey); nextQuestion();
  });
  row.appendChild(skip);
  /* 音が読めないまま先へ進めない、を防ぐ */
  s.ready.then(function(ok){ if (!ok && !s.dead){ skip.hidden = !canSkip || answered; msg.textContent = s.gone ? GONE : 'この音はまだ保存していないようです。ネットにつないで開くと聞けます。'; } });
  return add(box, row, msg);
}

/* ---------- 出し方ごとの画面 ---------- */
var RENDER = {};

RENDER.verb = function(q, head){
  var card = el('div', 'card'), sent = el('div', 'sent en'), blank;
  withBlanks(sent, q.en, function(){ return (blank = el('span', 'blank', '　')); });
  add(card, head, el('div','ask', q.mode === 'choice' ? '___ に入るものを選びなさい' : '（　）の語を正しい形にして書きなさい'),
      el('div','ja',q.ja), sent);
  if (q.mode !== 'choice' && q.base) card.appendChild(el('div', 'hint en', '（ ' + q.base + ' ）'));
  $('colA').appendChild(card);
  var answers = [].concat(q.ans);
  var fill = function(){ if (blank){ blank.textContent = answers[0]; blank.classList.add('fill'); } };
  if (q.mode === 'choice'){
    var right = q.choices.filter(function(c){ return answers.some(function(a){ return L.same(c, a); }); })[0] || answers[0];
    var opts = [right].concat(q.choices.filter(function(c){ return !answers.some(function(a){ return L.same(c, a); }); }))
      .map(function(t){ return { t:t }; });
    $('colA').appendChild(choices(opts, 'row en', function(ok){ fill(); finish(ok, null, []); }));
    return;
  }
  var f = makeField('wide');
  $('colA').appendChild(f.el);
  keyboardOn(function(){
    var g = L.gradeTyped(f.text, answers, q.base);
    f.el.classList.add(g.ok ? 'ok' : 'ng');
    fill();
    finish(g.ok, typedTitle(g), typedDetails(g));
  });
};

RENDER.words = function(q, head){
  /* 期末対策は、いつも日本語の手がかりで書く */
  var listen = menuKey !== 'final' && playable(q.id) && Math.random() < 1/3;
  var card = el('div', 'card'), sent = el('div', 'sent en'), blank = null;
  var sja = el('div', 'sja', q.sja), ja = el('div', 'ja', q.ja);
  withBlanks(sent, q.s || '___', function(){ return (blank = el('span', 'blank', '　')); });
  add(card, head, el('div','ask', listen ? '聞こえた語を書きなさい' : '___ に入る語を書きなさい'));
  if (listen){
    card.appendChild(soundButtons(q.id, true));
    /* 同じ音の別の語があるときは、意味も出す */
    if (q.homo) card.appendChild(ja);
    card.appendChild(sent);
  } else add(card, ja, sent, sja);
  $('colA').appendChild(card);
  var f = makeField('wide');
  $('colA').appendChild(f.el);
  var answers = [q.en].concat(q.alt || []);
  keyboardOn(function(){
    var others = {};
    dataCache.words.forEach(function(w){ others[L.clean(w.en)] = true; });
    var g = L.gradeTyped(f.text, answers, '', others);
    f.el.classList.add(g.ok ? 'ok' : 'ng');
    if (blank){ blank.textContent = q.en; blank.classList.add('fill'); }
    var more = typedDetails(g);
    if (listen){
      if (!q.homo) more.push(label('意味'), el('div','',q.ja));
      more.push(label('文の訳'), el('div','ex',q.sja));
    } else if (playable(q.id)) card.appendChild(soundButtons(q.id));
    finish(g.ok, typedTitle(g), more);
  });
};

RENDER.write = function(q, head){
  var card = el('div', 'card');
  add(card, head, el('div','ask','日本語に合うように、英文の空いている所を書きなさい'), el('div','ja',q.ja));
  if (q.cond) card.appendChild(el('div','hint',q.cond));
  var line = el('div', 'line en'), f = makeField('wide');
  if (q.pre) line.appendChild(el('span', '', q.pre));
  line.appendChild(f.el);
  if (q.post) line.appendChild(el('span', '', q.post));
  card.appendChild(line);
  $('colA').appendChild(card);
  keyboardOn(function(){
    var g = L.gradeWrite(f.text, q.ans, q.tags);
    f.el.classList.add(g.ok ? 'ok' : 'ng');
    var more = [];
    var full = function(t){
      if (/^[,.?!;:]/.test(q.post || '')) t = t.replace(/[\s,.?!;:]+$/, '');   /* 記号が重ならないように */
      return L.sentence(q.pre, [t], q.post);
    };
    if (g.ok){
      more.push(label('できた文'), el('div','en', full(f.text.trim())));
    } else {
      var words = function(a){
        var e = el('div', 'en');
        a.forEach(function(w){ add(e, el('span', 'w ' + w.c, w.w), document.createTextNode(' ')); });
        return e;
      };
      more.push(label('あなたの答え'), words(g.mine), label('いちばん近い正しい答え'), words(g.key),
        el('div','legend','赤＝ちがう語　青＝足りない語　灰色の線＝余った語　点線＝つづり'),
        label('正しい文'), el('div','en', full(g.answer)));
      if (g.notes.length){
        var ul = el('ul');
        g.notes.forEach(function(n){ ul.appendChild(el('li','','・' + n)); });
        more.push(label('ここを見直そう'), ul);
      }
    }
    finish(g.ok, (g.ok ? '○ 正解！ ' : g.score ? '△ ' : '× ') + g.score + '点（10点満点）', more);
  });
};

RENDER.reorder = function(q, head){
  var card = el('div', 'card');
  var extra = [].concat(q.extra || []).filter(Boolean);
  add(card, head, el('div','ask', '日本語に合うように、カードをならべなさい' + (extra.length ? '（使わない語が' + extra.length + 'つあります）' : '')),
      el('div','ja',q.ja));
  var line = el('div', 'answerline en'), pool = el('div', 'pool en');
  var chosen = [];
  var cards = L.shuffleCards(q.cards, extra, q.ans).map(function(t){ return { t:t }; });
  var full = q.cards.length;   /* この枚数ちょうどを置く */
  function draw(){
    line.textContent = '';
    if (q.pre) line.appendChild(el('span','fixed',q.pre));
    chosen.forEach(function(c){
      var b = el('button','cardw',c.t); b.type = 'button';
      b.addEventListener('click', function(){
        if (answered) return;
        chosen.splice(chosen.indexOf(c), 1); c.btn.classList.remove('used'); draw();
      });
      line.appendChild(b);
    });
    if (q.post) line.appendChild(el('span', /^[,.?!;:]/.test(q.post) ? 'fixed punct' : 'fixed', q.post));
    updateCheck();
  }
  cards.forEach(function(c){
    c.btn = el('button','cardw',c.t); c.btn.type = 'button';
    c.btn.addEventListener('click', function(){
      if (answered || chosen.indexOf(c) >= 0 || chosen.length >= full) return;
      chosen.push(c); c.btn.classList.add('used'); draw();
    });
    pool.appendChild(c.btn);
  });
  add($('colA'), card, line, pool);
  $('check').hidden = false;
  canSubmit = function(){ return chosen.length === full; };
  draw();
  onSubmit = function(){
    if (answered || !canSubmit()) return;
    var mine = chosen.map(function(c){ return c.t; });
    var ok = L.gradeReorder(mine, q.ans);
    pool.hidden = true;
    var more = [];
    if (!ok) more.push(label('あなたの文'), el('div','en', L.sentence(q.pre, mine, q.post)));
    var first = [].concat(q.ans[0]);
    more.push(label('正しい文'), el('div','en', L.sentence(q.pre, ok ? mine : first, q.post)));
    finish(ok, null, more);
  };
};

RENDER.trans = function(q, head){
  var card = el('div', 'card');
  add(card, head, el('div','ask','英文に合う日本語を選びなさい'), el('div','sent en',q.en));
  add($('colA'), card, choices(q.opts.map(asOpt), '', function(ok){ finish(ok, null, []); }));
};

RENDER.listen = function(q, head){
  var card = el('div', 'card');
  add(card, head, q.title ? el('div','ask',q.title) : null, soundButtons(q.id, true));
  $('colA').appendChild(card);
  var script = function(){
    var s = el('div', 'script');
    q.script.forEach(function(x){
      add(s, add(el('div','row'), el('div','sp', x.sp === 'M' ? '男' : x.sp === 'F' ? '女' : ''),
        add(el('div'), el('div','en',x.en), el('div','j',x.ja))));
    });
    return s;
  };
  var after = function(more){
    var out = more || [];
    if (q.q) out.push(label('質問'), el('div','en',q.q.en), el('div','sja',q.q.ja));
    out.push(label('放送された英文'), script());
    return out;
  };
  var done = function(ok, title, more){ finish(ok, title, after(more)); };

  if (q.form === 'choice'){
    add(card, el('div','sent en',q.q.en));
    $('colA').appendChild(choices(q.opts.map(asOpt), '', function(ok){ done(ok); }));
    return;
  }

  if (q.form === 'order'){
    card.insertBefore(el('div','ask','聞こえた順に、文を押しなさい（1、2、3…と番号が付きます。もう一度押すと外れます）'), card.firstChild.nextSibling);
    $('cols').classList.add('two');
    var picked = [], box = el('div','items');
    var items = L.shuffle(q.script.map(function(x, i){ return { i:i, ja:x.ja }; }));
    var draw = function(){
      items.forEach(function(it){
        var n = picked.indexOf(it);
        it.num.textContent = n < 0 ? '' : n + 1;
        it.btn.classList.toggle('on', n >= 0);
      });
      updateCheck();
    };
    items.forEach(function(it){
      it.btn = el('button','item'); it.btn.type = 'button';
      it.num = el('span','num');
      add(it.btn, it.num, el('span','',it.ja));
      it.btn.addEventListener('click', function(){
        if (answered) return;
        var n = picked.indexOf(it);
        if (n < 0) picked.push(it); else picked.splice(n, 1);   /* もう一度押すと外れる */
        draw();
      });
      box.appendChild(it.btn);
    });
    $('colB').appendChild(box);
    $('check').hidden = false;
    canSubmit = function(){ return picked.length === items.length; };
    onSubmit = function(){
      if (answered || !canSubmit()) return;
      var right = 0;
      picked.forEach(function(it, n){
        var ok = it.ja === q.script[n].ja;          /* 同じ文が2つあれば、どちらでもよい */
        if (ok) right++;
        it.btn.classList.add(ok ? 'ok' : 'ng');
        it.btn.appendChild(el('span','', ok ? '' : ' → ' + (it.i + 1) + '番'));
      });
      var all = right === items.length;
      $('check').hidden = true;
      /* 右の列は番号を付けた文。解説は横画面なら左、縦画面なら下 */
      finish(all, all ? '○ 正解！' : '× ' + right + ' / ' + items.length, after(), wide() ? $('colA') : $('colB'));
    };
    return;
  }

  /* fill */
  var line = el('div','line en'), blanks = [];
  if (q.q) add(card, el('div','sent en',q.q.en));
  var text = el('div','sent en');
  withBlanks(text, q.fill.text, function(){ var f = makeField('mini'); blanks.push(f); return f.el; });
  card.appendChild(text);
  keyboardOn(function(){
    var gs = blanks.map(function(f, i){
      var g = L.gradeTyped(f.text, q.fill.ans[i]);
      f.el.classList.add(g.ok ? 'ok' : 'ng');
      return g;
    });
    var ok = gs.every(function(g){ return g.ok; });
    var bad = gs.filter(function(g){ return !g.ok; });
    var more = [];
    gs.forEach(function(g, i){
      if (g.ok) return;
      if (gs.length > 1) more.push(label((i+1) + 'つ目の空所'));
      more = more.concat(typedDetails(g));
    });
    if (q.fill.ja) more.push(label('文の訳'), el('div','ex',q.fill.ja));
    done(ok, ok ? '○ 正解！' : bad.every(function(g){ return g.near; }) ? '× つづりが惜しい' : '× ざんねん', more);
  });
};

/* 会話の返事を選ぶ。空所の発言は en の ___ */
RENDER.talk = function(q, head){
  var card = el('div', 'card'), blanks = [], trans = [];
  add(card, head, el('div','ask','会話の ___ に入るものを選びなさい'));
  var box = el('div', 'talk');
  q.talk.forEach(function(x){
    var line = withBlanks(el('div','en'), x.en, function(){ var b = el('span','blank','　'); blanks.push(b); return b; });
    var ja = el('div', 'j', x.ja); ja.hidden = true; trans.push(ja);
    add(box, add(el('div','row'), el('div','sp en', x.sp), add(el('div','say'), line, ja)));
  });
  add(card, box);
  var opts = q.opts.map(asOpt);
  add($('colA'), card, choices(opts, 'en', function(ok){
    blanks.forEach(function(b){ b.textContent = opts[0].t; b.classList.add('fill'); });
    trans.forEach(function(j){ j.hidden = !j.textContent; });
    finish(ok, null, []);
  }));
};

/* 長文の本文。段落・発言・表を順に並べ、訳は同じ番号の ja を下に置く（答えるまで隠す） */
function passage(t){
  var box = el('div', 'card passage');
  add(box, el('div','ptitle en', t.title));
  function table(rows){
    var tb = el('table');
    rows.forEach(function(r){
      var tr = el('tr');
      r.forEach(function(c){ tr.appendChild(el('td', '', c)); });
      tb.appendChild(tr);
    });
    return tb;
  }
  function block(x, lang){
    var cls = lang === 'en' ? 'en' : 'j';
    if (x == null) return null;
    if (typeof x === 'string') return el('p', cls, x);
    if (x.rows) return add(el('div', cls), table(x.rows));
    var text = x[lang] != null ? x[lang] : x.en;
    if (!x.sp) return el('p', cls, text);
    return add(el('div', 'row ' + cls), el('div','sp', x.sp), el('div','say', text));
  }
  t.body.forEach(function(x, i){
    add(box, block(x, 'en'));
    var ja = block((t.ja || [])[i], 'ja');
    if (ja){
      /* 発言の訳は、名前の欄の分だけ下げる */
      if (x && x.sp) ja.classList.add('under');
      add(box, ja);
    }
  });
  if (t.notes && t.notes.length){
    var ul = el('ul', 'notes');
    t.notes.forEach(function(n){ add(ul, add(el('li'), el('b','en', n[0]), document.createTextNode('　' + n[1]))); });
    add(box, ul);
  }
  return box;
}
RENDER.read = function(q, head){
  $('stage').classList.add('reading');
  $('cols').classList.add('read');
  var text = passage(texts[q.text]), card = el('div', 'card');
  /* 本文の訳は、この周でこの長文の最後の問いに答えた後だけ（途中で見ると残りの答えが分かる） */
  var st = stateOf('final');
  var last = !dataCache.final.some(function(x){
    return x.kind === 'read' && x.text === q.text && x.id !== q.id && !st.done[x.id] && st.ids.indexOf(x.id) >= 0;
  });
  add($('colA'), text);
  add(card, head, el('div','ask','本文を読んで答えなさい'), el('div','ja',q.q));
  /* 前の問いで動かした位置を残さない */
  setTimeout(function(){ $('colA').scrollTop = 0; $('colB').scrollTop = 0; }, 0);
  add($('colB'), card, choices(q.opts.map(asOpt), '', function(ok){
    var b = el('button', 'play slow', '本文の訳を見る'); b.type = 'button';
    b.addEventListener('click', function(){
      var on = text.classList.toggle('showja');
      b.textContent = on ? '本文の訳をとじる' : '本文の訳を見る';
    });
    finish(ok, null, [last && (texts[q.text].ja || []).length ? b : null], $('colB'));
  }));
};

/* ---------- 始め ---------- */
renderMenu();
$('store-state').hidden = canKeep();
if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0){
  noteGroup();
  navigator.serviceWorker.addEventListener('controllerchange', function(){ noteGroup(); saveAudio(); });
  window.addEventListener('load', function(){
    /* 最初の取り込みに失敗すると、音の保存が始まらない。通信が遅いだけの間は何も出さない */
    function failedStart(){
      if (!$('store-state').hidden) return;   /* 保存を断る設定の端末。電波のせいではない */
      noStart = true; showAudioState();
    }
    navigator.serviceWorker.register('sw.js').then(function(reg){
      var w = reg.installing;
      if (w) w.addEventListener('statechange', function(){ if (w.state === 'redundant' && !reg.active) failedStart(); });
    }).catch(function(){
      return navigator.serviceWorker.getRegistration('./').catch(function(){ return null; })
        .then(function(r){ if (!r || !r.active) failedStart(); });
    });
    navigator.serviceWorker.ready.then(function(){ saveAudio(); });
    /* 進み具合と音を、端末が勝手に消さないように頼む（断られても動きは変わらない） */
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function(){});
  });
  window.addEventListener('online', saveAudio);
  document.addEventListener('visibilitychange', function(){ if (document.hidden) return; if (!updating) follow(); saveAudio(); });
}
})();
