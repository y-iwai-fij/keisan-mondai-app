/* 英語ドリル — Service Worker（eigo/ の中だけ）
   ネットワーク優先・失敗時キャッシュ。更新は自動で反映され、オフラインでも開ける。
   ファイルを直したら CACHE の版番号を上げる。
   音は版の番号が付かない eigo-drill-audio に、ページの側（app.js）が保存する。ここでは触らない。 */
var CACHE = 'eigo-drill-v1';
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
  './data/audio.json'
];
var OLD = /^eigo-drill-v\d+$/;
var AUDIO_PATH = new URL('./audio/', self.location.href).pathname;

self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(CACHE)
      .then(function(c){
        return Promise.all(ASSETS.map(function(u){
          return c.add(new Request(u, { cache: 'reload' })).catch(function(){});
        }));
      })
      .then(function(){ return self.skipWaiting(); })
  );
});

/* 取り込みで取れなかったファイルは、前の版の保存から写す */
function carryOver(keys){
  var olds = keys.filter(function(k){ return k !== CACHE && OLD.test(k); }).reverse();
  return caches.open(CACHE).then(function(c){
    return Promise.all(ASSETS.map(function(u){
      return c.match(u).then(function(hit){
        if (hit) return null;
        return olds.reduce(function(p, k){
          return p.then(function(res){
            return res || caches.open(k).then(function(o){ return o.match(u); });
          });
        }, Promise.resolve(undefined)).then(function(res){
          return res ? c.put(u, res) : null;
        });
      });
    }));
  });
}

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      /* 保存場所は同じアカウントの Pages 全部で共有。自分の古い版だけを消す（音は残す） */
      return carryOver(keys).catch(function(){}).then(function(){
        return Promise.all(keys.map(function(k){
          return (k !== CACHE && OLD.test(k)) ? caches.delete(k) : null;
        }));
      });
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf(AUDIO_PATH) === 0) return;

  e.respondWith(
    fetch(req).then(function(res){
      if (res && res.status === 200 && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put(req, copy); });
      }
      return res;
    }).catch(function(){
      return caches.open(CACHE).then(function(c){
        return c.match(req, { ignoreSearch: true }).then(function(hit){
          if (hit) return hit;
          return req.mode === 'navigate' ? c.match('./index.html') : Response.error();
        });
      });
    })
  );
});
