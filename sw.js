// 오프라인용: 앱 파일을 폰에 담아 두고, 인터넷이 없어도 열리게
var CACHE = 'chunryong-out-v32';
var FILES = ['./', './index.html', './style.css', './qr.js', './app.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './chunryong.svg', './lotto.js', './lotto_data.js'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// 인터넷 먼저, 안 되면 담아 둔 파일 (공유하기 ?text= 주소도 index.html로)
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var same = new URL(e.request.url).origin === location.origin;
  if (!same) return; // 주소 찾기 등 바깥 주소는 그냥 통과
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok && same) {
      var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
    }
    // 서버가 잠깐 503 등을 내면 담아 둔 파일로
    if (!r.ok && same) return caches.match(e.request, { ignoreSearch: true }).then(function (m) { return m || r; });
    return r;
  }).catch(function () {
    return caches.match(e.request, { ignoreSearch: true }).then(function (m) {
      return m || (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined);
    });
  }));
});
