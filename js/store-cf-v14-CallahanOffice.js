/* District Day v14 (CallahanOffice): office storage (OFFICEDATA1) on the Callahan Office server (callahan-office /dd).
   Every request goes straight to the Callahan Office server; there is no other address and no fallback. The board's saved
   setting (Trello board-shared pluginData "ddp": {u, s, on}) is read as before and never changed: "s" is the access key,
   "on" means connected, "u" is only a marker. The key is never shown. This file does not contain, request, or display a
   Trello key or token. v14: every read records how long it took ("Last refresh" in Settings). */
(function (root) {
  'use strict';
  var PREFIX = 'OFFICEDATA1:';
  var CONFIG_KEY = 'ddp';
  var LS_CFG = 'ddp.script.cfg';
  var TIMEOUT_MS = 25000;
  var APP = 'planner';
  var LINK_RE = /^https?:\/\/[^\s/?#]+/i;
  var LOCAL_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/.+/i;
  var CF_DD_URL = root.DDP_CF_DD_URL || 'https://callahan-office.calvin-callahan.workers.dev/dd';   // the Callahan Office server (the only address)
  var VERSION = '20261212c';
  var LS_LAST = 'ddp.lastRefresh';
  var READS = { ping: 1, get: 1, feed: 1, day: 1, 'staff.get': 1, 'staff.photo.get': 1, progress: 1, 'staff.list': 1, timeoff: 1 };
  function routeGet() { return 'cf'; }
  function nowMs() { return (root.performance && root.performance.now) ? root.performance.now() : Date.now(); }
  function clockText(at) { var d = new Date(at), h = d.getHours(), m = d.getMinutes(); return (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + ' ' + (h < 12 ? 'AM' : 'PM'); }
  function lastRefresh() { try { return JSON.parse(root.localStorage.getItem(LS_LAST) || 'null'); } catch (e) { return null; } }
  function refreshText(r) { r = r || lastRefresh(); if (!r || !r.at) return 'Last refresh: not yet'; return 'Last refresh: ' + (Math.max(0, r.ms) / 1000).toFixed(1) + 's at ' + clockText(r.at); }
  function showInfo() {
    try {
      var v = root.document.getElementById('app-version'); if (v) v.textContent = 'Version 14 (' + VERSION + ')';
      var e = root.document.getElementById('app-refresh'); if (e) e.textContent = refreshText();
    } catch (x) {}
  }
  function noteRefresh(t0) {
    var r = { ms: Math.round(nowMs() - t0), at: Date.now() };
    try { root.localStorage.setItem(LS_LAST, JSON.stringify(r)); } catch (e) {}
    showInfo();
  }
  if (root.document && root.document.addEventListener) root.document.addEventListener('DOMContentLoaded', showInfo);

  function cleanUrl(u) {
    return String(u || '').trim().split('#')[0].replace(/\/+$/, '');
  }
  function isScriptUrl(u) { return LINK_RE.test(cleanUrl(u)); }   // a saved marker (any link); requests never use it
  function isBackendUrl(u) {
    u = cleanUrl(u);
    return isScriptUrl(u) || LOCAL_RE.test(u) || !u;
  }
  function makeErr(code, extra) {
    var err = new Error(code);
    err.code = code;
    if (extra) Object.keys(extra).forEach(function (k) { err[k] = extra[k]; });
    return err;
  }
  function newSecret() {
    var c = root.crypto || (typeof crypto !== 'undefined' ? crypto : null);
    if (!c || typeof c.getRandomValues !== 'function') throw makeErr('NO_CRYPTO');
    var bytes = new Uint8Array(48);
    c.getRandomValues(bytes);
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += chars.charAt(bytes[i] & 63);
    return out;
  }
  function request(url, payload, opts) {
    opts = opts || {};
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (ctrl) timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, opts.timeout || TIMEOUT_MS);
    return fetch(url, {
      method: 'POST',
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: PREFIX + JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      return res.text().then(function (txt) { return { ok: res.ok, status: res.status, txt: txt }; });
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      var j = null;
      try { j = JSON.parse(r.txt); } catch (e) { throw makeErr('BAD_RESPONSE'); }
      if (!j || !j.ok) {
        var e = makeErr((j && j.code) || 'ERROR');
        if (j) { e.rev = j.rev; e.message = j.message || e.message; e.ddRoute = j.ddRoute; }   // v13: + ddRoute
        throw e;
      }
      return j;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw makeErr(err && err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK');
    });
  }

  function trelloIframe() {
    try {
      if (root === root.parent) return null; // opened as a normal page, not the Trello modal
      if (root.TrelloPowerUp && typeof root.TrelloPowerUp.iframe === 'function') {
        return root.TrelloPowerUp.iframe();
      }
    } catch (e) {}
    return null;
  }
  function lsGet() {
    try { return JSON.parse(root.localStorage.getItem(LS_CFG) || 'null'); } catch (e) { return null; }
  }
  function lsSet(cfg) {
    try { root.localStorage.setItem(LS_CFG, JSON.stringify(cfg)); } catch (e) {}
    return cfg;
  }
  function getConfig(t) {
    if (t && t.get) {
      return Promise.resolve().then(function () { return t.get('board', 'shared', CONFIG_KEY); })
        .then(function (raw) { return raw && raw.u ? raw : null; }, function () { return lsGet(); });
    }
    return Promise.resolve(lsGet());
  }
  function setConfig(t, cfg) {
    var packed = { u: cleanUrl(cfg.u), s: String(cfg.s), on: cfg.on ? 1 : 0 };
    if (t && t.set) {
      return Promise.resolve().then(function () { return t.set('board', 'shared', CONFIG_KEY, packed); })
        .then(function () { return packed; }, function () { throw makeErr('CONFIG_SAVE'); });
    }
    return Promise.resolve(lsSet(packed));
  }
  function maskUrl(u) {
    u = cleanUrl(u);
    if (!u) return '';
    if (u.length < 28) return u;
    return u.slice(0, 36) + '…' + u.slice(-10);
  }

  function GoogleOfficeData(cfg) {   // (older name kept so callers keep working)
    cfg = cfg || {};
    function call(payload, opts) {
      if (!cfg.u || !cfg.s) return Promise.reject(makeErr('NO_CONFIG'));
      payload.app = payload.app || APP;
      payload.k = cfg.s;
      var t0 = nowMs();   // v14: always the Callahan Office server
      return request(CF_DD_URL, payload, opts).then(function (j) {
        if (READS[payload.a]) noteRefresh(t0);
        return j;
      });
    }
    return {
      name: 'Office storage',
      persistent: true,
      get: function () {
        return call({ a: 'get' }).then(function (j) {
          return { has: !!j.has, rev: j.rev | 0, body: j.has ? j.body : '' };
        });
      },
      put: function (body, base) {
        return call({ a: 'put', body: body, base: base | 0 }).then(function (j) { return { rev: j.rev | 0 }; });
      },
      finalize: function (payload) {
        return call({ a: 'finalize', day: payload.day, summary: payload.summary, files: payload.files });
      },
      feed: function () { return call({ a: 'feed' }); },
      day: function (id) { return call({ a: 'day', id: id }); },
      checkin: function (payload) { return call({ a: 'checkin', checkin: payload }); },
      timeoff: function (payload) { return call({ a: 'timeoff', timeoff: payload || {} }); },
      // v8: staff notes and photos (read-only here; staff add them in the Office Hub phone app) and Reopen for a completed day
      staff: function (dayId) { return call({ a: 'staff.get', dayId: dayId }); },
      photo: function (photoId) { return call({ a: 'staff.photo.get', photoId: photoId }); },
      reopen: function (p) { return call({ a: 'day.reopen', dayId: p.dayId, staffName: p.staffName || '', source: 'planner' }); },
      // v12 StaffAlerts (District Day script v8): office staff list, live progress, notes/photos from the computer, Complete day
      staffList: function () { return call({ a: 'staff.list' }); },
      progress: function (dayId) { return call({ a: 'progress', dayId: dayId }); },
      note: function (p) { return call({ a: 'staff.note', dayId: p.dayId, meetingId: p.meetingId, meetingTitle: p.meetingTitle || '', text: p.text || '', staffId: p.staffId, staffName: p.staffName || '', byId: p.byId, byName: p.byName || '', source: 'planner' }); },
      photoAdd: function (p) { return call({ a: 'staff.photo.add', dayId: p.dayId, meetingId: p.meetingId, meetingTitle: p.meetingTitle || '', data: p.data, thumb: p.thumb, w: p.w, h: p.h, byId: p.byId, byName: p.byName || '', source: 'planner' }, { timeout: 90000 }); },
      photoRemove: function (p) { return call({ a: 'staff.photo.remove', photoId: p.photoId, byId: p.byId, byName: p.byName || '', source: 'planner' }); },
      complete: function (p) { return call({ a: 'day.complete', dayId: p.dayId, staffId: p.staffId || '', staffName: p.staffName || '', source: 'planner' }); }
    };
  }

  // v14: connects this board to office storage on the Callahan Office server (no link to paste). An existing key is always reused.
  function connect(t) {
    return getConfig(t).then(function (existing) {
      if (existing && existing.s && existing.on) return existing;   // already connected: nothing is changed
      var key = (existing && existing.s) ? existing.s : newSecret();
      return request(CF_DD_URL, { a: 'ping', app: APP }).then(function () {
        return request(CF_DD_URL, { a: 'claim', app: APP, k: key });
      }).then(function () {
        return setConfig(t, { u: (existing && existing.u) || CF_DD_URL, s: key, on: 1 });
      });
    });
  }

  function attach(t) {
    return getConfig(t).then(function (cfg) {
      if (!cfg || !cfg.u || !cfg.s || !cfg.on) return null;
      var backend = GoogleOfficeData(cfg);
      if (root.DDPStore && DDPStore.use) DDPStore.use(backend);
      return { cfg: cfg, backend: backend };
    });
  }

  root.DDPGoogle = {
    APP: APP,
    CONFIG_KEY: CONFIG_KEY,
    PREFIX: PREFIX,
    trelloIframe: trelloIframe,
    isScriptUrl: isScriptUrl,
    isBackendUrl: isBackendUrl,
    cleanUrl: cleanUrl,
    maskUrl: maskUrl,
    getConfig: getConfig,
    setConfig: setConfig,
    connect: connect,
    attach: attach,
    GoogleOfficeData: GoogleOfficeData, OfficeData: GoogleOfficeData,
    route: routeGet,
    VERSION: VERSION, CF_DD_URL: CF_DD_URL, refreshText: refreshText, showInfo: showInfo, lastRefresh: lastRefresh,   // v14
    newSecret: newSecret,
    request: request
  };
})(window);
