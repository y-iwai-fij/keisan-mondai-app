/* 英語ドリル — Service Worker（eigo/ の中だけ）
   控えがあれば、ネットを待たずに控えを返す。控えに無い時だけネットへ行く。
   控えの入れ替えは、メニューの「アップデートを確認」を押した時だけ（ASSETS を全部取れてから、組ごと替える）。
   ファイルや問題を直しただけなら、このファイルは変えなくてよい。ファイルを足したら ASSETS に足す。
   音は版の番号が付かない eigo-drill-audio に、ページの側（app.js）が保存する。ここでは触らない。 */
var ASSETS = [
  './',
  './index.html',
  './logic.js',
  './app.js',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-512.png',
  './data/verb.json',
  './data/reorder.json',
  './data/words.json',
  './data/write.json',
  './data/trans.json',
  './data/listen.json',
  './data/final.json',
  './data/final_text.json',
  './data/audio.json'
];
var OLD = /^eigo-drill-v\d+$/;   /* 控えの組。番号は作った時刻 */
var DONE = './__done__';         /* 全部そろった組の印 */
var LIMIT = 30000;               /* 1本の時間切れ */
var AUDIO_PATH = new URL('./audio/', self.location.href).pathname;

/* いま使う組（全部そろっている中で、いちばん新しいもの）。無ければ null */
function current(){
  return caches.keys().then(function(keys){
    var mine = keys.filter(function(k){ return OLD.test(k); })
      .sort(function(a, b){ return Number(b.slice(12)) - Number(a.slice(12)); });
    return mine.reduce(function(p, k){
      return p.then(function(found){
        return found || caches.open(k).then(function(c){ return c.match(DONE); })
          .then(function(hit){ return hit ? k : null; });
      });
    }, Promise.resolve(null));
  });
}

/* ブラウザの控え（GitHub Pages は10分）を通さずに1本取る。200 以外と時間切れは失敗 */
function take(url){
  var ac = self.AbortController ? new AbortController() : null;
  var t = ac && setTimeout(function(){ ac.abort(); }, LIMIT);
  return fetch(url, { cache:'reload', signal: ac ? ac.signal : undefined }).then(function(r){
    if (r.status !== 200) throw new Error('http');
    return r.arrayBuffer().then(function(body){
      clearTimeout(t);
      return { url:url, body:body, type:r.headers.get('Content-Type') || '' };
    });
  });
}
function takeAll(){ return Promise.all(ASSETS.map(take)); }

/* 取ってきた一そろいを新しい組にする。印を付けるまでは使われない。付けたら古い組を消す */
function store(files){
  var name = 'eigo-drill-v' + Date.now();
  return caches.open(name).then(function(c){
    return Promise.all(files.map(function(f){
      return c.put(f.url, new Response(f.body, { headers:{ 'Content-Type':f.type } }));
    })).then(function(){ return c.put(DONE, new Response('ok')); });
  }).then(function(){
    return caches.keys().then(function(keys){
      return Promise.all(keys.map(function(k){ return k !== name && OLD.test(k) ? caches.delete(k) : null; }));
    });
  }, function(e){
    return caches.delete(name).then(function(){ throw e; });
  });
}

function equal(a, b){
  if (a.byteLength !== b.byteLength) return false;
  var x = new Uint8Array(a), y = new Uint8Array(b);
  for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}
/* 取ってきた中身が、いまの組と1つでも違うか */
function differs(files){
  return current().then(function(name){
    if (!name) return true;
    return caches.open(name).then(function(c){
      return Promise.all(files.map(function(f){
        return c.match(f.url).then(function(hit){
          if (!hit) return true;
          return hit.arrayBuffer().then(function(old){ return !equal(old, f.body); });
        });
      })).then(function(d){ return d.indexOf(true) >= 0; });
    });
  });
}

/* 初めの1回だけ控えを作る。sw.js が新しくなっても、組があれば中身は替えない。
   勝手に入れ替わらないよう、skipWaiting はボタンを押した時だけ */
self.addEventListener('install', function(e){
  e.waitUntil(current().then(function(name){
    return name ? null : takeAll().then(store);
  }));
});

self.addEventListener('activate', function(e){
  e.waitUntil(self.clients.claim());
});

/* 画面の「アップデートを確認」から */
self.addEventListener('message', function(e){
  var type = e.data && e.data.type, port = e.ports[0];
  if (type === 'skip') return self.skipWaiting();
  if (type !== 'update' || !port) return;
  e.waitUntil(takeAll().then(function(files){
    return differs(files).then(function(d){
      if (!d) return port.postMessage({ result:'latest' });
      port.postMessage({ changing:true });
      return store(files).then(function(){ port.postMessage({ result:'updated' }); });
    });
  }).catch(function(){ port.postMessage({ result:'failed' }); }));
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf(AUDIO_PATH) === 0) return;

  e.respondWith(current().then(function(name){
    if (!name){
      /* 端末が控えだけを消していた時。画面はネットから出し、裏で控えを作り直す */
      if (req.mode === 'navigate') e.waitUntil(takeAll().then(store).catch(function(){}));
      return fetch(req);
    }
    return caches.open(name).then(function(c){
      return c.match(req, { ignoreSearch: true }).then(function(hit){
        if (hit) return hit;
        return fetch(req).then(function(res){
          if (res && res.status === 200 && res.type === 'basic') c.put(req, res.clone()).catch(function(){});
          return res;
        }, function(){
          if (req.mode === 'navigate') return c.match('./index.html');
          return Response.error();
        });
      });
    });
  }));
});
