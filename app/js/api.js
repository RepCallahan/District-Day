/* Office Hub phone v28 (CallahanOffice): talks to the Callahan Office server only (OHP_CONFIG.CF_URL). No other address, no fallback.
   Requests are POSTed as text/plain starting with "OFFICEPHONE1:" (no CORS preflight).
   This file holds no keys. The device token is created by the office at pairing and kept
   only on this phone; the PIN is never stored (only a salted hash for offline unlock). */
(function (root) {
  'use strict';
  var C = root.OHP_CONFIG || {};
  var P = C.STORE || 'officehub.phone.';
  var PREFIX = 'OFFICEPHONE1:';
  var TIMEOUT = 25000;
  var LOCAL_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/[^?#]*$/; // local testing only

  function ls(k, v) {
    try {
      if (arguments.length === 1) { var raw = root.localStorage.getItem(P + k); return raw == null ? null : JSON.parse(raw); }
      if (v == null) root.localStorage.removeItem(P + k); else root.localStorage.setItem(P + k, JSON.stringify(v));
    } catch (e) { return null; }
    return v;
  }
  function cleanUrl(u) { return String(u || '').trim().split('#')[0].split('?')[0].replace(/\/+$/, ''); }
  function isUrl(u) { u = cleanUrl(u); return u === cfUrl() || LOCAL_RE.test(u); }
  function url() { return cfUrl(); }   // v28: always the Callahan Office server (a link saved by an older version is not used)
  var CF_RE = /^https:\/\/callahan-office\.[a-z0-9-]+\.workers\.dev$/;
  var READS = { sync: 1, hub: 1, 'to.view': 1, 'dd.feed': 1, 'dd.day': 1, me: 1, 'push.info': 1, 'dd.staff': 1, 'dd.photo.get': 1, ping: 1 };
  function cfUrl() { var u = cleanUrl(C.CF_URL || ''); return CF_RE.test(u) || LOCAL_RE.test(u) ? u : ''; }
  function route() { return 'live'; }
  function pick() { return cfUrl(); }
  function err(code, extra) { var e = new Error(code); e.code = code; if (extra) Object.keys(extra).forEach(function (k) { e[k] = extra[k]; }); return e; }

  var session = null;
  var pend = null;   // v8: a Face ID unlock that the office is still checking (requests wait for it instead of failing)
  function setPending(p) {
    pend = p || null;
    if (p) p.then(function () { if (pend === p) pend = null; }, function () { if (pend === p) pend = null; });
  }
  /* v5: staff sessions are kept on the phone (default 30 days, set by the office); admin sessions last until the app is closed. */
  function setSession(s, exp, keep) {
    session = s ? { s: s, exp: exp, keep: !!keep } : null;
    try {
      root.sessionStorage.removeItem(P + 's'); root.localStorage.removeItem(P + 'sk');
      if (s) (keep ? root.localStorage : root.sessionStorage).setItem(P + (keep ? 'sk' : 's'), JSON.stringify(session));
    } catch (e) {}
  }
  function getSession() {
    if (!session) { try { session = JSON.parse(root.sessionStorage.getItem(P + 's') || root.localStorage.getItem(P + 'sk') || 'null'); } catch (e) { session = null; } }
    if (session && session.exp && session.exp < Date.now() + 60000) session = null;
    return session;
  }

  /* v6: an iPhone's first request after waking up often fails before the radio is ready. Requests that only read
     (or are safe to repeat) get one quiet retry 0.7 s later before the app calls it "offline". */
  var RETRY = { sync: 1, hub: 1, 'to.view': 1, 'dd.feed': 1, 'dd.day': 1, 'dd.staff': 1, 'dd.photo.get': 1, 'push.info': 1, unlock: 1, 'wa.challenge': 1, ping: 1, 'ann.read': 1, me: 1 };
  function call(payload, opts) {
    opts = opts || {};
    return call1(payload, opts).then(null, function (e) {
      if (!e || e.code !== 'OFFLINE' || opts.noRetry || !RETRY[payload.a]) throw e;
      return new Promise(function (r) { setTimeout(r, 700); }).then(function () { return call1(payload, opts); });
    });
  }
  function call1(payload, opts) {
    var base = url();
    if (!base) return Promise.reject(err('NO_URL'));
    var target = base;   // v28: the Callahan Office server   // v25: pairing (it passes the link typed or the built-in one) is also sent to Cloudflare when that link is the built-in office link (pick() only redirects the built-in link)
    if (!opts.noAuth) {
      var s = getSession();
      if (!s && pend) {
        var pw = pend;
        return pw.then(function () { return call1(payload, opts); }, function (e) {
          if (e && (e.code === 'OFFLINE' || e.code === 'TIMEOUT')) throw err(e.code);
          return call1(payload, opts);
        });
      }
      if (!s) return Promise.reject(err('LOCKED'));
      payload.s = s.s;
    }
    if (C.VERSION) payload.cv = String(C.VERSION).split('.').slice(0, 2).join('.');   // v23: app version (the office picks the alert look)
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, opts.timeout || TIMEOUT) : null;
    var init = {
      method: 'POST', redirect: 'follow', credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: PREFIX + JSON.stringify(payload), signal: ctrl ? ctrl.signal : undefined
    };
    return fetch(target, init).then(function (res) { return res.text(); }, function (e) {
      if (timer) clearTimeout(timer);
      throw err(e && e.name === 'AbortError' ? 'TIMEOUT' : 'OFFLINE');
    }).then(function (txt) {
      if (timer) clearTimeout(timer);
      var j = null;
      try { j = JSON.parse(txt); } catch (e) { throw err('NO_ADDON'); }
      if (!j || !j.ok) {
        var e2 = err((j && j.code) || 'ERROR', j || {});
        if (e2.code === 'LOCKED' || e2.code === 'REVOKED') setSession(null);
        throw e2;
      }
      return j;
    });
  }

  /* ---- PIN hash for offline unlock only (the script checks the real PIN when online) ---- */
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function randHex(n) { var a = new Uint8Array(n); root.crypto.getRandomValues(a); return hex(a.buffer); }
  function pinHash(pin, salt) {
    var enc = new TextEncoder();
    if (!root.crypto || !root.crypto.subtle) return Promise.resolve('');
    return root.crypto.subtle.importKey('raw', enc.encode(String(pin)), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return root.crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 150000, hash: 'SHA-256' }, k, 256);
    }).then(hex);
  }
  function rememberPin(pin) {
    var salt = randHex(16);
    return pinHash(pin, salt).then(function (h) { if (h) ls('pinlocal', { salt: salt, h: h }); });
  }
  function checkPinOffline(pin) {
    var p = ls('pinlocal');
    if (!p || !p.h) return Promise.resolve(false);
    return pinHash(pin, p.salt).then(function (h) { return !!h && h === p.h; });
  }

  function forget() {
    ['token', 'me', 'pinlocal', 'cache.hub', 'cache.feed', 'cache.to', 'cache.days', 'routes', 'tab', 'day', 'arrivals', 'arrq', 'push', 'push.key', 'faceid', 'fidnext', 'v5', 'welcomed'].forEach(function (k) { ls(k, null); });
    setSession(null);
  }

  root.OHPApi = {
    ls: ls, url: url, isUrl: isUrl, route: route, pick: pick, cleanUrl: cleanUrl, call: call, err: err,
    setSession: setSession, getSession: getSession, setPending: setPending, rememberPin: rememberPin, checkPinOffline: checkPinOffline, forget: forget,
    pair: function (u, code, pin, label) {
      return call({ a: 'pair', code: code, pin: pin, label: label }, { url: u, noAuth: true }).then(function (j) {
        ls('url', url()); ls('token', j.token); ls('me', j.me); ls('welcomed', null); setSession(j.s, j.exp, j.keep);
        return rememberPin(pin).then(function () { return j; });
      });
    },
    unlock: function (pin) {
      return call({ a: 'unlock', token: ls('token'), pin: pin }, { noAuth: true }).then(function (j) {
        ls('me', j.me); setSession(j.s, j.exp, j.keep);
        if (j.next && j.next.c) ls('fidnext', j.next);   // v8: the next Face ID check, kept for a quick unlock
        return rememberPin(pin).then(function () { return j; });
      });
    }
  };
})(window);
