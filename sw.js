/* 計算ドリル — Service Worker（アプリ全体で1つ）
   ネットワーク優先・失敗時キャッシュ（network first, cache fallback）
   → 更新は自動で反映され、オフラインでもメニューと全ドリルが起動できる。
   スコープはルート（./）。メニューと renritsu/・ichiji/・kakudo/ をまとめて覆う。
   ドリルを足したら ASSETS に './<フォルダ>/' と './<フォルダ>/index.html' を足し、
   どれかを更新したら CACHE の版番号を上げること。 */
var CACHE = 'keisan-drill-v1';
var ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-512.png',
  './renritsu/',
  './renritsu/index.html',
  './ichiji/',
  './ichiji/index.html',
  './kakudo/',
  './kakudo/index.html'
];

self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(CACHE)
      /* 1つが取れなくても他は保存する（addAll は1つ失敗すると全部やり直しになる） */
      .then(function(c){
        return Promise.all(ASSETS.map(function(u){ return c.add(u).catch(function(){}); }));
      })
      .then(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      /* このオリジンのキャッシュはこのアプリだけのもの。今の版以外
         （renritsu-drill-v*・ichiji-drill-v*・kakudo-drill-v*・古い keisan-drill-v*）は全部消す */
      return Promise.all(keys.map(function(k){ return k === CACHE ? null : caches.delete(k); }));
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
      return caches.match(req, { ignoreSearch: true }).then(function(hit){
        return hit || caches.match('./index.html');
      });
    })
  );
});
