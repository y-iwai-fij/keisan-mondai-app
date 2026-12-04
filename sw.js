/* 連立方程式 練習ドリル — Service Worker
   ネットワーク優先・失敗時キャッシュ（network first, cache fallback）
   → 更新は自動で反映され、オフラインでも起動できる。
   本体を更新したら CACHE の版番号を上げること。
   ichiji/（1次関数ドリル）・kakudo/（角度ドリル）は別アプリ。このスコープ（./）はそこも覆うので、
   ichiji/・kakudo/ 配下の要求には手を出さない（出すとオフラインで連立の index.html を返してしまう）。 */
var CACHE = 'renritsu-drill-v8';
var ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-512.png'
];

self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(CACHE)
      .then(function(c){ return c.addAll(ASSETS); })
      .then(function(){ return self.skipWaiting(); })
      .catch(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.map(function(k){
        /* キャッシュは同じオリジンで共有される。1次関数ドリル（ichiji-…）・角度ドリル（kakudo-…）のキャッシュは消さない */
        return (k === CACHE || k.indexOf('renritsu-drill-') !== 0) ? null : caches.delete(k);
      }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET') return;
  var u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  if (/\/(ichiji|kakudo)(\/|$)/.test(u.pathname)) return;

  e.respondWith(
    fetch(req).then(function(res){
      if (res && res.status === 200 && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put(req, copy); });
      }
      return res;
    }).catch(function(){
      return caches.match(req).then(function(hit){
        return hit || caches.match('./index.html');
      });
    })
  );
});
