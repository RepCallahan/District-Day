/* Office Hub phone v28: offline shell. Office data (the Callahan Office server) and routing are never cached here;
   the app keeps its own last-saved copy (including the finalized District Day) on the phone. */
var CACHE = 'office-hub-phone-v28-14';
var TILES = 'office-hub-tiles-v1';
var TILE_MAX = 600;
var SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css?v=28.5', 'js/config.js?v=28.6', 'js/update-lock.js?v=6', 'js/problem-report.js?v=20261219a', 'js/api.js?v=28.0', 'js/pdf-view.js?v=28.6', 'js/app.js?v=28.6',
  'img/apple-touch-icon.png?v=1', 'img/icon-192.png?v=1', 'img/icon-192.png', 'img/icon-urgent-192.png', 'img/icon-512.png', 'img/wi-seal-loader.png'
];
/* Map libraries (~1.2 MB) are not precached; they load only when the District Day tab is opened.
   The PDF library (js/pdfjs) is the same: it loads the first time a Dropbox document is opened. */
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
  if (/project-osrm\.org$/.test(u.hostname) || /\.workers\.dev$/.test(u.hostname)) return;   // v24: office data on Cloudflare is never cached either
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

/* ---------- push notifications (v4) ---------- */
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { try { d = { body: e.data.text() }; } catch (y) { d = {}; } }
  var title = String(d.title || 'Office Hub').slice(0, 100);
  var opts = { body: String(d.body || '').slice(0, 240), icon: 'img/icon-192.png', data: { url: String(d.url || '') } };
  if (d.tag) opts.tag = String(d.tag).slice(0, 60);
  if (d.level === 'urgent' && /^leave-/.test(String(d.tag || ''))) {
    // v23 "Time to leave" (District Day): sent as urgent so it is never held, but shown with the regular icon and title (no "URGENT:", no red).
    opts.requireInteraction = true; opts.vibrate = [300, 120, 300]; opts.renotify = true;
  } else if (d.level === 'urgent') {
    // Best effort. iPhone web notifications cannot change the sound or vibrate; where supported (Android, desktop) these apply.
    title = 'URGENT: ' + title; opts.icon = 'img/icon-urgent-192.png'; opts.requireInteraction = true;
    opts.vibrate = [500, 150, 500, 150, 500, 150, 500]; opts.renotify = true; if (!opts.tag) opts.tag = 'urgent';
  } else if (d.level === 'silent') { opts.silent = true; opts.vibrate = []; }
  var bm = /[#&]n=(\d{1,3})(?:&|$)/.exec(opts.data.url), badge = null;                 // v5: Home Screen badge number rides in the link
  if (bm && self.navigator && 'setAppBadge' in self.navigator) { var n = +bm[1]; badge = (n > 0 ? self.navigator.setAppBadge(n) : self.navigator.clearAppBadge()); }
  e.waitUntil(Promise.all([self.registration.showNotification(title.slice(0, 120), opts), Promise.resolve(badge).catch(function () {})]));   // iOS needs a visible notification every time
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var m = /^#go=(hub|off|day)(?:&|$)/.exec((e.notification.data && e.notification.data.url) || ''), go = m ? m[1] : 'hub';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].url.indexOf(self.registration.scope) === 0 && 'focus' in list[i]) { list[i].postMessage({ type: 'ohp-go', go: go }); return list[i].focus(); }
    }
    return self.clients.openWindow(self.registration.scope + '#go=' + go);
  }));
});
