/* 計算ドリル — Service Worker（アプリ全体で1つ）
   ネットワーク優先・失敗時キャッシュ（network first, cache fallback）
   → 更新は自動で反映され、オフラインでもメニューと全ドリルが起動できる。
   スコープはルート（./）。メニューと renritsu/・ichiji/・kakudo/ をまとめて覆う。
   ドリルを足したら ASSETS に './<フォルダ>/' と './<フォルダ>/index.html' を足し、
   どれかを更新したら CACHE の版番号を上げること。 */
var CACHE = 'keisan-drill-v5';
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
      /* 1つが取れなくても他は保存する（addAll は1つ失敗すると全部やり直しになる）。
         cache:'reload' はブラウザの HTTP キャッシュを通さず取る（公開直後に古い画面を保存しないため） */
      .then(function(c){
        return Promise.all(ASSETS.map(function(u){
          return c.add(new Request(u, { cache: 'reload' })).catch(function(){});
        }));
      })
      .then(function(){ return self.skipWaiting(); })
  );
});

/* 取り込みで取れなかったファイルを、前の版のキャッシュ（新しい方から）写す。
   前の版を消しても、オフラインで開けるファイルが減らないようにするため */
function carryOver(keys){
  var olds = keys.filter(function(k){ return k !== CACHE && /^keisan-drill-/.test(k); }).reverse();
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
      /* このオリジン（y-iwai-fij.github.io）は同じアカウントの Pages 全部で共有なので、
         このアプリの名前で始まるキャッシュで、今の版以外だけを消す */
      return carryOver(keys).catch(function(){}).then(function(){
        return Promise.all(keys.map(function(k){
          var mine = /^(renritsu|ichiji|kakudo|keisan)-drill-/.test(k);
          return (k === CACHE || !mine) ? null : caches.delete(k);
        }));
      });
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
