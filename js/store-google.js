/* District Day: Google Apps Script storage (OFFICEDATA1).
   The Web App URL is pasted in Settings and kept in Trello board-shared
   pluginData (key "ddp"), or in this browser only when the planner is
   opened outside Trello (for a first test). A long random access key is
   created in the browser, claimed on the script, and stored next to the
   URL. The key is never shown. This file does not contain, request, or
   display a Trello key or token. */
(function (root) {
  'use strict';
  var PREFIX = 'OFFICEDATA1:';
  var CONFIG_KEY = 'ddp';
  var LS_CFG = 'ddp.script.cfg';
  var TIMEOUT_MS = 25000;
  var APP = 'planner';
  var URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/?#]+\/|macros\/)s\/[A-Za-z0-9_-]{10,}\/exec$/;
  var LOCAL_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/.+/i;

  function cleanUrl(u) {
    return String(u || '').trim().split('#')[0].replace(/\/+$/, '');
  }
  function isScriptUrl(u) { return URL_RE.test(cleanUrl(u).split('?')[0]); }
  function isBackendUrl(u) {
    u = cleanUrl(u);
    return isScriptUrl(u) || LOCAL_RE.test(u);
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
        if (j) { e.rev = j.rev; e.message = j.message || e.message; }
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

  function GoogleOfficeData(cfg) {
    cfg = cfg || {};
    function call(payload, opts) {
      if (!cfg.u || !cfg.s) return Promise.reject(makeErr('NO_CONFIG'));
      payload.app = payload.app || APP;
      payload.k = cfg.s;
      return request(cfg.u, payload, opts);   // v12: + opts (longer wait for photos)
    }
    return {
      name: 'Google storage',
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

  function connect(t, url) {
    url = cleanUrl(url);
    if (!isBackendUrl(url)) return Promise.reject(makeErr('BAD_URL'));
    return getConfig(t).then(function (existing) {
      // Reuse the existing key when the URL is unchanged. Do not write a new
      // config until the script answers, so a typo cannot disconnect the board.
      var key = (existing && existing.s && existing.u === url) ? existing.s : newSecret();
      return request(url, { a: 'ping', app: APP }).then(function () {
        return request(url, { a: 'claim', app: APP, k: key });
      }).then(function () {
        return setConfig(t, { u: url, s: key, on: 1 });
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
    GoogleOfficeData: GoogleOfficeData,
    newSecret: newSecret,
    request: request
  };
})(window);
