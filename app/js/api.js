/* Office Hub phone: talks to the Office Hub Apps Script (Phone add-on), and (v24) to the Office Hub's Cloudflare link when the office says so.
   Requests are POSTed as text/plain starting with "OFFICEPHONE1:" (no CORS preflight).
   This file holds no keys. The device token is created by the script at pairing and kept
   only on this phone; the PIN is never stored (only a salted hash for offline unlock). */
(function (root) {
  'use strict';
  var C = root.OHP_CONFIG || {};
  var P = C.STORE || 'officehub.phone.';
  var PREFIX = 'OFFICEPHONE1:';
  var TIMEOUT = 25000;
  var URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/?#]+\/|macros\/)s\/[A-Za-z0-9_-]{10,}\/exec$/;
  var LOCAL_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/[^?#]*$/; // local testing only

  function ls(k, v) {
    try {
      if (arguments.length === 1) { var raw = root.localStorage.getItem(P + k); return raw == null ? null : JSON.parse(raw); }
      if (v == null) root.localStorage.removeItem(P + k); else root.localStorage.setItem(P + k, JSON.stringify(v));
    } catch (e) { return null; }
    return v;
  }
  function cleanUrl(u) { return String(u || '').trim().split('#')[0].split('?')[0].replace(/\/+$/, ''); }
  function isUrl(u) { u = cleanUrl(u); return URL_RE.test(u) || LOCAL_RE.test(u); }
  function url() { var u = ls('url') || C.OFFICE_URL || ''; return isUrl(u) ? cleanUrl(u) : ''; }
  /* v24 CFRoute: the office adds "route" to its answers once the Cloudflare copy is on. reads = reading from Cloudflare,
     live = everything to Cloudflare. No note (today) = everything to the Google link, exactly as before. Only for the
     built-in office link; a phone set up with another link is never redirected. If Cloudflare cannot be reached, the
     same request is sent once to the Google link (which hands it on or answers it), but only if it is safe to repeat. */
  var CF_RE = /^https:\/\/(office-hub-api|callahan-office)\.[a-z0-9-]+\.workers\.dev$/;   // v26: the new name too
  var READS = { sync: 1, hub: 1, 'to.view': 1, 'dd.feed': 1, 'dd.day': 1, me: 1, 'push.info': 1, 'dd.staff': 1, 'dd.photo.get': 1, ping: 1 };
  function cfUrl() { var u = cleanUrl(C.CF_URL || ''); return CF_RE.test(u) || LOCAL_RE.test(u) ? u : ''; }
  /* v25 CFFirst: with no route note yet (a new phone, pairing, signing in) the Cloudflare link is used first, as if the office said "live".
     A note still wins (reads / live); if Cloudflare cannot be reached a reading request goes once to the Google link, as in v24. */
  function route() { var r = ls('route'); return r === 'live' || r === 'reads' ? r : (cfUrl() ? 'live' : ''); }
  function noteRoute(j) { if (j && j.route && typeof j.route.m === 'string') ls('route', j.route.m === 'live' || j.route.m === 'reads' ? j.route.m : null); }
  function pick(payload, base) {
    var cf = cfUrl(), m = route();
    if (!cf || !m || !base || base !== cleanUrl(C.OFFICE_URL || '')) return base;
    if (m === 'live' || READS[payload.a]) return cf;
    return base;
  }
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
    var base = opts.url || url();
    if (!base) return Promise.reject(err('NO_URL'));
    var target = pick(payload, base);   // v25: pairing (it passes the link typed or the built-in one) is also sent to Cloudflare when that link is the built-in office link (pick() only redirects the built-in link)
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
    return fetch(target, init).then(null, function (e) {
      if (target === base || (e && e.name === 'AbortError') || !(READS[payload.a] || RETRY[payload.a])) throw e;
      return fetch(base, init);   // v24: Cloudflare not reachable -> the Google link, once (only requests that are safe to repeat)
    }).then(function (res) { return res.text(); }, function (e) {
      if (timer) clearTimeout(timer);
      throw err(e && e.name === 'AbortError' ? 'TIMEOUT' : 'OFFLINE');
    }).then(function (txt) {
      if (timer) clearTimeout(timer);
      var j = null;
      try { j = JSON.parse(txt); } catch (e) { throw err('NO_ADDON'); }
      noteRoute(j);   // v24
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
        ls('url', cleanUrl(u)); ls('token', j.token); ls('me', j.me); ls('welcomed', null); setSession(j.s, j.exp, j.keep);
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
