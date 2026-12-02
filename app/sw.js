/* Office Hub phone: offline shell. Office data (script.google.com) and routing are never cached here;
   the app keeps its own last-saved copy (including the finalized District Day) on the phone. */
var CACHE = 'office-hub-phone-v3b';
var TILES = 'office-hub-tiles-v1';
var TILE_MAX = 600;
var SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css?v=3.1', 'js/config.js?v=3.1', 'js/api.js?v=3.1', 'js/app.js?v=3.1',
  'img/apple-touch-icon.png?v=1', 'img/icon-192.png?v=1', 'img/icon-192.png', 'img/icon-512.png', 'img/wi-seal-loader.png'
];
/* Map libraries (~1.2 MB) are not precached; they load only when the District Day tab is opened. */
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return /^office-hub-(phone|tiles)-/.test(k) && k !== CACHE && k !== TILES; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function trim(cache) {
  return cache.keys().then(function (keys) { if (keys.length <= TILE_MAX) return; return Promise.all(keys.slice(0, keys.length - TILE_MAX).map(function (k) { return cache.delete(k); })); });
}
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var u = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(u.hostname) || /project-osrm\.org$/.test(u.hostname)) return;
  if (u.hostname === 'tiles.openfreemap.org') {
    e.respondWith(caches.open(TILES).then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (res) { if (res && res.ok) { c.put(req, res.clone()).then(function () { return trim(c); }); } return res; });
        return hit ? (net.catch(function () {}), hit) : net;
      });
    }));
    return;
  }
  if (u.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (res) { var cp = res.clone(); caches.open(CACHE).then(function (c) { c.put('index.html', cp); }); return res; })
      .catch(function () { return caches.match('index.html').then(function (r) { return r || caches.match('./'); }); }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) { if (res && res.ok) c.put(req, res.clone()); return res; });
      return hit ? (net.catch(function () {}), hit) : net;
    });
  }));
});
