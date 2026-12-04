/* 古い Service Worker を外すためだけのファイル（消さないこと）。
   以前は ichiji/ に専用の Service Worker を登録していた。すでに iPad に入っているその古い版が、
   このファイルに入れ替わって自分自身を外し、ichiji-drill- で始まる古いキャッシュを消す。
   いまの Service Worker はルートの sw.js 1つ。 */
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.map(function(k){ return k.indexOf('ichiji-drill-') === 0 ? caches.delete(k) : null; }));
    }).then(function(){ return self.registration.unregister(); })
  );
});
