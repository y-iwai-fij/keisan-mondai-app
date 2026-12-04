/* 角度ドリル — Service Worker
   ネットワーク優先・失敗時キャッシュ（network first, cache fallback）
   → 更新は自動で反映され、オフラインでも起動できる。
   スコープはこのフォルダ（kakudo/）だけ。連立ドリル（ルート）・1次関数ドリル（ichiji/）とは別のキャッシュ。
   本体を更新したら CACHE の版番号を上げること。 */
var CACHE = 'kakudo-drill-v1';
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
        /* 自分のキャッシュ以外でも、連立ドリル（renritsu-…）・1次関数ドリル（ichiji-…）のキャッシュには触らない */
        return (k === CACHE || k.indexOf('kakudo-drill-') !== 0) ? null : caches.delete(k);
      }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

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
