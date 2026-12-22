/* Office Hub phone app v1 (v9: Add to my Calendar in Settings; v10: coverage for admins): Office Hub, District Day (finalized days only, read-only), Time Off.
   Data comes from the Callahan Office server. No Trello key or token is used. */
(function () {
  'use strict';
  var A = window.OHPApi, C = window.OHP_CONFIG || {};
  var TZ = 'America/Chicago';
  var LOCS = {
    home: { label: 'Home', addr: 'N9048 Fox Farm Road, Tripoli, WI 54564', lat: 45.4434, lon: -90.0220 },
    pr: { label: 'Park and ride (Madison)', addr: 'American Center park and ride, US 151 / American Pkwy, Madison, WI', lat: 43.1478, lon: -89.2863 }
  };
  var S = { me: null, tab: 'hub', hub: null, feed: null, days: {}, to: null, sel: null, past: false, docCat: 'All', offline: false,
    drive: false, wake: null, watch: null, pos: null, loadedOnce: false, hiddenAt: 0, refreshT: null, annOpen: {},
    st: null, stDd: null, fast: false, busy: null, lastTry: 0, netFails: 0, feedAt: 0, offPin: null, offPinAt: 0,   // v6
    fidP: null, fidPay: null };   // v8: Face ID answer being checked / waiting for a connection

  /* ---------- tiny helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function now() { var t = A.ls('testNow'); if (t) { var off = A.ls('testNowAt') || Date.now(); return new Date(new Date(t).getTime() + (Date.now() - off)); } return new Date(); }
  function ctParts(d) {
    var o = {};
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(d || now()).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function today() { var p = ctParts(); return p.year + '-' + p.month + '-' + p.day; }
  function nowMin() { var p = ctParts(); return (+p.hour % 24) * 60 + (+p.minute); }
  function pd(s) { var a = String(s).split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function fd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function addDays(s, n) { var d = pd(s); d.setDate(d.getDate() + n); return fd(d); }
  var MS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var DWL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function fShort(s) { var d = pd(s); return DW[d.getDay()] + ', ' + MS[d.getMonth()] + ' ' + d.getDate(); }
  function fRange(a, b) { if (!b || a === b) return fShort(a); var x = pd(a), y = pd(b); return MS[x.getMonth()] + ' ' + x.getDate() + ' – ' + (x.getMonth() === y.getMonth() ? '' : MS[y.getMonth()] + ' ') + y.getDate(); }
  function fT(m) { if (m == null || isNaN(m)) return ''; m = Math.round(m); var x = ((m % 1440) + 1440) % 1440, h = Math.floor(x / 60), mm = x % 60; return (h % 12 || 12) + ':' + ('0' + mm).slice(-2) + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function fHM(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? fT(+m[1] * 60 + +m[2]) : ''; }
  function fDur(min) { min = Math.max(0, Math.round(min)); var h = Math.floor(min / 60), m = min % 60; return h ? h + ' hr' + (m ? ' ' + m + ' min' : '') : m + ' min'; }
  function num(n) { return String(Math.round(n * 100) / 100); }
  function dy(n) { return num(n) + (Math.abs(n) === 1 ? ' day' : ' days'); }
  function stamp(iso) { try { var d = new Date(iso); var p = ctParts(d); return MS[+p.month - 1] + ' ' + (+p.day) + ', ' + fT((+p.hour % 24) * 60 + +p.minute); } catch (e) { return ''; } }
  function hav(a, b) { var R = 6371000, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r; var x = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2); return 2 * R * Math.asin(Math.sqrt(x)); }
  function standalone() { return window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches); }
  var toastT;
  function toast(msg, warn) { var t = $('#toast'); delete t.dataset.retry; t.style.cursor = ''; t.removeAttribute('role'); t.textContent = msg; t.className = 'toast' + (warn ? ' warn' : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; if (OUT.failed.length) failNote(null); }, 3600); }   // v6: an unsaved change's note comes back after
  function loader(on, text) { var l = $('#app-loader'); if (text) $('#loader-text').textContent = text; if (on) { l.hidden = false; l.classList.remove('is-done'); } else { l.classList.add('is-done'); setTimeout(function () { if (l.classList.contains('is-done')) l.hidden = true; }, 380); } }
  function show(id) { ['scr-pair', 'scr-lock', 'scr-main'].forEach(function (x) { $('#' + x).hidden = x !== id; }); }
  function firstName(n) { return String(n || '').replace(/^(Rep\.|Sen\.)\s+/i, '').split(/\s+/)[0] || ''; }
  function initialsOf(name) {
    var parts = String(name || '').replace(/^(Rep\.|Sen\.)\s+/i, '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }
  function avatarHtml(person, cls) {
    person = person || {};
    var name = person.name || '', ini = person.initials || initialsOf(name), url = person.avatar || '';
    var inner = url ? '<img src="' + esc(url) + '" alt="" onerror="if (this.parentNode) this.replaceWith(document.createTextNode(this.parentNode.dataset.ini || String()))">' : esc(ini);
    return '<span class="avatar' + (cls ? ' ' + cls : '') + '" data-ini="' + esc(ini) + '" aria-hidden="true">' + inner + '</span>';
  }
  function previewUrl(raw) {
    var u = String(raw || '').trim();
    if (!/^https:\/\//i.test(u)) return '';
    var rk = '', rm = u.match(/[?&]resourcekey=([^&#]+)/i);
    if (rm) rk = '?resourcekey=' + rm[1];
    var m = u.match(/^https:\/\/(?:www\.)?docs\.google\.com\/(document|spreadsheets|presentation)(?:\/u\/\d+)?\/d\/([a-zA-Z0-9_-]+)/i);
    if (m) return 'https://docs.google.com/' + m[1].toLowerCase() + '/d/' + m[2] + '/preview' + rk;
    m = u.match(/^https:\/\/(?:www\.)?drive\.google\.com\/(?:drive\/u\/\d+\/)?file\/d\/([a-zA-Z0-9_-]+)/i);
    if (m) return 'https://drive.google.com/file/d/' + m[1] + '/preview' + rk;
    m = u.match(/^https:\/\/(?:www\.)?(?:drive|docs)\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i);
    if (m) return 'https://drive.google.com/file/d/' + m[1] + '/preview' + rk;
    return '';
  }
  /* v28.5: for a share link to one PDF in Dropbox, the address its contents can be read from (Dropbox does not allow its own
     page inside another page). '' for anything else. Same rule as dropboxPdfUrl in the Office Hub and on the office server: keep them the same. */
  function dropboxPdfUrl(raw) {
    var m = String(raw || '').trim().match(/^https:\/\/(?:www\.)?dropbox\.com(\/(?:scl\/fi|s)\/[^?#]+\.pdf)(?:\?([^#]*))?(?:#.*)?$/i);
    if (!m) return '';
    var keep = (m[2] || '').split('&').filter(function (p) { return p && !/^(dl|raw)=/i.test(p); });
    return 'https://dl.dropboxusercontent.com' + m[1] + '?' + keep.concat('dl=1').join('&');
  }
  function isDropboxUrl(u) { return /^\s*https:\/\/(?:www\.)?dropbox\.com\//i.test(u || ''); }
  function isDriveUrl(u) { return /https:\/\/(?:www\.)?(?:docs|drive)\.google\.com\//i.test(u || ''); }
  function openDoc(title, url, preview, bytes) {   // bytes: a PDF already on the phone (v28.6)
    url = String(url || ''); preview = preview || previewUrl(url);
    var pdf = bytes || dropboxPdfUrl(url);
    var wrap = $('#doc-wrap'), frame = $('#doc-frame'), fb = $('#doc-fallback'), drive = $('#doc-drive'), fl = $('#doc-fallback-link');
    if (!wrap) { if (url) window.open(url, '_blank', 'noopener'); return; }
    $('#doc-title').textContent = title || 'Document';
    var extLabel = isDriveUrl(url) ? 'Open in Drive' : isDropboxUrl(url) ? 'Open in Dropbox' : 'Open in Browser';
    drive.onclick = null;   // v28.5: "Save or share" from an earlier file no longer sticks to this button
    drive.textContent = extLabel; drive.href = url || preview || '#';
    fl.textContent = extLabel; fl.href = url || preview || '#';
    PdfView.close();
    if (pdf) {
      fb.hidden = true; frame.hidden = true; frame.removeAttribute('src'); PdfView.open($('#doc-pdf'), pdf, url);
    } else if (preview) {
      fb.hidden = true; frame.hidden = false; frame.src = preview;
    } else {
      frame.hidden = true; frame.removeAttribute('src'); fb.hidden = false;
    }
    wrap.hidden = false; document.body.classList.add('doc-open');
  }
  function closeDoc() {
    var wrap = $('#doc-wrap'), frame = $('#doc-frame');
    PdfView.close();
    if (frame) { frame.removeAttribute('src'); frame.hidden = false; }
    if ($('#doc-fallback')) $('#doc-fallback').hidden = true;
    if (wrap) wrap.hidden = true;
    document.body.classList.remove('doc-open');
  }


  function greet() { var h = Math.floor(nowMin() / 60); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }

  var MSG = {
    OFFLINE: 'No connection. Showing the last saved copy.', TIMEOUT: 'The office server took too long. Try again.',
    NO_URL: 'This app doesn’t have the office link yet. Open the setup link from the office, or paste the office link under “Other ways to set up”.',
    NO_ADDON: 'The office server is not ready for phones yet. Ask the office to add the Phone add-on.',
    BAD_CODE: 'That code didn’t work. Check the numbers, or ask the office for a new code (each code works once).', SLOW_DOWN: 'Too many tries. Wait 15 minutes and try again.',
    BAD_PIN: 'Wrong PIN.', REVOKED: 'This phone was signed out. Ask the office for a new pairing code.', LOCKED: 'Please unlock again.',
    TOO_MANY: 'Too many phones are paired. Ask the office to remove an old one.', BUSY: 'The office server is busy. Try again in a moment.',
    FORBIDDEN: 'Only office admins can do that.', NO_PERSON: 'Pick a staff member.', DD_NOT_CONNECTED: 'District Day isn’t connected yet. An admin can connect it in Settings.',
    DD_UNREACHABLE: 'Couldn’t reach District Day. Try again.', BAD_URL: 'Paste the District Day Web App link (it ends in /exec).',
    NOT_DISTRICT_DAY: 'That link is not the District Day script.', DD_KEY_TAKEN: 'District Day already has a phone link from an older setup. See the setup guide.',
    BAD_DATES: 'Pick a first and last day.', BAD_TIME: 'The end time must be after the start time and within your workday.', NO_WORKDAYS: 'None of those days are on your schedule (weekends and office holidays are skipped).',
    BACK_PENDING: 'You already sent I’m back for this request.', CHANGE_PENDING: 'You already sent a change for this request. Cancel it first to send another.', OVER_CAP: 'That is more than the hours left on this request.', NO_NOTE: 'Add a short note.', BAD_CHANGE: 'That change doesn’t work.', BAD_BACK: 'That time doesn’t work.',   // v19
    NOT_ASSIGNED: 'This type of time off isn’t set up for you.', BAD_HOURS: 'Enter the hours you worked, like 2.5 (more than 0, up to 24, up to 3 decimals).', NO_WHAT: 'Say what you did.', NO_COMP: 'Comp time isn’t set up for you.',   // v18
    OVERLAP: 'This overlaps a request you already have.', NO_BALANCE: 'Not enough left for this request.', TOO_LONG: 'Requests can be up to one year long.',
    NO_TIMEOFF: 'Time Off isn’t set up in Office Hub yet.', CANT_CANCEL: 'This request can’t be cancelled anymore.', NOT_FOUND: 'Not found. Try again in a moment.',
    NOT_PENDING: 'That request was already decided. Pull to refresh to see it.', SELF_APPROVE: 'Another admin needs to approve your own request.',
    NEED_TITLE: 'Please enter a title.', NEED_MESSAGE: 'Please enter a message.', TOO_LONG: 'That’s too long for the Office Hub form.', NEED_BOTH: 'Enter both a date and a time, or leave both blank to post now.',
    BAD_WHEN: 'That date or time is not valid.', PAST_WHEN: 'That time has already passed. Leave the date and time blank to post now, or pick a later time.',
    NO_STORAGE: 'Office Hub storage isn’t connected on the server yet.', PUSH_NOT_SET_UP: 'Notifications aren’t set up for the office yet.', PUSH_FAILED: 'Couldn’t reach the notification service. Try again in a moment.', LOCKED_BY_ADMIN: 'Your office admin set these for everyone.', PUSH_NONE: 'This phone isn’t registered for notifications yet. Turn them on first.', TOO_BIG: 'Office Hub storage is full. Clean up old announcements on the computer first.'
  };
  function msg(e) { var c = (e && e.code) || 'ERROR'; if ((c === 'BAD_LINK' || c === 'BAD_BACK' || c === 'BAD_CHANGE' || c === 'MU_WEEK') && e.message && e.message !== c) return e.message; return MSG[c] || ('Something went wrong (' + c + '). Try again.'); }

  /* ---------- keypad + PIN entry ---------- */
  function buildPad(host, onDigit, onDel) {
    var keys = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['', ''], ['0', ''], ['del', '']];
    host.innerHTML = keys.map(function (k) {
      if (k[0] === '') return '<span class="key blank"></span>';
      if (k[0] === 'del') return '<button type="button" class="key fn" data-k="del" aria-label="Delete">Delete</button>';
      return '<button type="button" class="key" data-k="' + k[0] + '">' + k[0] + (k[1] ? '<small>' + k[1] + '</small>' : '') + '</button>';
    }).join('');
    host.addEventListener('click', function (e) { var b = e.target.closest('[data-k]'); if (!b) return; if (b.dataset.k === 'del') onDel(); else onDigit(b.dataset.k); });
  }
  function dots(el, n) { $$('i', el).forEach(function (d, i) { d.classList.toggle('on', i < n); }); }
  function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

  /* ---------- pairing ---------- */
  var pairPin = '', pairFirst = '', pairBusy = false;
  function initPair() {
    var h = {}; (location.hash || '').replace(/^#/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) h[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
    if (h.u && A.isUrl(h.u)) $('#pair-url').value = A.cleanUrl(h.u);
    else if (A.url()) $('#pair-url').value = A.url();
    if (h.c) $('#pair-code').value = h.c.toUpperCase();
    if (h.c || h.u) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
    if (!$('#pair-url').value) $('#pair-url-wrap').open = true;
  }
  function pairReset() { pairPin = ''; pairFirst = ''; dots($('#pair-dots'), 0); $('#pair-pin-prompt').textContent = 'Create a 4-digit PIN'; }
  function showPair(note) {
    show('scr-pair'); loader(false); $('#pair-step-code').hidden = false; $('#pair-step-pin').hidden = true; pairReset();
    $('#pair-home-hint').hidden = standalone() || !/iPhone|iPad|iPod/.test(navigator.userAgent) || !!$('#pair-code').value;   // v8: set up inside the Home Screen app
    $('#pair-err').textContent = note || '';
  }
  function pairNext() {
    var code = $('#pair-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    var u = $('#pair-url').value.trim();
    if (!/^\d{6}$/.test(code) && code.length !== 8) { $('#pair-err').textContent = 'Enter the 6-digit pairing code from the office (for example 482-913).'; return; }   // v8 (8-character codes still work)
    if (!A.isUrl(u)) { $('#pair-url-wrap').open = true; $('#pair-err').textContent = MSG.NO_URL; return; }
    $('#pair-err').textContent = ''; $('#pair-step-code').hidden = true; $('#pair-step-pin').hidden = false; pairReset();
  }
  function pairDigit(d) {
    if (pairBusy || pairPin.length >= 4) return;
    pairPin += d; dots($('#pair-dots'), pairPin.length);
    if (pairPin.length < 4) return;
    if (!pairFirst) { pairFirst = pairPin; pairPin = ''; setTimeout(function () { dots($('#pair-dots'), 0); $('#pair-pin-prompt').textContent = 'Enter the same PIN again'; }, 160); return; }
    if (pairPin !== pairFirst) { shake($('#pair-dots')); $('#pair-err').textContent = 'The PINs didn’t match. Try again.'; setTimeout(pairReset, 300); return; }
    pairBusy = true; $('#pair-err').textContent = '';
    loader(true, 'Pairing this phone…');
    var code = $('#pair-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    A.pair($('#pair-url').value.trim(), code, pairPin, /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android phone' : 'Phone').then(function (j) {
      pairBusy = false; S.me = j.me; enterMain(true);
      setTimeout(function () { toast('This phone is paired. Use your PIN to open Office Hub.'); }, 600);
    }, function (e) {
      pairBusy = false; loader(false);
      $('#pair-step-code').hidden = false; $('#pair-step-pin').hidden = true; pairReset();
      $('#pair-err').textContent = msg(e);
    });
  }

  /* ---------- lock ---------- */
  var lockPin = '', lockBusy = false;
  function showLock(note, auto) {
    closeDoc(); stopDrive(); A.setSession(null); A.setPending(null); S.fidP = null; S.fidPay = null;
    var me = A.ls('me'); $('#lock-hello').textContent = me && me.name ? 'Hi, ' + firstName(me.name) : 'Office Hub';
    lockPin = ''; dots($('#lock-dots'), 0); $('#lock-err').textContent = note || ''; show('scr-lock'); loader(false);
    var fid = !!(A.ls('faceid') || {}).on; $('#lock-faceid').hidden = !fid;
    var lp = document.querySelector('#scr-lock .pin-prompt'); if (lp) lp.textContent = fid ? 'Tap anywhere for Face ID, or enter your PIN' : 'Enter your PIN';
    if (fid && auto) lockFaceId(true);                             // v8: no pause; Face ID starts at once
  }
  function lockDigit(d) {
    if (lockBusy || lockPin.length >= 4) return;
    lockPin += d; dots($('#lock-dots'), lockPin.length);
    if (lockPin.length < 4) return;
    lockBusy = true; var pin = lockPin;
    A.unlock(pin).then(function (j) { lockBusy = false; S.me = j.me; S.offline = false; enterMain(!S.loadedOnce); }, function (e) {
      if (e.code === 'OFFLINE' || e.code === 'TIMEOUT' || e.code === 'NO_ADDON') {
        return A.checkPinOffline(pin).then(function (ok) {
          lockBusy = false;
          if (ok) { S.offline = true; S.offPin = pin; S.offPinAt = Date.now(); S.me = A.ls('me'); enterMain(false); return; }   // v6: PIN kept in memory only (never saved) to reconnect by itself
          lockPin = ''; dots($('#lock-dots'), 0); shake($('#lock-dots')); $('#lock-err').textContent = e.code === 'NO_ADDON' ? MSG.NO_ADDON : 'No connection, and that PIN didn’t match this phone.';
        });
      }
      lockBusy = false; lockPin = ''; dots($('#lock-dots'), 0); shake($('#lock-dots'));
      if (e.code === 'REVOKED') { A.forget(); showPair(MSG.REVOKED); return; }
      $('#lock-err').textContent = e.code === 'BAD_PIN' ? 'Wrong PIN.' + (e.left ? ' ' + e.left + (e.left === 1 ? ' try' : ' tries') + ' left before this phone is signed out.' : '') : msg(e);
    });
  }

  /* ---------- main ---------- */
  function hasCache() { return !!(S.hub || S.to || S.feed); }
  function ddIsConnected() {
    if (S.ddConnected === true) return true;
    if (S.ddConnected === false) return false;
    if (S.ddErr === 'DD_NOT_CONNECTED') return false;
    return !!(S.feed && S.feed.ok !== false && (S.feed.days || S.feed.today));
  }
  function applySync(j) {
    if (!j) return;
    if (j.hub) { S.hub = j.hub; A.ls('cache.hub', j.hub); S.hubErr = null; }
    if (j.v5) { S.v5 = j.v5; A.ls('v5', j.v5); if (!j.v5.faceId && (A.ls('faceid') || {}).on) { A.ls('faceid', null); A.ls('fidnext', null); } }
    if (j.badge != null) appBadge(+j.badge || 0);
    if (j.to) { S.to = j.to; A.ls('cache.to', j.to); S.toErr = null; }
    if (j.feed) { S.feed = j.feed; A.ls('cache.feed', j.feed);
      if (j.feed.ok !== false && Array.isArray(j.feed.days) && S.days) {   // v12: drop saved copies of District Days that were deleted
        var liveD = {}; j.feed.days.forEach(function (d) { liveD[d.id] = 1; liveD[d.date] = 1; });
        var chD = false; Object.keys(S.days).forEach(function (k) { if (!liveD[k]) { delete S.days[k]; chD = true; } });
        if (chD) A.ls('cache.days', S.days);
      } }
    if (j.ddConnected === true) { S.ddConnected = true; if (S.ddErr === 'DD_NOT_CONNECTED') S.ddErr = null; }
    else if (j.ddConnected === false) { S.ddConnected = false; S.ddErr = 'DD_NOT_CONNECTED'; }
    if (j.ddError) S.ddErr = j.ddError;
    else if (j.feed) S.ddErr = null;
    if (j.day && (j.dayId || j.day.id)) {
      var id = j.dayId || j.day.id;
      S.days[id] = j.day;
      var keep = {}; Object.keys(S.days).slice(-6).forEach(function (k) { keep[k] = S.days[k]; });
      if (!keep[id]) keep[id] = j.day;
      S.days = keep; A.ls('cache.days', S.days);
    }
  }
  function finishRefresh(errs, full) {
    var bad = (errs || []).filter(Boolean);
    var lockErr = bad.filter(function (e) { return e.code === 'LOCKED' || e.code === 'REVOKED'; })[0];
    if (lockErr) { if (lockErr.code === 'REVOKED') { A.forget(); showPair(MSG.REVOKED); } else showLock('Please unlock again.'); return; }
    var net = bad.filter(function (e) { return e.code === 'OFFLINE' || e.code === 'TIMEOUT'; });
    var off = net.length && net.length === bad.length;
    if (off) {                                                   // v6: the banner shows only after a retry also failed; keep trying by itself
      S.netFails++;
      if (S.netFails >= 2 || S.offline) { S.offline = true; offlineBar(); }
      reconnectSoon();
    } else { S.offline = false; offlineBar(); }
    if (full && bad.length && !off) { var e0 = bad.filter(function (e) { return e.code !== 'DD_NOT_CONNECTED'; })[0]; if (e0) toast(msg(e0), true); }
    renderAll();
  }
  function refreshLegacy(full) {
    var jobs = [
      A.call({ a: 'hub' }).then(function (j) { S.hub = j; A.ls('cache.hub', j); S.hubErr = null; }, function (e) { S.hubErr = e.code; return e; }),
      A.call({ a: 'to.view' }).then(function (j) { S.to = j; A.ls('cache.to', j); S.toErr = null; }, function (e) { S.toErr = e.code; return e; }),
      A.call({ a: 'dd.feed' }).then(function (j) { S.feed = j; A.ls('cache.feed', j); S.ddErr = null; S.ddConnected = true; return loadDay(); }, function (e) {
        S.ddErr = e.code; if (e.code === 'DD_NOT_CONNECTED') S.ddConnected = false; return e;
      })
    ];
    return Promise.all(jobs).then(function (errs) { finishRefresh(errs, full); });
  }
  function enterMain(withLoader, fastPay) {
    S.me = S.me || A.ls('me');
    S.hub = A.ls('cache.hub'); S.feed = A.ls('cache.feed'); S.to = A.ls('cache.to'); S.days = A.ls('cache.days') || {};
    S.tab = 'hub';                                                 // v21: every open and every unlock starts on Overview; a push link (#go=) still wins in applyGo
    if (S.loadedOnce && typingOrBusy() && !S.go) { const t = A.ls('tab'); if (['cal', 'off', 'day', 'set'].indexOf(t) >= 0) S.tab = t; }   // v21: still in the middle of something: keep that tab
    show('scr-main'); setTab(S.tab, true);
    offlineBar();
    renderAll();
    clearInterval(S.refreshT);
    S.refreshT = setInterval(pollTick, 5000);                    // v6: always running, even when the app opened offline
    if (S.offline) { loader(false); reconnectSoon(1000); outboxCheck(); return; }
    var wait = !hasCache() && (withLoader || !S.loadedOnce);
    if (wait) loader(true, 'Loading Office Hub…');
    else loader(false);
    S.st = null;
    (fastPay ? fastUnlock(fastPay) : refresh(true)).then(function () { S.loadedOnce = true; loader(false); });   // v8: Face ID answer and the office data in one trip
    flushArrivals();
    applyGo(); setTimeout(pushSync, 4000); setTimeout(function () { pushRefresh('open'); }, 6000); outboxCheck();   // v23c
  }
  /* v21 */
  function typingOrBusy() {
    if (!$('#sheet-wrap').hidden || !$('#doc-wrap').hidden) return true;
    var a = document.activeElement; return !!(a && a !== document.body && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable));
  }
  function pushLinkRecent() { return !!(S.go || Date.now() - (S.goAt || 0) < 4000); }
  function overviewOnReturn() {
    if (pushLinkRecent()) return;
    if (typingOrBusy()) return;           // protect unsaved input: not now; the next return to the front goes to Overview once he is done
    if (S.tab !== 'hub') setTab('hub');
  }
  window.addEventListener('pageshow', function (e) { if (e && e.persisted && !document.hidden && !$('#scr-main').hidden) overviewOnReturn(); });   // v21: restored from the phone's back/forward cache
  /* v4: background refresh never runs while someone is in the middle of something (a sheet or document is open, or a field is being typed in). */
  function editing() {
    if (!$('#sheet-wrap').hidden || !$('#doc-wrap').hidden) return true;
    var a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
  }
  function needDd() { return S.tab === 'day' || !S.feed || Date.now() - (S.feedAt || 0) > 600000; }
  function refresh(full) {
    if (S.busy) return S.busy;
    if (!A.getSession()) return silentUnlock().then(function (ok) { if (ok) return refresh(full); });
    S.lastTry = Date.now();
    var req = { a: 'sync', dd: needDd() ? 1 : 0 }, t0 = (window.performance && performance.now) ? performance.now() : Date.now();   // v28: refresh time
    if (S.st && S.stDd === req.dd && !OUT.n) req.since = S.st;   // v6: "anything new since?" (tiny answer when nothing changed)
    S.busy = A.call(req).then(function (j) {
      S.busy = null;
      S.refreshMs = ((window.performance && performance.now) ? performance.now() : Date.now()) - t0;   // v28
      syncDone(j, req.dd);
    }, function (e) {
      S.busy = null;
      if (e && (e.code === 'BAD_REQUEST' || e.code === 'ERROR')) return refreshLegacy(full);
      finishRefresh([e], full);
    });
    return S.busy;
  }
  function syncDone(j, dd) {                                     // v8: shared by refresh and the quick Face ID unlock
      S.offline = false; S.lastRefresh = Date.now(); reconnectDone(); offlineBar();
      S.fast = !!j.st;
      if (j.same) return;
      if (OUT.n) { S.st = null; return; }                      // a change of mine is still saving: keep what's on screen
      S.st = j.st || null; S.stDd = dd;
      if (j.feed) S.feedAt = Date.now();
      var prevAnn = S.hub && S.hub.announcements ? S.hub.announcements.map(function (a) { return a.id; }) : null;
      applySync(j);
      if (prevAnn && S.hub && S.hub.announcements) {                       // v4: a new announcement shows up without reopening the app
        var fresh = S.hub.announcements.filter(function (a) { return prevAnn.indexOf(a.id) < 0; })[0];
        if (fresh) toast('New announcement: ' + fresh.title);
      }
      renderAll();
      setTimeout(maybeWelcome, 700);
      setTimeout(popCheck, 1200);                                  // v14: announcement popup
  }
  /* ---------- v6: stay connected by itself ---------- */
  var RC = { t: null, wt: null, i: 0, steps: [1000, 2000, 4000, 8000, 15000] };
  function offlineBar() {
    var bar = $('#offline-bar'); if (!bar) return;
    bar.hidden = !S.offline;
    bar.textContent = S.offline && S.needTap ? 'Offline · tap to reconnect' : 'Offline · showing the last saved copy';
  }
  function reconnectSoon(delay) {                                // 1, 2, 4, 8, 15 seconds, then every 30 seconds while the app is on screen
    clearTimeout(RC.t); RC.t = null;
    if (document.hidden || $('#scr-main').hidden || S.needTap) return;
    var d = delay != null ? delay : (RC.i < RC.steps.length ? RC.steps[RC.i] : 30000);
    RC.t = setTimeout(function () { RC.t = null; RC.i++; refresh(false); }, d);
  }
  function reconnectDone() { clearTimeout(RC.t); RC.t = null; RC.i = 0; S.netFails = 0; S.needTap = false; }
  function wake() {                                              // back on screen: check right away (after the radio wakes up)
    if (document.hidden || $('#scr-main').hidden) return;
    clearTimeout(RC.wt);
    RC.wt = setTimeout(function () { RC.i = 0; if (S.offline || !editing()) refresh(false); flushArrivals(); }, 600);
  }
  function pollTick() {
    if (document.hidden || $('#scr-main').hidden || S.busy || RC.t || S.needTap) return;
    if (!S.offline && editing()) return;
    var gap = S.offline ? 30000 : (S.fast ? (C.POLL_MS || 15000) : (C.REFRESH_MS || 45000));
    if (Date.now() - (S.lastTry || 0) >= gap) refresh(false);
  }
  // Opened without a connection (saved copy): finish signing in by itself once the connection is back.
  function silentUnlock() {
    if (A.getSession()) return Promise.resolve(true);
    if (S.fidP) return S.fidP.then(function () { return !!A.getSession(); }, function () { return false; });   // v8: Face ID answer still being checked
    if (S.fidPay) {                                              // v8: Face ID passed while offline: send the same answer once the connection is back
      var pay = S.fidPay;
      return A.call(pay, { noAuth: true, noRetry: true }).then(function (j) { S.fidPay = null; fidSigned(j); return true; }, function (e) {
        if (e && (e.code === 'OFFLINE' || e.code === 'TIMEOUT' || e.code === 'NO_ADDON')) { S.netFails++; S.offline = true; offlineBar(); reconnectSoon(); return false; }
        S.fidPay = null;
        if (e && e.code === 'REVOKED') { A.forget(); showPair(MSG.REVOKED); return false; }
        showLock('', true); return false;
      });
    }
    if (S.offPin && Date.now() - S.offPinAt < 12 * 3600000) {
      return A.unlock(S.offPin).then(function (j) { S.offPin = null; S.me = j.me; return true; }, function (e) {
        if (e && (e.code === 'OFFLINE' || e.code === 'TIMEOUT' || e.code === 'NO_ADDON')) { S.netFails++; S.offline = true; offlineBar(); reconnectSoon(); return false; }
        S.offPin = null;
        if (e && e.code === 'REVOKED') { A.forget(); showPair(MSG.REVOKED); return false; }
        showLock('Please unlock again.'); return false;
      });
    }
    S.offPin = null;
    if (S.offline && (A.ls('faceid') || {}).on) { S.needTap = true; offlineBar(); }   // Face ID needs a tap to run again
    else if (S.offline) showLock('');
    return Promise.resolve(false);
  }
  function tapReconnect() {
    if (!S.needTap) return;
    faceIdUnlock().then(function (j) {
      if (j.offline) return;
      S.needTap = false; S.me = j.me; S.offline = false; offlineBar(); refresh(false);
    }, function (e) { if (e && e.code === 'REVOKED') { A.forget(); showPair(MSG.REVOKED); } });
  }

  /* ---------- v6: changes show right away and save in the background ---------- */
  var OUT = { n: 0, failed: [] };
  function outboxSet(fn) { var q = A.ls('outbox') || []; q = fn(q) || q; A.ls('outbox', q.length ? q : null); }
  function saveLater(req, label, done) {
    var item = { k: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), req: JSON.parse(JSON.stringify(req)), label: label, at: Date.now() };
    delete item.req.s;
    OUT.n++; outboxSet(function (q) { q.push(item); return q; });
    return A.call(JSON.parse(JSON.stringify(item.req))).then(function (j) {
      OUT.n--; outboxSet(function (q) { return q.filter(function (x) { return x.k !== item.k; }); });
      if (done) done(j);
      S.st = null; refresh(false);
    }, function (e) {
      OUT.n--;
      var fine = e && ((e.code === 'NOT_PENDING' && item.retried) || (e.code === 'NOT_FOUND' && item.req.a === 'ann.delete'));
      if (fine || (e && (e.code === 'LOCKED' || e.code === 'REVOKED'))) outboxSet(function (q) { return q.filter(function (x) { return x.k !== item.k; }); });
      if (fine) { S.st = null; refresh(false); return; }
      if (e && (e.code === 'LOCKED' || e.code === 'REVOKED')) { finishRefresh([e]); return; }
      OUT.failed.push(item); failNote(e);
      S.st = null; refresh(false);                              // the screen goes back to what is really saved; the note stays until retried
    });
  }
  function failNote(e) {
    var n = OUT.failed.length; if (!n) return;
    var t = $('#toast'), why = e && e.code && e.code !== 'OFFLINE' && e.code !== 'TIMEOUT' ? ' (' + msg(e) + ')' : '';
    t.textContent = 'Didn’t save' + (n > 1 ? ' ' + n + ' changes' : ': ' + OUT.failed[n - 1].label) + why + '. Tap to retry.';
    t.className = 'toast warn'; t.hidden = false; t.style.cursor = 'pointer'; t.setAttribute('role', 'button');
    clearTimeout(toastT); t.dataset.retry = '1';
  }
  function retryFailed() {
    var t = $('#toast'); t.hidden = true; delete t.dataset.retry; t.style.cursor = ''; t.removeAttribute('role');
    var list = OUT.failed.splice(0, OUT.failed.length);
    outboxSet(function (q) { var ks = list.map(function (x) { return x.k; }); return q.filter(function (x) { return ks.indexOf(x.k) < 0; }); });
    list.forEach(function (it) { var r = JSON.parse(JSON.stringify(it.req)); saveLater(r, it.label, null); });
    if (list.length) toast('Saving…');
  }
  function outboxCheck() {                                       // the app was closed while something was still saving
    if (OUT.n) return;
    var q = A.ls('outbox') || []; if (!q.length) return;
    var known = OUT.failed.map(function (x) { return x.k; });
    q.forEach(function (it) { if (known.indexOf(it.k) < 0) { it.retried = true; OUT.failed.push(it); } });
    failNote(null);
  }
  function feedDays() { return ((S.feed && S.feed.days) || []).filter(function (d) { return d && !d.completed; }); }   // v17: completed days leave the list
  function upcoming() { var t = today(); return feedDays().filter(function (d) { return d.date >= t; }); }
  function pastDays() { var t = today(); return feedDays().filter(function (d) { return d.date < t; }).reverse(); }
  function pickDefault() {
    var up = upcoming(), all = feedDays();
    if (S.sel && all.some(function (d) { return d.id === S.sel; })) return S.sel;
    S.sel = up.length ? up[0].id : null; return S.sel;
  }
  function loadDay() {
    var id = pickDefault(); if (!id) return Promise.resolve();
    return A.call({ a: 'dd.day', id: id }).then(function (j) {
      S.days[id] = j.day; var keep = {}; Object.keys(S.days).slice(-6).forEach(function (k) { keep[k] = S.days[k]; }); S.days = keep; A.ls('cache.days', S.days);
    }, function () {});
  }
  function setTab(t, quiet) {
    S.tab = t; A.ls('tab', t);
    $$('.tab').forEach(function (b) { b.classList.toggle('is-active', b.dataset.tab === t); });
    $$('.tab-page').forEach(function (p) { p.hidden = p.dataset.page !== t; });
    if (!quiet) window.scrollTo(0, 0);
    if (t === 'set') openSettings();   // v12
    if (t === 'cal') renderCal();      // v12
    if (t === 'day') {
      renderDay();
      if (!quiet && S.stDd === 0 && A.getSession() && !S.offline) setTimeout(function () { refresh(false); }, 30);   // v6: District Day is fetched only when needed
      var id = pickDefault();
      if (id && !S.days[id] && A.getSession() && !S.offline) {
        A.call({ a: 'dd.day', id: id }).then(function (j) {
          S.days[id] = j.day; A.ls('cache.days', S.days); if (S.sel === id || pickDefault() === id) renderDay();
        }, function () {});
      }
    }
  }
  function renderAll() { renderHub(); renderDay(); renderOff(); if (S.tab === 'cal') renderCal(); if (S.tab === 'set') { try { openSettings(); } catch (eS) {} } }   // v12
  function gearBtn() { return ''; }   // v15: the top-right settings gear is removed from every page header (Settings is in the bottom toolbar)

  /* ---------- Office Hub tab ---------- */
  function todayBadge(kind) {
    return kind === 'in' ? 'ok' : kind === 'wfh' ? 'ok' : kind === 'part' ? 'pend' : kind === 'out' ? '' : 'off';
  }
  function todayRows(list) {
    return list.map(function (w) {
      return '<li class="today-row">' + avatarHtml(w) + '<div class="row-main"><div class="row-title">' + esc(w.name) + (w.me ? ' <span class="muted" style="font-weight:500">(you)</span>' : '') + '</div>' +
        (w.sub ? '<div class="row-sub">' + esc(w.sub) + '</div>' : '') + '</div><div class="row-side"><span class="badge ' + todayBadge(w.kind) + '">' + esc(w.label || '') + '</span></div></li>';
    }).join('');
  }
  function renderHub() {
    var el = $('#page-hub'), h = S.hub || {}, me = S.me || h.me || {};
    if (h.me) { if (h.me.avatar && !me.avatar) me.avatar = h.me.avatar; if (h.me.initials) me.initials = h.me.initials; S.me = me; }
    var html = '<div class="page-head"><div class="greet-row">' + avatarHtml(me, 'avatar-lg') + '<div><h1>Overview</h1><p class="page-sub">' + esc(greet() + (me.name ? ', ' + firstName(me.name) : '')) + ' · ' + esc(fShort(today())) + '</p></div></div>' + gearBtn() + '</div>';
    if (!standalone()) html += '<div class="hint"><span>📲</span><span>Add Office Hub to your Home Screen: tap <b>Share</b>, then <b>Add to Home Screen</b>. It opens full screen like an app.</span></div>';
    var who = h.whoToday || [];
    html += '<div class="card"><div class="card-head"><h2>Today</h2><span class="muted" style="font-size:12.5px">' + esc(fShort(today())) + '</span></div>' +
      (h.ddToday ? '<p class="dd-today">District Day' + (h.ddToday.name && h.ddToday.name !== 'District Day' ? ' · ' + esc(h.ddToday.name) : '') + (h.ddToday.note ? ' · ' + esc(h.ddToday.note) : '') + '</p>' : '') +
      (who.length ? '<ul class="rows">' + todayRows(who) + '</ul>' : '<p class="empty">' + (S.offline && !h.whoToday ? 'No saved copy on this phone yet.' : 'No staff list yet.') + '</p>') + '</div>';
    html += weekHtml(h);
    var ann = h.announcements || [];
    html += '<div class="card"><div class="card-head"><h2>Announcements</h2>' + (h.canPost ? '<button type="button" class="btn small" data-act="ann-new"' + (S.offline ? ' disabled' : '') + '>New announcement</button>' : '') + '</div>' + (ann.length ? '<ul class="rows">' + ann.slice(0, 6).map(function (a, i) { return annRowHtml(a, i); }).join('') + '</ul>' : '<p class="empty">No announcements right now.</p>') + '</div>';
    var docs = h.documents || [];
    var cats = ['All'].concat(docs.map(function (d) { return d.category; }).filter(function (c, i, a) { return c && a.indexOf(c) === i; }));
    if (cats.indexOf(S.docCat) < 0) S.docCat = 'All';
    var shown = docs.filter(function (d) { return S.docCat === 'All' || d.category === S.docCat; });
    var toSign = docs.filter(function (d) { return d.needsSign; }).length;
    html += '<div class="card"><div class="card-head"><h2>Documents</h2>' + (toSign ? '<span class="badge pend">' + toSign + ' to sign</span>' : '') + '</div>' +
      (docs.length ? '<div class="chips">' + cats.map(function (c) { return '<button type="button" class="chip' + (c === S.docCat ? ' is-active' : '') + '" data-act="cat" data-cat="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div><ul class="rows">' + shown.slice(0, 20).map(function (d) {
        return '<li><div class="row-main"><div class="row-title">' + esc(d.title) + '</div><div class="row-sub">' + esc(d.needsSign ? (h.week ? (d.version > 1 ? 'Updated: please read and sign again' : 'Please read and sign') : 'Please sign in Office Hub on a computer') : (d.desc || d.category)) + '</div></div><div class="row-side">' + (d.url ? '<button type="button" class="doc-open" data-act="open-doc" data-title="' + esc(d.title) + '" data-url="' + esc(d.url) + '" data-preview="' + esc(d.preview || '') + '">Open ›</button>' : '') + (d.needsSign ? (h.week ? '<button type="button" class="btn small primary" data-act="sign-doc" data-id="' + esc(d.id) + '"' + (S.offline ? ' disabled' : '') + '>Sign</button>' : '<span class="badge pend">Sign</span>') : '<span class="badge off">' + esc(d.category) + '</span>') + '</div></li>';
      }).join('') + '</ul>' : '<p class="empty">No documents yet.</p>') + '</div>';
    var mine = h.mySigned || [];
    if (mine.length) html += '<div class="card signed-list"><div class="card-head"><h2>My signed copies</h2><span class="muted" style="font-size:12.5px">read-only</span></div><ul class="rows">' + mine.slice(0, 10).map(function (x) {
      return '<li><div class="row-main"><div class="row-title">' + esc(x.title) + '</div><div class="row-sub">Signed ' + esc(stamp(x.at)) + (x.v > 1 ? ' · version ' + x.v : '') + (x.current ? '' : ' · older version') + '</div></div><div class="row-side"><button type="button" class="doc-open" data-act="view-signed" data-id="' + esc(x.docId) + '" data-v="' + esc(x.v) + '" data-title="' + esc(x.title) + '"' + (S.offline ? ' disabled' : '') + '>View ›</button></div></li>';
    }).join('') + '</ul></div>';
    var hol = h.holidays || [];
    if (hol.length) html += '<div class="card"><div class="card-head"><h2>Office holidays</h2></div><ul class="rows">' + hol.map(function (x) {
      return '<li><div class="row-main"><div class="row-title">' + esc(x.name) + '</div><div class="row-sub">' + esc(fRange(x.date, x.end || x.date)) + '</div></div><div class="row-side"><span class="badge ' + (x.closed ? '' : 'off') + '">' + (x.ptoa ? 'PTOA' : x.closed ? 'Office closed' : 'Workday') + '</span></div></li>';
    }).join('') + '</ul></div>';
    if (!S.hub && !S.offline) html += '<p class="empty" style="text-align:center">' + esc(S.hubErr ? msg({ code: S.hubErr }) : 'Loading…') + '</p>';
    el.innerHTML = html;
    clearTimeout(S.readT); S.readT = setTimeout(markRead, 1500);
  }

  /* ---------- District Day tab ---------- */
  /* v19: only the real park-and-ride key (or its old full name) is the park and ride. v18 matched any text containing "park", so a saved place id such as pmpark3, or a typed address, with "park" in it showed as the Madison park and ride. */
  function isParkRide(v) { return v === 'pr'; }   // exact match only (planner saved-place ids are like pm + random letters, and some contain "park")
  function locOf(v) { v = String(v || '').trim().toLowerCase(); return isParkRide(v) ? LOCS.pr : LOCS.home; }
  /* v16 SavedPlaces: planner v7 lets a day start or end at a saved place or a custom address. The phone is sent the
     start/end key (a place id or 'custom') but not the name. Home and park-and-ride keys behave exactly as before.
     Name: the label stored in the planner's finalized copy (d.finalized.summary), if the phone ever receives it,
     else the label of the last drive into the end, else (custom address with no name) the address itself.
     Address: the Days-sheet start/end address the phone already gets. Map pin: coordinates if sent, else the start
     borrows the first located stop and the end the last located stop (the planner does the same for blank stops). */
  function isBuiltIn(v) { v = String(v || '').trim().toLowerCase(); return !v || v === 'home' || isParkRide(v); }   // v19: strict
  function finSummary(d) { return (d && d.finalized && d.finalized.summary) || (d && d.summary) || {}; }
  function locOfDay(d, which) {
    var key = d ? d[which] : '';
    var fs = finSummary(d), items = (d && d.items) || [];
    if (isBuiltIn(key) && fs[which + 'Custom'] !== true) return locOf(key);   // v19: the planner's own typed-address flag wins over a built-in key
    var addr = String((d && d[which + 'Addr']) || fs[which + 'Addr'] || '').trim();
    if (!addr && key && String(key).toLowerCase() !== 'custom' && /[\s,]/.test(String(key).trim())) addr = String(key).trim();   // v19: a key that is itself the typed address
    var label = String(fs[which + 'Label'] || (typeof fs[which] === 'string' ? fs[which] : '') || '').trim();
    if (!label && which === 'end') {
      for (var i = items.length - 1; i >= 0; i--) if (items[i] && items[i].k === 'drive' && items[i].to) { label = String(items[i].to).trim(); break; }
    }
    if (label === 'Custom address') label = '';
    if (!label) label = addr || 'Custom address';
    var lat = fs[which + 'Lat'], lon = fs[which + 'Lon'], pinApprox = false;
    if (typeof lat !== 'number' || typeof lon !== 'number') {
      var stops = items.filter(function (it) { return it && (it.k === 'meeting' || it.k === 'charge' || it.k === 'break') && typeof it.lat === 'number' && typeof it.lon === 'number'; });
      var near = which === 'start' ? stops[0] : stops[stops.length - 1];
      if (near) { lat = near.lat; lon = near.lon; } else { lat = LOCS.home.lat; lon = LOCS.home.lon; }
      pinApprox = true;
    }
    return { label: label, addr: addr, lat: lat, lon: lon, custom: true, pinApprox: pinApprox };
  }
  function driveTo(it, M) {   // v16: the drive into an unnamed custom End says "Custom address"; show the end address instead
    var to = it.to || 'next stop', items = M.items, last = null;
    for (var i = items.length - 1; i >= 0; i--) if (items[i] && items[i].k === 'drive') { last = items[i]; break; }
    if (it === last && M.end.custom && String(to).trim() === 'Custom address' && M.end.addr) return M.end.addr;
    return to;
  }
  function addrLine(L) { return (L.custom && L.addr && L.addr === L.label) ? '' : '<div class="ts">' + esc(L.addr) + '</div>'; }   // v16: no repeated address when the place has no name
  function routePt(L) { return (L.custom && L.addr) ? encodeURIComponent(L.addr) : (L.lat + ',' + L.lon); }
  /* v19: the phone shows only what was entered in the planner. A charge item with an id is a charging stop the planner user entered, so it stays as entered.
     A charge item with no id is a charger the planner suggested on its own: it is not shown (no row, no pin, no route point), and the drives on both sides of it
     are shown as one leg (minutes and miles added up) so every stop's time stays exactly as planned. Display only: the stored day is not changed. */
  function shownItems(list) {
    var out = [], joinNext = false;
    list.forEach(function (it) {
      if (it && it.k === 'charge' && !it.id) { joinNext = true; return; }
      var last = out[out.length - 1];
      if (it && it.k === 'drive' && joinNext && last && last.k === 'drive') {
        last.driveMins = (last.driveMins != null ? last.driveMins : (last.end || 0) - (last.at || 0)) + ((it.end || 0) - (it.at || 0));
        last.miles = (last.miles || 0) + (it.miles || 0); last.end = it.end; last.to = it.to; joinNext = false; return;
      }
      joinNext = false; out.push(it);
    });
    return out;
  }
  function dayModel(d) {
    var items = (d.items || []).map(function (x) { return Object.assign({}, x); }), meetings = [], leaveFor = null, n = 0;
    items.forEach(function (it) {
      if (it.k === 'drive' && leaveFor == null) leaveFor = it.at;
      if (it.k === 'meeting') { n++; it.key = 'm' + n; it.n = n; it.leaveBy = leaveFor; leaveFor = null; meetings.push(it); }
      if (it.k === 'break') { it.leaveBy = leaveFor; leaveFor = null; }
    });
    var arr = Object.assign({}, (d.arrivals || {}), (A.ls('arrivals') || {})[d.id] || {});
    meetings.forEach(function (m) { m.arrived = arr['arr-' + m.key] || null; });
    items = shownItems(items);   // v19
    return { items: items, meetings: meetings, start: locOfDay(d, 'start'), end: locOfDay(d, 'end') };
  }
  function nextMeeting(M, t) { return M.meetings.filter(function (m) { return !m.arrived && (m.departAt == null || t < m.departAt); })[0] || null; }
  function appleMaps(lat, lon, label, addr) {
    if (lat != null && lon != null) return 'https://maps.apple.com/?daddr=' + lat + ',' + lon + '&dirflg=d' + (label ? '&q=' + encodeURIComponent(label) : '');
    return 'https://maps.apple.com/?daddr=' + encodeURIComponent(addr || '') + '&dirflg=d';
  }
  function placeName(L) { return L.label === 'Home' ? 'home' : L.label; }
  function heroHtml(d, M) {
    var t = today(), m = nowMin(), first = M.meetings[0];
    if (d.date > t) {
      var dd = pd(d.date);
      return '<div class="hero"><p class="eyebrow">' + esc(DWL[dd.getDay()] + ', ' + MS[dd.getMonth()] + ' ' + dd.getDate()) + '</p><h2>Leave ' + esc(placeName(M.start)) + ' at ' + esc(fT(d.leaveAt)) + '</h2>' +
        '<p class="sub">' + M.meetings.length + ' meeting' + (M.meetings.length === 1 ? '' : 's') + (first ? ' · first: ' + esc(first.title) + ' at ' + esc(fT(first.by)) : '') + ' · back about ' + esc(fT(d.arriveEnd)) + '</p>' +
        '<div class="actions">' + (first ? '<a class="btn on-navy" href="' + esc(appleRoute(M)) + '" target="_blank" rel="noopener">Preview route</a>' : '<span></span>') + '<button type="button" class="btn on-navy alt" data-act="jump-tl">Full schedule</button></div></div>';
    }
    if (d.date < t) {
      var done = M.meetings.filter(function (x) { return x.arrived; }).length;
      return '<div class="hero"><p class="eyebrow">Past day</p><h2>' + esc(fShort(d.date)) + (d.title ? ' · ' + esc(d.title) : '') + '</h2><p class="sub">' + done + ' of ' + M.meetings.length + ' check-ins recorded.</p></div>';
    }
    var nx = nextMeeting(M, m);
    if (!nx) {
      var endT = fT(d.arriveEnd);
      return '<div class="hero"><p class="eyebrow">' + (m < (d.arriveEnd || 0) ? 'Last stop done' : 'Day complete') + '</p><h2>Drive ' + esc(M.end.label === 'Home' ? 'home' : 'to ' + M.end.label) + '</h2>' +
        '<p class="big">' + esc(endT.replace(/ (AM|PM)$/, '')) + '<small>' + esc((endT.match(/AM|PM/) || [''])[0]) + '</small></p><p class="sub">expected arrival · ' + esc(M.end.addr) + '</p>' +
        '<div class="actions" style="grid-template-columns:1fr"><a class="btn on-navy" href="' + esc(M.end.custom && M.end.pinApprox ? appleMaps(null, null, M.end.label, M.end.addr) : appleMaps(M.end.lat, M.end.lon, M.end.label)) + '" target="_blank" rel="noopener">Navigate</a></div></div>';
    }
    var before = nx.leaveBy != null && m < nx.leaveBy;
    var target = before ? nx.leaveBy : nx.by, left = target - m;
    var late = !before && m > nx.by;
    var eyebrow = before ? 'Leave ' + (nx.n === 1 ? placeName(M.start) + ' ' : '') + 'by ' + fT(nx.leaveBy) : 'Arrive by ' + fT(nx.by);
    var big = late ? 'Now' : fDur(left);
    var bigHtml = esc(big).replace(/(\d+) (hr|min)/g, '$1<small>$2</small>');
    return '<div class="hero"><p class="eyebrow">' + esc(eyebrow) + '</p><h2>' + esc(nx.title || 'Meeting') + '</h2><p class="big">' + bigHtml + '</p>' +
      '<p class="sub">' + (before ? 'until you leave' : late ? 'you’re due now' : 'until you arrive') + (nx.addr ? ' · ' + esc(nx.addr) : '') + '</p>' +
      (late ? '<span class="late">Running ' + esc(fDur(m - nx.by)) + ' late</span>' : '') +
      '<div class="actions"><a class="btn on-navy" href="' + esc(appleMaps(nx.lat, nx.lon, nx.title, nx.addr)) + '" target="_blank" rel="noopener">Navigate</a><button type="button" class="btn on-navy alt" data-act="arrive" data-key="' + nx.key + '">I’ve arrived</button></div>' +
      (nx.wear ? '<div class="arrived"><b>Wear:</b> ' + esc(nx.wear) + '</div>' : '') + '</div>';
  }
  function timelineHtml(d, M) {
    var rows = [], isToday = d.date === today();
    rows.push('<li class="k-start"><div class="t">' + esc(fT(d.leaveAt)) + '</div><div class="dot"></div><div><div class="tt">Leave ' + esc(M.start.label) + '</div>' + addrLine(M.start) + '</div></li>');
    M.items.forEach(function (it) {
      if (it.k === 'drive') rows.push('<li class="k-drive"><div class="t"></div><div class="dot"></div><div><div class="tt">Drive to ' + esc(driveTo(it, M)) + ' · ' + esc(fDur(it.driveMins != null ? it.driveMins : (it.end || 0) - (it.at || 0))) + (it.miles ? ' · ' + it.miles + ' mi' : '') + '</div></div></li>');   // v19: merged leg
      else if (it.k === 'meeting') rows.push('<li class="k-meeting' + (it.arrived ? ' done' : '') + '"><div class="t">' + esc(fT(it.by)) + '</div><div class="dot"></div><div><div class="tt">' + esc(it.title || 'Meeting') + (it.arrived ? ' <span class="badge ok">Arrived ' + esc(stamp(it.arrived.at).replace(/^\w+ \d+, /, '')) + '</span>' : '') + '</div>' +
        '<div class="ts">' + esc(it.addr || '') + '</div>' + (it.wear ? '<div class="ts">Wear: ' + esc(it.wear) + '</div>' : '') + (it.desc ? '<div class="ts">' + esc(it.desc) + '</div>' : '') + (it.notes ? '<div class="ts"><b>Notes:</b> ' + esc(it.notes) + '</div>' : '') +
        (it.leaveBy != null ? '<div class="ts">Leave by ' + esc(fT(it.leaveBy)) + (it.departAt ? ' · done about ' + esc(fT(it.departAt)) : '') + '</div>' : '') +
        '<div class="acts"><a class="btn small" href="' + esc(appleMaps(it.lat, it.lon, it.title, it.addr)) + '" target="_blank" rel="noopener">Navigate</a>' + (!it.arrived && isToday ? '<button type="button" class="btn small" data-act="arrive" data-key="' + it.key + '">I’ve arrived</button>' : '') + npBtnHtml(d, it) + '</div></div></li>');
      else if (it.k === 'charge') rows.push('<li class="k-charge"><div class="t">' + esc(fT(it.at)) + '</div><div class="dot"></div><div><div class="tt">⚡ Charge · ' + esc(it.title || 'DC fast charger') + '</div><div class="ts">' + esc(it.addr || '') + (it.mins ? ' · about ' + esc(fDur(it.mins)) : '') + '</div></div></li>');
      else if (it.k === 'break') rows.push('<li class="k-break"><div class="t">' + esc(fT(it.at)) + '</div><div class="dot"></div><div><div class="tt">' + esc(it.title || (it.type === 'lunch' ? 'Lunch' : 'Break')) + ' <span class="badge off">' + (it.type === 'lunch' ? 'Lunch' : 'Break') + '</span></div><div class="ts">' + esc([it.addr, it.dur ? fDur(it.dur) : '', it.notes].filter(Boolean).join(' · ')) + '</div></div></li>');
    });
    rows.push('<li class="k-end"><div class="t">' + esc(fT(d.arriveEnd)) + '</div><div class="dot"></div><div><div class="tt">Arrive ' + esc(M.end.label) + '</div>' + addrLine(M.end) + '</div></li>');
    return '<div class="card" id="tl-card"><div class="card-head"><h2>Schedule</h2><span class="muted" style="font-size:12.5px;text-align:right">' + esc(d.totals || '') + '</span></div><ul class="tl">' + rows.join('') + '</ul></div>';
  }
  function chargersHtml(d, M) {
    var ch = M.items.filter(function (i) { return i.k === 'charge'; });
    if (!ch.length) return '';
    var det = d.chargeStops || [];
    return '<div class="card"><div class="card-head"><h2>Chargers</h2><span class="badge ok">' + ch.length + ' stop' + (ch.length === 1 ? '' : 's') + '</span></div><ul class="rows">' + ch.map(function (c, i) {
      var s = det[i] || {};
      var line = [s.network, s.kw ? 'up to ' + s.kw + ' kW' : '', s.connector, (s.arrivePct != null && s.departPct != null) ? Math.round(s.arrivePct) + '% → ' + Math.round(s.departPct) + '%' : ''].filter(Boolean).join(' · ');
      return '<li class="charger"><div class="row-main"><div class="row-title">' + esc(c.title || s.name || 'DC fast charger') + '</div><div class="row-sub">' + esc(c.addr || '') + '</div>' + (line ? '<div class="row-sub">' + esc(line) + '</div>' : '') + '<div class="row-sub">Arrive ' + esc(fT(c.at)) + (c.mins ? ' · charge about ' + esc(fDur(c.mins)) : '') + '</div></div><div class="row-side"><a class="btn small" href="' + esc(appleMaps(c.lat, c.lon, c.title, c.addr)) + '" target="_blank" rel="noopener">Navigate</a></div></li>';
    }).join('') + '</ul></div>';
  }
  function driveSub() { return S.drive ? (S.wake ? 'Screen stays on. ' : '') + 'Checks you in automatically when you reach the next meeting.' : 'Keeps the screen on and checks you in when you arrive. Works while the app is open.'; }
  function renderDay() {
    var el = $('#page-day'); if (!el) return;
    var t = today(), up = upcoming(), past = pastDays();
    var html = '<div class="page-head"><div><h1>District Day</h1><p class="page-sub">Finalized days · read-only</p></div>' + gearBtn() + '</div>';
    html += ddListHtml();
    if (!S.feed) {
      html += '<div class="card"><p class="empty">' + esc(S.ddErr ? msg({ code: S.ddErr }) : (S.offline ? 'No saved copy on this phone yet.' : 'Loading…')) + '</p></div>';
      dropMap(); el.innerHTML = html; return;
    }
    var sel = pickDefault();
    var pills = up.map(function (d) { return '<button type="button" class="day-pill' + (d.id === sel ? ' is-active' : '') + '" data-act="day" data-id="' + esc(d.id) + '"><b>' + esc(d.date === t ? 'Today' : fShort(d.date)) + '</b><span>Finalized</span></button>'; });
    if (S.past) pills = pills.concat(past.slice(0, 10).map(function (d) { return '<button type="button" class="day-pill past' + (d.id === sel ? ' is-active' : '') + '" data-act="day" data-id="' + esc(d.id) + '"><b>' + esc(fShort(d.date)) + '</b><span>Past</span></button>'; }));
    if (past.length) pills.push('<button type="button" class="chip' + (S.past ? ' is-active' : '') + '" data-act="past" style="align-self:center">Past days</button>');
    if (pills.length) html += '<div class="day-pills">' + pills.join('') + '</div>';
    var base = feedDays().filter(function (d) { return d.id === sel; })[0];
    if (!base) {
      html += completedHtml();
      html += '<div class="card" style="text-align:center;padding:26px 18px"><h2 style="font-size:18px">No finalized day yet</h2><p class="empty">When the office clicks <b>Finalize</b> in the District Day planner, the day shows up here with leave-by times, the route and chargers. Drafts are never sent to phones.</p></div>';
      dropMap(); el.innerHTML = html; return;
    }
    var d = Object.assign({}, base, S.days[sel] || {});
    var M = dayModel(d);
    html += heroHtml(d, M);
    var arrived = M.meetings.filter(function (x) { return x.arrived; }).length;
    html += '<div class="stats"><div class="stat"><b>' + arrived + '/' + M.meetings.length + '</b><span>Arrived</span></div><div class="stat"><b>' + esc(fT(d.leaveAt)) + '</b><span>Leave</span></div><div class="stat"><b>' + esc(fT(d.arriveEnd)) + '</b><span>' + (M.end.label === 'Home' ? 'Home by' : 'Back by') + '</span></div></div>';
    if (d.date === t) html += '<div class="card drive-bar"><div class="row-main"><div class="row-title">District Day mode</div><div class="row-sub" id="drive-sub">' + esc(driveSub()) + '</div></div><label class="switch"><input type="checkbox" id="drive-sw"' + (S.drive ? ' checked' : '') + ' aria-label="District Day mode"><span></span></label></div>';
    html += '<div class="card map-card"><div class="map" id="day-map" role="img" aria-label="Route map"></div><div class="map-foot"><span id="map-note">' + esc(M.meetings.length + ' meeting' + (M.meetings.length === 1 ? '' : 's') + (d.vehicle === 'tesla' ? ' · Tesla' : ' · Gas car')) + '</span><span>Map: OpenFreeMap</span></div></div>';
    // v19: no separate Chargers card; the planner's charger details were planned for suggested chargers. Charging stops entered in the planner show in the schedule and on the map as entered.
    html += timelineHtml(d, M);
    html += completeHtml(d);   // v17
    html += '<p class="readonly-note">Read-only. Changes are made in the District Day planner on Trello and show here after the office finalizes again.</p>';
    html += completedHtml();   // v17 (admins)
    dropMap(); el.innerHTML = html; loadStaff(d);
    var sw = $('#drive-sw'); if (sw) sw.addEventListener('change', function () { if (sw.checked) startDrive(); else stopDrive(true); });
    if (S.tab === 'day') drawMap(d, M);
  }

  /* ---------- map (Leaflet + OpenFreeMap vector style, Apple Maps look; never Google) ---------- */
  var mapLib = null, map = null, mapLayers = null, meMarker = null, mapHost = null;
  function dropMap() { if (map) { try { map.remove(); } catch (e) {} } map = null; mapHost = null; meMarker = null; }
  function loadCss(href) { if ($('link[href="' + href + '"]')) return; var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
  function loadJs(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
  function ensureMapLib() {
    if (mapLib) return mapLib;
    loadCss('vendor/leaflet.css?v=1'); loadCss('vendor/maplibre-gl.css?v=1');
    mapLib = loadJs('vendor/leaflet.js?v=1').then(function () { return loadJs('vendor/maplibre-gl.js?v=1'); }).then(function () { return loadJs('vendor/maplibre-gl-leaflet.js?v=1'); }).catch(function () { return null; });
    return mapLib;
  }
  function routeCoords(d, M) {
    var pts = [];
    if (!(M.start.custom && M.start.pinApprox)) pts.push([M.start.lat, M.start.lon]);
    M.items.forEach(function (it) { if ((it.k === 'meeting' || it.k === 'charge' || it.k === 'break') && it.lat != null && it.lon != null) pts.push([it.lat, it.lon]); });
    if (!(M.end.custom && M.end.pinApprox)) pts.push([M.end.lat, M.end.lon]);
    return pts;
  }
  function getRoute(d, pts) {
    var key = d.id + '|' + (d.finalizedAt || '') + '|' + pts.length, cache = A.ls('routes') || {};
    if (cache[key]) return Promise.resolve({ line: cache[key], real: true });
    var url = (C.ROUTER || 'https://router.project-osrm.org/route/v1/driving/') + pts.map(function (p) { return p[1] + ',' + p[0]; }).join(';') + '?overview=full&geometries=geojson';
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var tm = setTimeout(function () { if (ctrl) ctrl.abort(); }, 12000);
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined, credentials: 'omit' }).then(function (r) { return r.json(); }).then(function (j) {
      clearTimeout(tm);
      var c = j && j.routes && j.routes[0] && j.routes[0].geometry && j.routes[0].geometry.coordinates;
      if (!c || !c.length) throw new Error('no route');
      var step = Math.max(1, Math.floor(c.length / 1500)), line = [];
      for (var i = 0; i < c.length; i += step) line.push([Math.round(c[i][1] * 1e5) / 1e5, Math.round(c[i][0] * 1e5) / 1e5]);
      line.push([c[c.length - 1][1], c[c.length - 1][0]]);
      var keys = Object.keys(cache); if (keys.length > 5) delete cache[keys[0]];
      cache[key] = line; A.ls('routes', cache);
      return { line: line, real: true };
    }).catch(function () { clearTimeout(tm); return { line: pts, real: false }; });
  }
  function pin(lat, lon, lab, kind) {
    var L = window.L;
    return L.marker([lat, lon], { keyboard: false, icon: L.divIcon({ className: 'ohp-pin k-' + kind, html: '<span>' + lab + '</span>', iconSize: [26, 26], iconAnchor: [13, 13] }) });
  }
  function drawMap(d, M) {
    var host = $('#day-map'); if (!host) return;
    ensureMapLib().then(function () {
      var L = window.L; if (!L || !document.body.contains(host)) return;
      if (!map || mapHost !== host) {
        dropMap();
        map = L.map(host, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
        mapHost = host;
        var gl = false;
        try { var c = document.createElement('canvas'); gl = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) {}
        if (gl && typeof L.maplibreGL === 'function') {
          L.maplibreGL({ style: C.MAP_STYLE || 'https://tiles.openfreemap.org/styles/liberty', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://openfreemap.org/">OpenFreeMap</a>' }).addTo(map);
        } else { var n = $('#map-note'); if (n) n.textContent = 'Street map needs a newer phone; route and stops shown.'; }
        if (!navigator.onLine) { var n0 = $('#map-note'); if (n0) n0.textContent = 'Offline: street map may be blank; route and stops shown.'; }
        mapLayers = L.layerGroup().addTo(map);
      }
      mapLayers.clearLayers();
      var pts = routeCoords(d, M);
      var bounds = L.latLngBounds(pts);
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13 });
      var myMap = map;
      getRoute(d, pts).then(function (r) {
        if (map !== myMap || !document.body.contains(host)) return;
        L.polyline(r.line, { color: '#ffffff', weight: 8, opacity: .95, lineJoin: 'round', lineCap: 'round' }).addTo(mapLayers);
        L.polyline(r.line, { color: '#007AFF', weight: 4.5, opacity: 1, lineJoin: 'round', lineCap: 'round', dashArray: r.real ? null : '6 8' }).addTo(mapLayers);
        if (!(M.start.custom && M.start.pinApprox)) pin(M.start.lat, M.start.lon, 'S', 'start').addTo(mapLayers);
        M.items.forEach(function (it) {
          if (it.lat == null || it.lon == null) return;
          if (it.k === 'meeting') pin(it.lat, it.lon, String(it.n), it.arrived ? 'done' : 'meet').addTo(mapLayers);
          else if (it.k === 'charge') pin(it.lat, it.lon, '⚡', 'charge').addTo(mapLayers);
          else if (it.k === 'break') pin(it.lat, it.lon, it.type === 'lunch' ? 'L' : 'B', 'break').addTo(mapLayers);
        });
        if (!(M.end.custom && M.end.pinApprox) && (Math.abs(M.end.lat - M.start.lat) > 1e-4 || Math.abs(M.end.lon - M.start.lon) > 1e-4)) pin(M.end.lat, M.end.lon, 'E', 'end').addTo(mapLayers);
        if (!r.real) { var n2 = $('#map-note'); if (n2) n2.textContent = 'Route line is approximate (offline).'; }
        if (S.pos) showMe();
        setTimeout(function () { try { map.invalidateSize(); map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13 }); } catch (e) {} }, 60);
      });
    });
  }
  function showMe() {
    if (!map || !window.L || !S.pos) return;
    var ll = [S.pos.lat, S.pos.lon];
    if (!meMarker) meMarker = window.L.marker(ll, { keyboard: false, icon: window.L.divIcon({ className: 'ohp-me', iconSize: [16, 16], iconAnchor: [8, 8] }) }).addTo(map);
    else meMarker.setLatLng(ll);
  }

  /* ---------- check-in + District Day mode (v23: was "Drive mode"; same behavior) ---------- */
  function currentDay() { var b = ((S.feed && S.feed.days) || []).filter(function (d) { return d.id === S.sel; })[0]; return b ? Object.assign({}, b, S.days[S.sel] || {}) : null; }
  function arrive(key, auto) {
    var d = currentDay(); if (!d) return;
    var M = dayModel(d), m = M.meetings.filter(function (x) { return x.key === key; })[0]; if (!m || m.arrived) return;
    var local = A.ls('arrivals') || {}; local[d.id] = local[d.id] || {};
    local[d.id]['arr-' + key] = { at: now().toISOString(), by: (S.me && S.me.name) || '', pending: true }; A.ls('arrivals', local);
    var q = A.ls('arrq') || []; q.push({ dayId: d.id, key: key, title: m.title, lat: S.pos ? S.pos.lat : m.lat, lon: S.pos ? S.pos.lon : m.lon, addr: m.addr, auto: !!auto }); A.ls('arrq', q);
    renderDay(); toast((auto ? 'You’ve arrived at ' : 'Checked in at ') + (m.title || 'the meeting') + '.');
    flushArrivals();
  }
  var flushing = false;
  function flushArrivals() {
    var q = A.ls('arrq') || []; if (flushing || !q.length || !A.getSession()) return;
    var item = q[0]; flushing = true;
    A.call({ a: 'dd.checkin', dayId: item.dayId, key: item.key, title: item.title, lat: item.lat, lon: item.lon, addr: item.addr, auto: item.auto }).then(function () {
      flushing = false;
      var q2 = A.ls('arrq') || []; q2.shift(); A.ls('arrq', q2);
      var local = A.ls('arrivals') || {}; if (local[item.dayId] && local[item.dayId]['arr-' + item.key]) delete local[item.dayId]['arr-' + item.key].pending; A.ls('arrivals', local);
      flushArrivals();
    }, function (e) {
      flushing = false;
      if (e && (e.code === 'BAD_REQUEST' || e.code === 'NOT_FOUND')) { var q3 = A.ls('arrq') || []; q3.shift(); A.ls('arrq', q3); }
    });
  }
  function startDrive() {
    S.drive = true;
    if ('wakeLock' in navigator) navigator.wakeLock.request('screen').then(function (w) { S.wake = w; w.addEventListener('release', function () { S.wake = null; }); renderDayLite(); }, function () {});
    if ('geolocation' in navigator) {
      S.watch = navigator.geolocation.watchPosition(function (p) {
        S.pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }; showMe();
        var d = currentDay(); if (!d || d.date !== today()) return;
        var nx = nextMeeting(dayModel(d), nowMin());
        if (nx && nx.lat != null && hav([S.pos.lat, S.pos.lon], [nx.lat, nx.lon]) <= Math.max(150, Math.min(300, S.pos.acc || 0))) arrive(nx.key, true);
      }, function () { toast('Location is off, so automatic check-in won’t work. You can still tap “I’ve arrived”.', true); }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });
    }
    renderDayLite();
  }
  function stopDrive(rerender) {
    S.drive = false;
    if (S.wake) { try { S.wake.release(); } catch (e) {} S.wake = null; }
    if (S.watch != null && navigator.geolocation) { navigator.geolocation.clearWatch(S.watch); S.watch = null; }
    if (rerender) renderDayLite();
  }
  function renderDayLite() { var sw = $('#drive-sw'); if (sw) sw.checked = S.drive; var sub = $('#drive-sub'); if (sub) sub.textContent = driveSub(); }

  /* ---------- Time Off tab ---------- */
  var ST = { pending: ['pend', 'Pending'], approved: ['ok', 'Approved'], rejected: ['off', 'Not approved'], denied: ['off', 'Not approved'], cancelled: ['off', 'Cancelled'] };
  /* ---------- v28.4: attach files to a time-off request (optional: up to 3, photo or PDF, 10 MB each) ----------
     Each file is sent to the office server when the request is sent; the request then carries only {id, name, size, type}.
     Only the sender and admins can open a file. */
  var ATT = { max: 3, bytes: 10 * 1024 * 1024, files: [] };
  function attSize(n) { return n >= 1048576 ? (Math.round(n / 104857.6) / 10) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function attRead(blob) {
    return new Promise(function (ok, no) { var fr = new FileReader(); fr.onerror = function () { no(new Error('read')); }; fr.onload = function () { ok(String(fr.result).replace(/^data:[^,]*,/, '')); }; fr.readAsDataURL(blob); });
  }
  function attPrep(f) {   // photos are made smaller first (long side 2000 px, JPEG); PDFs go as they are
    var isImg = /^image\//.test(f.type);
    if (!isImg || f.type === 'image/heic' || f.type === 'image/heif') return attRead(f).then(function (b64) { return { name: f.name, type: f.type || 'application/octet-stream', b64: b64 }; });
    return new Promise(function (ok) {
      var url = URL.createObjectURL(f), im = new Image();
      function raw() { URL.revokeObjectURL(url); attRead(f).then(function (b) { ok({ name: f.name, type: f.type, b64: b }); }); }
      im.onload = function () {
        try {
          var k = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
          var d = c.toDataURL('image/jpeg', 0.85); URL.revokeObjectURL(url);
          ok({ name: String(f.name || 'photo').replace(/\.[A-Za-z0-9]+$/, '') + '.jpg', type: 'image/jpeg', b64: d.replace(/^data:[^,]*,/, '') });
        } catch (e) { raw(); }
      };
      im.onerror = raw; im.src = url;
    });
  }
  var ATT_ERR = { BAD_TYPE: 'That kind of file can’t be attached. Use a photo or a PDF.', TOO_BIG: 'That file is too big (10 MB at most).', TOO_MANY: 'Too many saved files for now. Ask an admin.', NOT_AVAILABLE: 'Attachments aren’t available yet.' };
  function attUploadAll() {
    var out = [], i = 0;
    function next() {
      if (i >= ATT.files.length) return Promise.resolve(out);
      var f = ATT.files[i++];
      return attPrep(f.blob).then(function (o) {
        return A.call({ a: 'to.attach', name: o.name, type: o.type, b64: o.b64, nonce: Math.random().toString(36).slice(2, 12) + Date.now().toString(36) }, { timeout: 60000 }).then(function (j) {
          if (!j || !j.file) throw new Error('“' + f.name + '” couldn’t be attached. Try again, or send without it.');
          out.push(j.file); return next();
        }, function (e) { throw new Error('“' + f.name + '”: ' + (ATT_ERR[e && e.code] || 'it couldn’t be attached. Try again, or send without it.')); });
      });
    }
    return next().catch(function (e) { throw new Error((e && e.message) || 'The file couldn’t be attached. Try again, or send without it.'); });
  }
  function attListHtml() {
    if (!ATT.files.length) return '';
    return ATT.files.map(function (f, i) { return '<div class="att-item"><span class="att-name">' + esc(f.name) + '</span><span class="muted"> ' + esc(attSize(f.size)) + '</span><button type="button" class="btn small" data-act="att-rm" data-i="' + i + '">Remove</button></div>'; }).join('');
  }
  function attHtml(r) {
    var a = r && Array.isArray(r.files) ? r.files : [];
    if (!a.length) return '';
    return '<div class="att-row">' + a.map(function (f) { return '<button type="button" class="btn small att-view" data-act="att-view" data-fid="' + esc(f.id) + '" data-name="' + esc(f.name) + '" data-type="' + esc(f.type) + '">View ' + esc(f.name) + '</button>'; }).join('') + '</div>';
  }
  function attView(b) {
    var id = b.dataset.fid, name = b.dataset.name || 'File', type = b.dataset.type || '';
    toast('Opening ' + name + '…');
    A.call({ a: 'to.file', id: id }, { timeout: 45000 }).then(function (j) {
      var bin = atob(j.b64), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var blob = new Blob([arr], { type: j.type || type || 'application/octet-stream' }), url = URL.createObjectURL(blob);
      openDoc(name, '', url);
      var drive = $('#doc-drive'); drive.textContent = 'Save or share'; drive.removeAttribute('href');
      drive.onclick = function (ev) {
        ev.preventDefault();
        try { var f = new File([blob], j.name || name, { type: blob.type }); if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: name }).catch(function () {}); return; } } catch (e) {}
        window.open(url, '_blank');
      };
    }, function (e) { var c = e && e.code; toast(c === 'FORBIDDEN' ? 'You can’t open this file.' : c === 'NOT_FOUND' || c === 'FILE_MISSING' ? 'This file is no longer stored.' : msg(e), true); });
  }
  function reqWhen(r) { return r.mode === 'custom' ? fShort(r.start) + ' · ' + fHM(r.from) + '–' + fHM(r.to) : fRange(r.start, r.end); }
  function reqAmount(r) { return r.mh != null ? hrsT(r.mh) : r.mode === 'custom' ? num(r.hours) + ' hr' : dy(r.days); }   // v18: hours
  function reqRow(r) {
    var s = r.deleted ? ['off', 'Deleted'] : (ST[r.status] || ['off', r.status]);   // v18
    var sub = [reqAmount(r), r.deleted ? 'deleted by the office' : r.edited ? 'changed by the office' : '', r.status === 'approved' && r.decidedBy ? 'by ' + r.decidedBy : '', r.status === 'approved' && r.auto ? 'auto-approved' : '', r.adj && r.adj.endT ? 'ended early at ' + fHM(r.adj.endT) : ''].filter(Boolean).join(' · ');
    return '<li><div class="row-main"><div class="row-title">' + esc(r.polName) + ' · ' + esc(reqWhen(r)) + '</div><div class="row-sub">' + esc(sub) + '</div>' +
      (r.reason ? '<div class="row-sub">“' + esc(r.reason) + '”</div>' : '') + attHtml(r) + (r.note && r.status !== 'cancelled' ? '<div class="row-sub"><b>Note:</b> ' + esc(r.note) + '</div>' : '') +
      (r.canCancel ? '<div style="margin-top:6px"><button type="button" class="btn small" data-act="cancel-req" data-id="' + esc(r.id) + '">Cancel request</button></div>' : '') + adjRowHtml(r) +   // v19

      '</div><div class="row-side"><span class="badge ' + s[0] + '">' + esc(s[1]) + '</span></div></li>';
  }
  /* v11: admin-only time off policies. The office script (Phone Addon v12) leaves them out of a staff member's list and rejects them
     server-side; this filter also hides any that arrive marked adminOnly. Older scripts send no adminOnly, so nothing changes until then. */
  function phoneIsAdmin() { var to = S.to || {}; return !!(to.canDecide || (S.me && S.me.admin)); }
  function reqPolsOf(to) { return ((to && to.policies) || []).filter(function (p) { return (!(p && p.adminOnly) || phoneIsAdmin()) && !(p && p.forMe === false); }); }   // v18: + only policies given to you
  /* v12: read-only work schedule with hours per weekday (from Phone Addon v13) */
  var PH_WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function schedPlanText(p, hours) {
    var days = Array.isArray(p.days) && p.days.length ? p.days : [1, 2, 3, 4, 5], times = p.times || {};
    var dl = days.join(',') === '1,2,3,4,5' ? 'Mon – Fri' : days.map(function (x) { return PH_WD[x]; }).join(', ');
    var parts = [];
    days.forEach(function (d) { var w = times[String(d)]; if (w && w.from && w.to) parts.push(PH_WD[d] + ' ' + fHM(w.from) + ' – ' + fHM(w.to)); });
    return dl + ' · ' + num(hours || 8) + ' hrs/day' + (parts.length ? ' · ' + parts.join(', ') + ' in office' : '');
  }
  function schedCardHtml(to) {
    var sc = to && to.schedule; if (!sc || sc.always) return '';   // v18: No set schedule: no work schedule card
    var h = '<div class="card sched-card"><div class="card-head"><h2>Your work schedule</h2></div><p class="sched-line">' + esc(schedPlanText(sc, sc.hours)) + '</p>';
    if (sc.next && sc.next.from) h += '<p class="sched-line"><b>Starting ' + esc(fShort(sc.next.from)) + ':</b> ' + esc(schedPlanText(sc.next, sc.next.hours)) + '</p>';
    return h + '</div>';
  }
  function balCard(p) {
    var b = p.balance || {};
    if (b.mh) {   // v18: hours from Phone Addon v20; pending is shown, not taken off
      var m = b.mh;
      if (m.none) return '<div class="bal"><div class="n">' + esc(mhS(m.used || 0)) + '<small> hrs used</small></div><div class="l">' + esc(p.name) + '</div><div class="s">No limit' + (m.pend ? ' · ' + esc(hrsT(m.pend)) + ' pending' : '') + '</div></div>';
      var sx = [hrsT(m.used) + ' used' + (m.mode === 'limit' && m.hasLimit ? ' of ' + hrsT(m.allow) : '')];
      if (m.accr === 'month' && m.monthly) sx.push('+' + mhS(m.monthly) + ' hr/mo');   // v19: monthly accrual
      if (m.mu) sx.push(hrsT(m.mu) + ' made up'); if (m.mupend) sx.push(hrsT(m.mupend) + ' made up, waiting');   // v19
      if (m.earn) sx.push(hrsT(m.earn) + ' earned'); if (m.pend) sx.push(hrsT(m.pend) + ' pending'); if (m.epend) sx.push(hrsT(m.epend) + ' earned, waiting');
      return '<div class="bal' + (m.remaining < 0 ? ' neg' : '') + '"><div class="n">' + esc(mhS(m.remaining)) + '<small> hrs left</small></div><div class="l">' + esc(p.name) + '</div><div class="s">' + esc(sx.join(' · ')) + '</div></div>';
    }
    if (b.none || p.limit == null) return '<div class="bal"><div class="n">' + esc(num(b.used || 0)) + '<small> used</small></div><div class="l">' + esc(p.name) + '</div><div class="s">No limit' + (b.pend ? ' · ' + esc(dy(b.pend)) + ' pending' : '') + '</div></div>';
    var left = b.remaining - (b.pend || 0);
    return '<div class="bal' + (left < 0 ? ' neg' : '') + '"><div class="n">' + esc(num(left)) + '<small> left</small></div><div class="l">' + esc(p.name) + '</div><div class="s">' + esc(num(b.used)) + ' used of ' + esc(num(b.allow)) + (b.pend ? ' · ' + esc(num(b.pend)) + ' pending' : '') + '</div></div>';
  }
  function renderOff() {
    var el = $('#page-off'); if (!el) return;
    var to = S.to;
    var html = '<div class="page-head"><div><h1>Time Off</h1><p class="page-sub">' + esc(to && to.approvers && to.approvers.length ? 'Approved by ' + to.approvers.join(', ') : 'Your requests and balances') + '</p></div>' + gearBtn() + '</div>' + schedCardHtml(to);
    if (!to) { el.innerHTML = html + '<div class="card"><p class="empty">' + esc(S.toErr ? msg({ code: S.toErr }) : S.offline ? 'No saved copy on this phone yet.' : 'Loading…') + '</p></div>'; return; }
    if (to.ready === false && !(to.policies || []).length) { el.innerHTML = html + '<div class="card"><p class="empty">' + esc(MSG.NO_TIMEOFF) + '</p></div>'; return; }
    if (!to.ready) { el.innerHTML = html + '<div class="card"><p class="empty">This phone isn’t linked to a staff member. Ask the office for a new pairing code.</p></div>'; return; }
    html += '<button type="button" class="btn primary block" data-act="new-req"' + (S.offline ? ' disabled' : '') + '>Request time off</button>';
    if (to.canOverride) html += '<button type="button" class="btn block" data-act="override-req"' + (S.offline ? ' disabled' : '') + '>Add time off for staff</button>';
    if (to.canDecide) html += pendingCard(to.pending || []) + compPendHtml(to) + adjPendHtml(to);   // v18: + comp time to approve; v19: + I'm back, made up time, changes
    setBadge((to.pending || []).filter(function (p) { return p.canDecide; }).length + (((to.comp || {}).pending) || []).filter(function (c) { return c.canDecide; }).length + (((to.adj || {}).pending) || []).filter(function (c) { return c.canDecide; }).length);   // v19
    var pols = reqPolsOf(to);
    if (pols.length) html += '<div class="bal-grid">' + pols.map(balCard).join('') + '</div>';
    html += compCardHtml(to);   // v18
    var t = today(), reqs = to.requests || [];
    var open = reqs.filter(function (r) { return (r.status === 'pending' || r.status === 'approved') && r.end >= t; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    var hist = reqs.filter(function (r) { return open.indexOf(r) < 0; });
    html += '<div class="card"><div class="card-head"><h2>Upcoming</h2>' + (open.filter(function (r) { return r.status === 'pending'; }).length ? '<span class="badge pend">' + open.filter(function (r) { return r.status === 'pending'; }).length + ' pending</span>' : '') + '</div>' +
      (open.length ? '<ul class="rows">' + open.map(reqRow).join('') + '</ul>' : '<p class="empty">No upcoming time off.</p>') + '</div>';
    if (hist.length) html += '<div class="card"><div class="card-head"><h2>History</h2></div><ul class="rows">' + hist.slice(0, 15).map(reqRow).join('') + '</ul></div>';
    var hol = to.holidays || [];
    if (hol.length) html += '<div class="card"><div class="card-head"><h2>Office holidays</h2></div><ul class="rows">' + hol.slice(0, 8).map(function (x) {
      return '<li><div class="row-main"><div class="row-title">' + esc(x.name) + '</div><div class="row-sub">' + esc(fRange(x.date, x.end || x.date)) + '</div></div><div class="row-side"><span class="badge ' + (x.closed ? '' : 'off') + '">' + (x.closed ? 'Office closed' : 'Workday') + '</span></div></li>';
    }).join('') + '</ul></div>';
    html += '<p class="readonly-note">' + (to.canDecide ? 'You can approve or reject here or in Office Hub on Trello. The same emails go out either way.' : to.isApprover ? 'Approve requests in Office Hub on Trello or from the calendar.' : 'Requests go to the office for approval. You’ll get an email when they’re decided.') + '</p>';
    el.innerHTML = html;
  }
  /* ---------- v18: hours (exact, from Phone Addon v20), comp time earned, and admin comp approvals. Adds only. ---------- */
  function mhS(mh) { mh = Math.round(+mh || 0); var a = Math.abs(mh), i = Math.floor(a / 1000), f = a % 1000; return (mh < 0 ? '-' : '') + i + (f ? '.' + String(1000 + f).slice(1).replace(/0+$/, '') : ''); }
  function hrsT(mh) { return mhS(mh) + (Math.abs(Math.round(+mh || 0)) === 1000 ? ' hr' : ' hrs'); }
  function mhIn(v) { var m = /^\s*(\d{1,6})(?:\.(\d{1,3})?)?\s*$/.exec(String(v == null ? '' : v)) || /^\s*()\.(\d{1,3})\s*$/.exec(String(v == null ? '' : v)); return m ? (+(m[1] || 0)) * 1000 + (+(((m[2] || '') + '000').slice(0, 3))) : null; }
  var CST = { pending: ['pend', 'Waiting'], approved: ['ok', 'Approved'], rejected: ['off', 'Not approved'], cancelled: ['off', 'Cancelled'] };
  function compRow(c, admin) {
    var s = CST[c.status] || ['off', c.status];
    var sub = [c.status === 'approved' && c.added ? 'added by ' + (c.decidedBy || 'the office') : c.status !== 'pending' && c.decidedBy ? 'by ' + c.decidedBy : '', c.submitted && !c.added ? 'sent ' + stamp(c.submitted) : ''].filter(Boolean).join(' · ');
    return '<li><div class="row-main"><div class="row-title">' + (admin ? esc(c.name) + ' · ' : '') + esc(hrsT(c.mh)) + ' · ' + esc(fShort(c.date)) + '</div>' +
      (c.what ? '<div class="row-sub">“' + esc(c.what) + '”</div>' : '') + (sub ? '<div class="row-sub">' + esc(sub) + '</div>' : '') +
      (c.note && c.status !== 'pending' ? '<div class="row-sub"><b>Note:</b> ' + esc(c.note) + '</div>' : '') +
      (!admin && c.status === 'pending' ? '<div style="margin-top:6px"><button type="button" class="btn small" data-act="comp-cancel" data-id="' + esc(c.id) + '"' + (S.offline ? ' disabled' : '') + '>Cancel</button></div>' : '') +
      (admin ? (c.canDecide ? '<div class="decide-btns"><button type="button" class="btn small primary" data-act="comp-decide" data-kind="approve" data-id="' + esc(c.id) + '"' + (S.offline ? ' disabled' : '') + '>Approve</button><button type="button" class="btn small warn" data-act="comp-decide" data-kind="reject" data-id="' + esc(c.id) + '"' + (S.offline ? ' disabled' : '') + '>Reject</button></div>'
        : '<div class="row-sub"><i>Another admin needs to approve your own comp time.</i></div>') : '') +
      '</div>' + (admin ? '' : '<div class="row-side"><span class="badge ' + s[0] + '">' + esc(s[1]) + '</span></div>') + '</li>';
  }
  function compCardHtml(to) {
    var c = to && to.comp; if (!c || !(c.canSend || (c.mine || []).length)) return '';
    var waiting = (c.mine || []).filter(function (x) { return x.status === 'pending'; }).length;
    var h = '<div class="card"><div class="card-head"><h2>Comp time earned</h2>' + (waiting ? '<span class="badge pend">' + waiting + ' waiting</span>' : '') + '</div>';
    if (c.canSend) h += '<p class="muted" style="margin:0 0 10px;font-size:13.5px">Worked extra hours? Send them to the office. Once approved, they are added to your ' + esc(c.polName || 'Comp Time') + '.</p>' +
      '<button type="button" class="btn block" data-act="comp-new"' + (S.offline ? ' disabled' : '') + '>Log comp time earned</button>';
    var mine = c.mine || [];
    h += mine.length ? '<ul class="rows">' + mine.slice(0, 15).map(function (x) { return compRow(x, false); }).join('') + '</ul>' : '<p class="empty">No comp time sent yet.</p>';
    return h + '</div>';
  }
  function compPendHtml(to) {
    var list = (to && to.comp && to.comp.pending) || []; if (!list.length) return '';
    var open = list.filter(function (x) { return x.canDecide; }).length;
    return '<div class="card decide-card"><div class="card-head"><h2>Comp time to approve</h2>' + (open ? '<span class="badge pend">' + open + ' waiting</span>' : '') + '</div>' +
      '<ul class="rows">' + list.map(function (x) { return compRow(x, true).replace('<li>', '<li class="pend-item">'); }).join('') + '</ul></div>';
  }
  function compNew() {
    var c = (S.to || {}).comp || {}; if (!c.canSend) { toast(MSG.NO_COMP, true); return; }
    openSheet('Comp time earned',
      '<form class="req" id="cp-form" novalidate>' +
      '<div class="f2"><div class="f"><label for="cp-hrs">Hours</label><input id="cp-hrs" type="text" inputmode="decimal" autocomplete="off" placeholder="e.g. 2.5"></div><div class="f"><label for="cp-date">Date worked</label><input id="cp-date" type="date" value="' + today() + '"></div></div>' +
      '<div class="f"><label for="cp-what">What you did</label><textarea id="cp-what" maxlength="500" placeholder="e.g. Evening town hall in Merrill"></textarea></div>' +
      '<div class="summary" id="cp-sum">An admin approves it, then the hours are added to your ' + esc(c.polName || 'Comp Time') + '.</div><p class="form-error" id="cp-err" role="alert"></p>' +
      '<button type="submit" class="btn primary block" id="cp-go">Send for approval</button></form>');
    var f = $('#cp-form');
    f.addEventListener('input', function () { var mh = mhIn($('#cp-hrs').value); $('#cp-sum').textContent = mh > 0 ? hrsT(mh) + ' on ' + fShort($('#cp-date').value || today()) + ' · needs approval' : 'An admin approves it, then the hours are added to your ' + (c.polName || 'Comp Time') + '.'; });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var mh = mhIn($('#cp-hrs').value), d = $('#cp-date').value, what = $('#cp-what').value.trim();
      if (!(mh > 0) || mh > 24000) { $('#cp-err').textContent = MSG.BAD_HOURS; return; }
      if (!d) { $('#cp-err').textContent = 'Pick the date you worked.'; return; }
      if (!what) { $('#cp-err').textContent = MSG.NO_WHAT; return; }
      var btn = $('#cp-go'); btn.disabled = true; btn.textContent = 'Sending…'; $('#cp-err').textContent = '';
      A.call({ a: 'to.comp', req: { hours: $('#cp-hrs').value.trim(), date: d, what: what } }).then(function () {
        closeSheet(); toast('Comp time sent for approval: ' + hrsT(mh) + '.'); return refresh(false);
      }, function (er) { btn.disabled = false; btn.textContent = 'Send for approval'; $('#cp-err').textContent = msg(er); });
    });
  }
  function compCancel(id) {
    var c = ((((S.to || {}).comp || {}).mine) || []).filter(function (x) { return x.id === id; })[0]; if (!c) return;
    openSheet('Cancel comp time?', '<div class="card"><div class="row-title">' + esc(hrsT(c.mh)) + ' · ' + esc(fShort(c.date)) + '</div>' + (c.what ? '<div class="row-sub">“' + esc(c.what) + '”</div>' : '') + '</div>' +
      '<p class="form-error" id="cc-err"></p><button type="button" class="btn warn block" id="cc-go">Cancel entry</button><button type="button" class="btn block" data-close-sheet>Keep it</button>');
    $('#cc-go').addEventListener('click', function () {
      var b = $('#cc-go'); b.disabled = true;
      A.call({ a: 'to.compcancel', id: id }).then(function () { closeSheet(); toast('Comp time entry cancelled.'); return refresh(false); }, function (e) { b.disabled = false; $('#cc-err').textContent = msg(e); });
    });
  }
  function compDecide(id, kind) {
    var c = ((((S.to || {}).comp || {}).pending) || []).filter(function (x) { return x.id === id; })[0]; if (!c) return;
    var ok = kind === 'approve';
    openSheet(ok ? 'Approve comp time' : 'Reject comp time',
      '<div class="card"><div class="row-title">' + esc(c.name) + '</div><div class="row-sub">' + esc(hrsT(c.mh)) + ' · ' + esc(fShort(c.date)) + '</div>' + (c.what ? '<div class="row-sub">“' + esc(c.what) + '”</div>' : '') + '</div>' +
      '<div class="f"><label for="cd2-note">Note to ' + esc(firstName(c.name) || 'them') + ' (optional)</label><textarea id="cd2-note" maxlength="1000"></textarea></div>' +
      '<p class="muted" style="margin:0;font-size:13px">' + (ok ? 'The hours are added to their comp time. ' : '') + 'They get the usual email and phone notification.</p><p class="form-error" id="cd2-err" role="alert"></p>' +
      '<button type="button" class="btn ' + (ok ? 'primary' : 'warn') + ' block" id="cd2-go">' + (ok ? 'Approve' : 'Reject') + '</button><button type="button" class="btn block" data-close-sheet>Cancel</button>');
    $('#cd2-go').addEventListener('click', function () {
      var b = $('#cd2-go'); b.disabled = true;
      A.call({ a: 'to.compdecide', id: id, kind: kind, note: $('#cd2-note').value.trim() }).then(function (j) {
        closeSheet(); var m = (j && j.mail) || {};
        toast(m.error ? (ok ? 'Approved' : 'Rejected') + ', but the email could not be sent (' + m.error + ').' : (ok ? 'Approved.' : 'Rejected.'), !!m.error); return refresh(false);
      }, function (e) { b.disabled = false; $('#cd2-err').textContent = msg(e); });
    });
  }
  /* ---------- v19: I'm back, Made up time, and changing an approved request (Phone Addon v21) ---------- */
  function nowHM() { var p = ctParts(); return String((+p.hour) % 24).padStart(2, '0') + ':' + String(+p.minute).padStart(2, '0'); }
  function reqById19(id) { return (((S.to || {}).requests) || []).filter(function (x) { return x.id === id; })[0] || null; }
  function chgText(n) { n = n || {}; return fRange(n.start, n.end || n.start) + (n.mode === 'custom' && n.from && n.to ? ' · ' + fHM(n.from) + ' – ' + fHM(n.to) : ''); }
  function adjBtn(act, ek, id, label, cls) { return '<button type="button" class="btn small' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (ek ? ' data-ek="' + ek + '"' : '') + ' data-id="' + esc(id) + '"' + (S.offline ? ' disabled' : '') + '>' + esc(label) + '</button>'; }
  function adjRowHtml(r) {
    var a = r.adj; if (!a) return '';
    var h = '';
    if (a.backDone) h += '<div class="row-sub">I’m back at ' + esc(fHM(a.backDone.time)) + ' · ' + esc(hrsT(a.backDone.retMh)) + ' returned</div>';
    if (a.backPend) h += '<div class="row-sub">I’m back sent for approval · ' + esc(fHM(a.backPend.time)) + '</div>';
    if (a.muMh) h += '<div class="row-sub">Made up ' + esc(hrsT(a.muMh)) + '</div>';
    if (a.muPendMh) h += '<div class="row-sub">Made up ' + esc(hrsT(a.muPendMh)) + ' waiting for approval</div>';
    if (a.changePend) h += '<div class="row-sub">Change waiting for approval: ' + esc(chgText(a.changePend.nw)) + ' (your approved time stays until then)</div>';
    var b = [];
    if (a.canChange) b.push(adjBtn('adj-chg', '', r.id, 'Change'));
    if (a.canBack) b.push(adjBtn('adj-back', '', r.id, 'I’m back'));
    if (a.canMadeUp) b.push(adjBtn('adj-mu', '', r.id, 'Make time up'));
    if (a.backPend) b.push(adjBtn('adj-cancel', 'back', a.backPend.id, 'Cancel I’m back'));
    if (a.changePend) b.push(adjBtn('adj-cancel', 'change', a.changePend.id, 'Cancel change'));
    (a.muPend || []).forEach(function (m) { b.push(adjBtn('adj-cancel', 'madeup', m.id, 'Cancel made up ' + mhS(m.mh))); });
    return h + (b.length ? '<div class="adj-btns" style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">' + b.join('') + '</div>' : '');
  }
  function backNew(id) {
    var r = reqById19(id); if (!r || !(r.adj || {}).canBack) { toast('This request isn’t happening today.', true); return; }
    openSheet('I’m back',
      '<form class="req" id="bk-form" novalidate><div class="card"><div class="row-title">' + esc(r.polName) + ' · ' + esc(reqWhen(r)) + '</div><div class="row-sub">' + esc(reqAmount(r)) + '</div></div>' +
      '<div class="f"><label for="bk-t">Time you are back</label><input id="bk-t" type="time" step="60" value="' + nowHM() + '"></div>' +
      '<div class="summary">An admin approves it. The hours you did not use come back after that.</div><p class="form-error" id="bk-err" role="alert"></p>' +
      '<button type="submit" class="btn primary block" id="bk-go">Send for approval</button></form>');
    $('#bk-form').addEventListener('submit', function (ev) {
      ev.preventDefault(); var t = $('#bk-t').value; if (!t) { $('#bk-err').textContent = 'Pick the time you are back.'; return; }
      var btn = $('#bk-go'); btn.disabled = true; btn.textContent = 'Sending…'; $('#bk-err').textContent = '';
      A.call({ a: 'to.back', id: id, time: t }).then(function (j) { closeSheet(); toast('Sent for approval: back at ' + fHM(t) + (j && j.retMh ? ' · ' + hrsT(j.retMh) + ' would come back.' : '')); return refresh(false); },
        function (er) { btn.disabled = false; btn.textContent = 'Send for approval'; $('#bk-err').textContent = msg(er); });
    });
  }
  /* v22: made up time must be in the same work week (Monday to Friday) as the time off */
  function muMonday22(d) { var w = pd(d).getDay(); return addDays(d, w === 0 ? -6 : 1 - w); }
  function muMd22(d) { var x = pd(d); return MS[x.getMonth()] + ' ' + x.getDate(); }
  function muWeekOk22(r, d) { if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '') || !r) return false; var w = pd(d).getDay(); if (w === 0 || w === 6) return false; var m = muMonday22(d); return m >= muMonday22(r.start) && m <= muMonday22(r.end); }
  function muWeekMsg22(r) { return 'Made up time must be in the same work week as the time off: Mon ' + muMd22(muMonday22(r.start)) + ' – Fri ' + muMd22(addDays(muMonday22(r.end), 4)) + ' (Monday to Friday).'; }
  /* v23: make time up with From and To times; only hours taken off in that same week (checked for requests over several weeks) */
  function muMin23(t) { var q = String(t || '0:0').split(':'); return (+q[0]) * 60 + (+q[1] || 0); }
  function muWeekTaken23(r, d) {
    if (r.mode === 'custom' || muMonday22(r.start) === muMonday22(r.end)) return null;   // one week: the request total already applies
    var sc = (S.to || {}).schedule || { days: [1, 2, 3, 4, 5], hours: 8 }, m = muMonday22(d), a = m > r.start ? m : r.start, e = addDays(m, 4) < r.end ? addDays(m, 4) : r.end, n = 0;
    for (var x = a; x <= e; x = addDays(x, 1)) if ((sc.days || []).indexOf(pd(x).getDay()) >= 0) n++;
    return Math.round(n * (+sc.hours || 8) * 1000);
  }
  function muNew(id) {
    var r = reqById19(id), a = r && r.adj; if (!r || !a || !a.canMadeUp) { toast('Nothing to add to this request.', true); return; }
    openSheet('Make time up',
      '<form class="req" id="mu-form" novalidate><div class="card"><div class="row-title">' + esc(r.polName) + ' · ' + esc(reqWhen(r)) + '</div><div class="row-sub">Pick the day and the hours you will work extra. You can make up to ' + esc(hrsT(a.capLeftMh)) + ' for this request.</div></div>' +
      '<div class="f"><label for="mu-date">Day you will make it up</label><input id="mu-date" type="date" value="' + (muWeekOk22(r, r.start) ? r.start : muMonday22(r.start)) + '"></div>' +
      '<div class="f2"><div class="f"><label for="mu-from">From</label><input id="mu-from" type="time" step="900"></div><div class="f"><label for="mu-to">To</label><input id="mu-to" type="time" step="900"></div></div>' +
      '<div class="summary" id="mu-len"></div>' +
      '<div class="f"><label for="mu-what">Note (optional)</label><textarea id="mu-what" maxlength="150"></textarea></div>' +
      '<div class="summary" id="mu-week"></div>' +
      '<div class="summary">An admin has to approve this before you work the extra time. Once approved, the hours go back to your ' + esc(r.polName) + '.</div><p class="form-error" id="mu-err" role="alert"></p>' +
      '<button type="submit" class="btn primary block" id="mu-go">Send for approval</button></form>');
    var updW = function () { var d = $('#mu-date').value, el = $('#mu-week'), bad = !!d && !muWeekOk22(r, d); el.className = 'summary' + (bad ? ' warn' : ''); el.textContent = 'Make-up dates allowed: Mon ' + muMd22(muMonday22(r.start)) + ' – Fri ' + muMd22(addDays(muMonday22(r.end), 4)) + ' (Monday to Friday).';
      var f = $('#mu-from').value, t = $('#mu-to').value, ln = $('#mu-len'); ln.textContent = f && t && muMin23(t) > muMin23(f) ? 'That is ' + hrsT(Math.round((muMin23(t) - muMin23(f)) * 1000 / 60)) + '.' : ''; };
    ['#mu-date', '#mu-from', '#mu-to'].forEach(function (k) { $(k).addEventListener('input', updW); $(k).addEventListener('change', updW); }); updW();
    $('#mu-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var d = $('#mu-date').value, note = $('#mu-what').value.trim(), f = $('#mu-from').value, t = $('#mu-to').value;
      if (!f || !t) { $('#mu-err').textContent = 'Pick the time you will start and finish.'; return; }
      if (muMin23(t) <= muMin23(f)) { $('#mu-err').textContent = 'The finish time must be after the start time.'; return; }
      var mh = Math.round((muMin23(t) - muMin23(f)) * 1000 / 60);
      if (mh > a.capLeftMh) { $('#mu-err').textContent = 'That is more than the ' + hrsT(a.capLeftMh) + ' left on this request.'; return; }
      if (!d) { $('#mu-err').textContent = 'Pick the day you will make it up.'; return; }
      if (d < today()) { $('#mu-err').textContent = 'That day has already passed. Pick today or a later day, and wait for approval before working it.'; return; }
      if (!muWeekOk22(r, d)) { $('#mu-err').textContent = muWeekMsg22(r); return; }   // v22
      var wk = muWeekTaken23(r, d); if (wk != null && mh > wk) { $('#mu-err').textContent = 'You took ' + hrsT(wk) + ' off that week, so you can make up at most ' + hrsT(wk) + ' that week.'; return; }
      var what = 'Make-up ' + fT(muMin23(f)) + ' to ' + fT(muMin23(t)) + (note ? ' - ' + note : '');
      var btn = $('#mu-go'); btn.disabled = true; btn.textContent = 'Sending…'; $('#mu-err').textContent = '';
      A.call({ a: 'to.madeup', id: id, hours: mhS(mh), date: d, what: what }).then(function () { closeSheet(); toast('Made up time sent for approval: ' + hrsT(mh) + '.'); return refresh(false); },
        function (er) { btn.disabled = false; btn.textContent = 'Send for approval'; $('#mu-err').textContent = msg(er); });
    });
  }
  function chgNew(id) {
    var r = reqById19(id), a = r && r.adj; if (!r || !a || !a.canChange) { toast('This request can’t be changed right now.', true); return; }
    var pol = ((S.to || {}).policies || []).filter(function (p) { return p.id === r.pol; })[0] || {}, custom = r.mode === 'custom', sc = (S.to || {}).schedule || { days: [1, 2, 3, 4, 5], hours: 8 };
    openSheet('Change time off',
      '<form class="req" id="ch-form" novalidate><div class="card"><div class="row-title">' + esc(r.polName) + ' · ' + esc(reqWhen(r)) + '</div><div class="row-sub">' + esc(reqAmount(r)) + ' · your approved time stays until an admin approves the change.</div></div>' +
      (pol.custom || custom ? '<div class="f"><label>Time</label><div class="seg-row"><label><input type="radio" name="ch-mode" value="full"' + (custom ? '' : ' checked') + '> Full days</label> <label><input type="radio" name="ch-mode" value="custom"' + (custom ? ' checked' : '') + '> Custom hours</label></div></div>' : '') +
      '<div class="f2"><div class="f"><label for="ch-s">First day</label><input id="ch-s" type="date" value="' + esc(r.start) + '"></div><div class="f" id="ch-e-wrap"><label for="ch-e">Last day</label><input id="ch-e" type="date" value="' + esc(r.end) + '"></div></div>' +
      '<div class="f2" id="ch-t-wrap"' + (custom ? '' : ' hidden') + '><div class="f"><label for="ch-f">Out from</label><input id="ch-f" type="time" step="900" value="' + esc(r.from || '13:00') + '"></div><div class="f"><label for="ch-to">Back at</label><input id="ch-to" type="time" step="900" value="' + esc(r.to || '15:00') + '"></div></div>' +
      '<div class="f"><label for="ch-r">Reason (optional)</label><textarea id="ch-r" maxlength="1000">' + esc(r.reason || '') + '</textarea></div>' +
      '<div class="summary" id="ch-sum"></div><p class="form-error" id="ch-err" role="alert"></p>' +
      '<button type="submit" class="btn primary block" id="ch-go">Send change for approval</button></form>');
    function read() {
      var m = (document.querySelector('input[name=ch-mode]:checked') || {}).value || (custom ? 'custom' : 'full'), s = $('#ch-s').value;
      return { mode: m, start: s, end: m === 'custom' ? s : $('#ch-e').value, from: m === 'custom' ? $('#ch-f').value : '', to: m === 'custom' ? $('#ch-to').value : '', reason: $('#ch-r').value.trim() };
    }
    function upd() {
      var n = read(); $('#ch-e-wrap').hidden = n.mode === 'custom'; $('#ch-t-wrap').hidden = n.mode !== 'custom'; var sum = $('#ch-sum'); sum.className = 'summary';
      if (!n.start || !n.end || n.end < n.start) { sum.textContent = 'Pick a first and last day.'; sum.classList.add('warn'); return; }
      var h;
      if (n.mode === 'custom') { var df = (+n.to.slice(0, 2) * 60 + +n.to.slice(3, 5)) - (+n.from.slice(0, 2) * 60 + +n.from.slice(3, 5)); if (!(df > 0)) { sum.textContent = 'The end time must be after the start time.'; sum.classList.add('warn'); return; } h = Math.round(df / 60 * 1000); }
      else h = Math.round(schedHours12(sc, n.start, n.end, false) * 1000);
      sum.textContent = 'Now ' + hrsT(r.mh) + ' · changed ' + hrsT(h) + '. The office checks the balance when it approves.';
    }
    ['ch-s', 'ch-e', 'ch-f', 'ch-to', 'ch-r'].forEach(function (i) { $('#' + i).addEventListener('input', upd); $('#' + i).addEventListener('change', upd); });
    Array.prototype.forEach.call(document.getElementsByName('ch-mode'), function (x) { x.addEventListener('change', upd); }); upd();
    $('#ch-form').addEventListener('submit', function (ev) {
      ev.preventDefault(); var n = read();
      var btn = $('#ch-go'); btn.disabled = true; btn.textContent = 'Sending…'; $('#ch-err').textContent = '';
      A.call({ a: 'to.change', id: id, nw: n }).then(function () { closeSheet(); toast('Change sent for approval. Your approved time stays until then.'); return refresh(false); },
        function (er) { btn.disabled = false; btn.textContent = 'Send change for approval'; $('#ch-err').textContent = msg(er); });
    });
  }
  function adjCancel(ek, id) {
    var act = ek === 'back' ? 'to.backcancel' : ek === 'change' ? 'to.changecancel' : 'to.madeupcancel', what = ek === 'back' ? 'I’m back' : ek === 'change' ? 'this change' : 'this made up time';
    openSheet('Cancel ' + what + '?', '<p class="muted" style="margin:0 0 10px">' + (ek === 'change' ? 'Your approved time stays as it is.' : 'Nothing else changes.') + '</p><p class="form-error" id="ac-err"></p><button type="button" class="btn warn block" id="ac-go">Cancel it</button><button type="button" class="btn block" data-close-sheet>Keep it</button>');
    $('#ac-go').addEventListener('click', function () {
      var b = $('#ac-go'); b.disabled = true;
      A.call({ a: act, id: id }).then(function () { closeSheet(); toast('Cancelled.'); return refresh(false); }, function (e) { b.disabled = false; $('#ac-err').textContent = msg(e); });
    });
  }
  function adjLine(x) {
    if (x.kind === 'back') return 'Back at ' + fHM(x.time) + ' on ' + fShort(x.date) + (x.retMh ? ' · ' + hrsT(x.retMh) + ' would come back' : '');
    if (x.kind === 'change') return 'Change to ' + chgText(x.nw) + ' · now ' + chgText(x.was);
    return hrsT(x.mh) + ' worked ' + fShort(x.date) + (x.what ? ' · “' + x.what + '”' : '');
  }
  function adjPendHtml(to) {
    var list = (to && to.adj && to.adj.pending) || []; if (!list.length) return '';
    var open = list.filter(function (x) { return x.canDecide; }).length;
    return '<div class="card decide-card"><div class="card-head"><h2>I’m back, made up time &amp; changes</h2>' + (open ? '<span class="badge pend">' + open + ' waiting</span>' : '') + '</div><ul class="rows">' + list.map(function (x) {
      var t = x.kind === 'back' ? 'I’m back' : x.kind === 'change' ? 'Change to approved time off' : 'Made up time';
      return '<li class="pend-item"><div class="row-main"><div class="row-title">' + esc(x.name) + ' · ' + esc(t) + '</div><div class="row-sub">' + esc(x.polName) + ' · ' + esc(adjLine(x)) + '</div>' + (x.err ? '<div class="row-sub"><i>' + esc(x.err) + '</i></div>' : '') +
        (x.canDecide ? '<div class="decide-btns">' + adjBtn('adj-decide', x.kind, x.id, 'Approve', 'primary').replace('data-act="adj-decide"', 'data-act="adj-decide" data-kind="approve"') + adjBtn('adj-decide', x.kind, x.id, 'Reject', 'warn').replace('data-act="adj-decide"', 'data-act="adj-decide" data-kind="reject"') + '</div>'
          : '<div class="row-sub"><i>Another admin needs to approve your own request.</i></div>') + '</div></li>';
    }).join('') + '</ul></div>';
  }
  function adjDecide(id, kind, ek) {
    var x = ((((S.to || {}).adj || {}).pending) || []).filter(function (q) { return q.id === id; })[0]; if (!x) return;
    var ok = kind === 'approve', label = ek === 'back' ? 'I’m back' : ek === 'change' ? 'change' : 'made up time', act = ek === 'back' ? 'to.backdecide' : ek === 'change' ? 'to.changedecide' : 'to.madeupdecide';
    openSheet((ok ? 'Approve ' : 'Reject ') + label,
      '<div class="card"><div class="row-title">' + esc(x.name) + '</div><div class="row-sub">' + esc(x.polName) + ' · ' + esc(adjLine(x)) + '</div>' + (x.nw && x.nw.reason ? '<div class="row-sub">“' + esc(x.nw.reason) + '”</div>' : '') + (ok && x.soft ? '<div class="row-sub"><i>' + esc(x.soft) + '</i></div>' : '') + '</div>' +
      '<div class="f"><label for="ad-note">Note to ' + esc(firstName(x.name) || 'them') + ' (optional)</label><textarea id="ad-note" maxlength="1000"></textarea></div>' +
      '<p class="muted" style="margin:0;font-size:13px">' + (ok ? (ek === 'back' ? 'The request ends at that time and the unused hours go back. ' : ek === 'change' ? 'The new times replace the old ones. ' : 'The hours are added back. ') : (ek === 'change' ? 'The original approved time stays. ' : '')) + 'They get the usual email and phone notification.</p><p class="form-error" id="ad-err" role="alert"></p>' +
      '<button type="button" class="btn ' + (ok ? 'primary' : 'warn') + ' block" id="ad-go">' + (ok ? 'Approve' : 'Reject') + '</button><button type="button" class="btn block" data-close-sheet>Cancel</button>');
    $('#ad-go').addEventListener('click', function () {
      var b = $('#ad-go'); b.disabled = true;
      A.call({ a: act, id: id, kind: kind, note: $('#ad-note').value.trim() }).then(function (j) {
        closeSheet(); var m = (j && j.mail) || {};
        toast(m.error ? (ok ? 'Approved' : 'Rejected') + ', but the email could not be sent (' + m.error + ').' : (ok ? 'Approved.' : 'Rejected.'), !!m.error); return refresh(false);
      }, function (e) { b.disabled = false; $('#ad-err').textContent = msg(e); });
    });
  }
  function workdayCount(start, end) {
    var to = S.to || {}, sc = to.schedule || { days: [1, 2, 3, 4, 5], hours: 8 }, closed = {};
    (to.closedDays || []).forEach(function (d) { closed[d] = 1; });
    if (!start || !end || end < start) return 0;
    var n = 0, d = start, guard = 0;
    while (d <= end && guard++ < 400) { var dd = sc.next && sc.next.from && d >= sc.next.from && Array.isArray(sc.next.days) ? sc.next.days : sc.days; if (dd.indexOf(pd(d).getDay()) >= 0 && (!closed[d] || sc.always)) n++; d = addDays(d, 1); }   // v12, v18
    return n;
  }
  /* v12: hours per weekday. Same rules as the Trello Office Hub v28 / Phone Addon v13:
     full days count that day's scheduled office hours; custom hours count only the part inside them. */
  function tm12(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : 0; }
  function planAt12(sc, d) { return sc.next && sc.next.from && d >= sc.next.from && Array.isArray(sc.next.days) ? sc.next : sc; }
  function winAt12(sc, d) { var p = planAt12(sc, d), w = (p.times || {})[String(pd(d).getDay())]; return w && w.from && w.to && tm12(w.to) > tm12(w.from) ? w : null; }
  function schedHours12(sc, start, end, custom, from, to) {
    var to_ = S.to || {}, closed = {}; (to_.closedDays || []).forEach(function (x) { closed[x] = 1; });
    var full = +sc.hours > 0 ? +sc.hours : 8, sum = 0, d = start, g = 0;
    if (!start || !end || end < start) return 0;
    while (d <= end && g++ < 400) {
      var dd = planAt12(sc, d).days || [1, 2, 3, 4, 5];
      if (dd.indexOf(pd(d).getDay()) >= 0 && (!closed[d] || sc.always)) {   // v18
        var w = winAt12(sc, d);
        if (!custom) sum += w ? (tm12(w.to) - tm12(w.from)) / 60 : full;
        else { var f = tm12(from), t = tm12(to); if (w) { f = Math.max(f, tm12(w.from)); t = Math.min(t, tm12(w.to)); } sum += Math.max(0, t - f) / 60; }
      }
      d = addDays(d, 1);
    }
    return sum;
  }
  function wdCount12(sc, start, end) {
    var to_ = S.to || {}, closed = {}; (to_.closedDays || []).forEach(function (x) { closed[x] = 1; });
    if (!start || !end || end < start) return 0;
    var n = 0, d = start, g = 0;
    while (d <= end && g++ < 400) { var dd = planAt12(sc, d).days || [1, 2, 3, 4, 5]; if (dd.indexOf(pd(d).getDay()) >= 0 && (!closed[d] || sc.always)) n++; d = addDays(d, 1); }   // v18
    return n;
  }
  function outsideSched12(sc, d, from, to) { var w = winAt12(sc, d); return !!w && (tm12(from) < tm12(w.from) || tm12(to) > tm12(w.to)); }

  /* ---------- v12: Calendar tab (read-only month view) ---------- */
  var CALS = { m: null, sel: null };
  var CAL_MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function calData() { return (S.to && S.to.calendar) || null; }
  function calMonthShift(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + ('0' + (m + 1)).slice(-2); }
  function calEnd(x) { return x.end && x.end > x.date ? x.end : x.date; }
  function calStaffPlan(p, d) {
    var sc = p.schedule || {};
    if (p.start && d < p.start) return null;   // before their First day
    var plan = sc.next && sc.next.from && d >= sc.next.from && Array.isArray(sc.next.days) ? sc.next : sc;
    var days = Array.isArray(plan.days) && plan.days.length ? plan.days : [1, 2, 3, 4, 5];
    var wd = pd(d).getDay();
    if (days.indexOf(wd) < 0) return null;
    var w = (plan.times || {})[String(wd)];
    return { win: w && w.from && w.to ? w : null };
  }
  // v15: District Day dates are highlighted. Finalized = solid theme-blue tint; planned (planner draft, Phone Addon v17 fin: 0) = lighter with a dashed navy edge.
  function calDdCls(items) {
    var dd = items.filter(function (x) { return x.k === 'dd'; });
    if (!dd.length) return '';
    return dd.some(function (x) { return !x.planned; }) ? ' dd' : ' dd dd-planned';
  }
  function calDayItems(C, d) {
    var items = [], wd = pd(d).getDay(), we = wd === 0 || wd === 6, closed = false;
    (C.holidays || []).forEach(function (h) {
      if (h.date <= d && calEnd(h) >= d) {
        var k = h.ptoa ? 'ptoa' : h.closed ? 'closed' : 'hol';
        if (h.closed) closed = true;
        items.push({ k: k, chip: h.ptoa ? 'PTOA' : h.closed ? 'Closed' : 'Holiday', tiny: h.ptoa ? 'PTOA' : h.closed ? 'Closed' : 'Holiday', title: h.name || (h.closed ? 'Office closed' : 'Holiday'),
          sub: h.ptoa ? 'PTOA: office closed, paid full day' : h.closed ? 'Office closed' : 'Holiday, the office is open' });
      }
    });
    (C.districtDays || []).forEach(function (x) {
      if (x.date <= d && calEnd(x) >= d) items.push({ k: 'dd', chip: 'District Day', tiny: 'DD', title: x.name && x.name !== 'District Day' ? 'District Day · ' + x.name : 'District Day', sub: x.note || (x.src === 'planner' ? 'Planned in the District Day planner' : 'Planned in Office Hub'), planned: x.src === 'planner' && x.fin === 0 });   // v14: planner days (Phone Addon v16)
    });
    (C.off || []).forEach(function (r) {
      if (!(r.start <= d && r.end >= d)) return;
      var hrs = r.mode === 'custom' ? fHM(r.from) + ' – ' + fHM(r.to) : '';
      items.push({ k: r.adminOnly ? 'na' : 'k-' + (r.key || 'other'), chip: firstName(r.name) + (hrs ? ' ' + fHM(r.from) : ''), tiny: initials12(r.name) + (hrs ? ' ' + hm12(r.from) : ''),
        title: r.name + ' · ' + r.polName, sub: hrs ? 'Out ' + hrs : 'Out all day' });
    });
    if (!we && !closed) (C.staff || []).forEach(function (p) {
      var pl = calStaffPlan(p, d);
      if (pl && pl.win) {
        var out = (C.off || []).some(function (r) { return r.emp === p.id && r.start <= d && r.end >= d && r.mode !== 'custom'; });
        if (!out) items.push({ k: 'part', chip: firstName(p.name) + ' ' + fHM(pl.win.from) + '–' + fHM(pl.win.to), tiny: initials12(p.name) + ' ' + hm12(pl.win.from) + '–' + hm12(pl.win.to), title: p.name + ' · in office ' + fHM(pl.win.from) + ' – ' + fHM(pl.win.to) + ' only', sub: 'Scheduled hours in this office' });
      }
    });
    return items;
  }
  function initials12(n) { var p = String(n || '').replace(/^(Rep\.|Sen\.)\s+/i, '').split(/\s+/).filter(Boolean); return p.map(function (x) { return x.charAt(0).toUpperCase(); }).join('').slice(0, 3) || '?'; }
  function hm12(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); if (!m) return ''; var h = +m[1] % 12 || 12; return h + (+m[2] ? ':' + m[2] : ''); }
  function calCls(k) { return 'k-' + String(k).replace(/^k-/, ''); }
  function renderCal() {
    var el = $('#page-cal'); if (!el) return;
    var C = calData(), t = today();
    if (!CALS.m) CALS.m = t.slice(0, 7);
    if (!CALS.sel) CALS.sel = t;
    var ym = CALS.m, first = ym + '-01', y = +ym.slice(0, 4), mo = +ym.slice(5, 7);
    var html = '<div class="page-head"><div><h1>Calendar</h1><p class="page-sub">Who is off, District Days, holidays and office closed days · read-only</p></div>' + gearBtn() + '</div>';
    html += '<div class="cal-nav"><h2>' + CAL_MON[mo - 1] + ' ' + y + '</h2><div class="cal-btns">' +
      '<button type="button" class="icon-btn" data-act="cal-prev" aria-label="Previous month">‹</button>' +
      '<button type="button" class="btn small" data-act="cal-today">Today</button>' +
      '<button type="button" class="icon-btn" data-act="cal-next" aria-label="Next month">›</button></div></div>';
    if (!C) {
      html += '<div class="card"><p class="empty">' + esc(S.offline ? 'No saved copy on this phone yet.' : 'The Calendar needs the office script update (Phone Addon v13).') + '</p></div>';
      el.innerHTML = html; return;
    }
    var startDow = pd(first).getDay(), gridStart = addDays(first, -startDow), dim = new Date(y, mo, 0).getDate();
    var weeks = Math.ceil((startDow + dim) / 7);
    html += '<div class="card"><div class="cal-grid">' + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(function (x) { return '<div class="cal-dow">' + x.toUpperCase() + '</div>'; }).join('');
    for (var i = 0; i < weeks * 7; i++) {
      var d = addDays(gridStart, i), other = d.slice(0, 7) !== ym, wd = pd(d).getDay();
      var items = calDayItems(C, d), closed = items.some(function (x) { return x.k === 'closed' || x.k === 'ptoa'; });
      var cls = 'cal-cell' + (other ? ' other' : '') + (!other && (wd === 0 || wd === 6) ? ' we' : '') + (closed ? ' closed' : '') + (d === t ? ' today' : '') + (d === CALS.sel ? ' is-sel' : '') + calDdCls(items);   // v15
      html += '<button type="button" class="' + cls + '" data-act="cal-day" data-day="' + d + '" aria-label="' + esc(fShort(d)) + '"><span class="cal-num">' + (+d.slice(8, 10)) + '</span>' +
        (items.length ? '<span class="cal-dots">' + items.slice(0, 4).map(function (x) { return '<i class="cal-dot ' + calCls(x.k) + '"></i>'; }).join('') + '</span>' : '') +
        (items.length > 4 ? '<span class="cal-more">+' + (items.length - 4) + '</span>' : '') + '</button>';
    }
    html += '</div><div class="cal-legend">' +
      '<span><i class="cal-chip k-vac"></i>Vacation</span><span><i class="cal-chip k-sick"></i>Sick</span><span><i class="cal-chip k-wfh"></i>Work from home</span><span><i class="cal-chip k-comp"></i>Comp time</span>' +
      '<span><i class="cal-chip k-na"></i>Not Available (admin)</span><span><i class="cal-chip k-part"></i>In office part of the day</span>' +
      '<span><i class="cal-chip k-dd"></i>District Day</span><span><i class="cal-chip k-closed"></i>Office closed / PTOA</span><span><i class="cal-chip k-hol"></i>Holiday, workday</span></div></div>';
    var sel = CALS.sel, sItems = calDayItems(C, sel);
    html += '<div class="card cal-detail"><div class="card-head"><h2>' + esc(DOWL(sel)) + '</h2></div>' +
      (sItems.length ? sItems.map(function (x) { return '<div class="cal-line"><i class="cal-chip ' + calCls(x.k) + '"></i><div class="row-main"><div class="row-title">' + esc(x.title) + '</div><div class="row-sub">' + esc(x.sub) + '</div></div></div>'; }).join('')
        : '<p class="empty">' + (pd(sel).getDay() === 0 || pd(sel).getDay() === 6 ? 'Weekend.' : 'Nothing scheduled. Everyone in.') + '</p>') + '</div>';
    el.innerHTML = html;
  }
  function DOWL(d) { var x = pd(d); return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][x.getDay()] + ', ' + CAL_MON[x.getMonth()] + ' ' + x.getDate() + ', ' + x.getFullYear(); }


  /* ---------- v2: admin approvals (the server re-checks admin rights on every call) ---------- */
  function setBadge(n) {
    var tab = $('.tab[data-tab="off"]'); if (!tab) return;
    var b = $('.tabbadge', tab);
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('i'); b.className = 'tabbadge'; tab.appendChild(b); }
    b.textContent = n > 9 ? '9+' : String(n);
  }
  /* v10: coverage for administrators (the office script works it out; shown on Needs your decision and Approve) */
  function covDl(arr) { var a = arr.slice(0, 3).map(function (d) { return fShort(d.date); }).join('; '); return arr.length > 3 ? a + ' and ' + (arr.length - 3) + ' more' : a; }
  function covPhone(p) {
    var cov = p.cov || [], none = cov.filter(function (d) { return d.level === 'none'; }), part = cov.filter(function (d) { return d.level === 'partial'; }), h = '';
    if (none.length) {
      var who = {}; none.forEach(function (d) { (d.away || []).forEach(function (a) { who[a.name] = a.pol; }); });
      h += '<div class="warnbox cov-box"><b>Coverage:</b> approving leaves ' + (none[0].min > 1 ? 'fewer than ' + none[0].min + ' staff' : 'nobody') + ' in the office on ' + esc(covDl(none)) + '. Out: ' + esc(Object.keys(who).map(function (n) { return n + ' (' + who[n] + ')'; }).join(', ')) + '. You can still approve.</div>';
    }
    if (part.length) {
      var pp = {}; part.forEach(function (d) { (d.partial || []).forEach(function (x) { pp[x.name] = x.sched ? x.name + ' in office ' + fHM(x.from) + '–' + fHM(x.to) + ' only' + (x.outFrom ? ' (out ' + fHM(x.outFrom) + '–' + fHM(x.outTo) + ', ' + x.pol + ')' : '') + (x.gaps && x.gaps.length ? '; not covered: ' + x.gaps.join(', ') : '') : x.name + ' out ' + fHM(x.from) + '–' + fHM(x.to) + ' (' + x.pol + ')'; }); });   // v12
      var pa = {}; part.forEach(function (d) { (d.away || []).forEach(function (a) { pa[a.name] = a.name + ' (' + a.pol + ')'; }); });
      h += '<div class="warnbox part cov-box"><b>Partial coverage</b> on ' + esc(covDl(part)) + ': ' + esc(Object.keys(pp).map(function (k) { return pp[k]; }).join(', ')) + (Object.keys(pa).length ? '; out all day: ' + esc(Object.keys(pa).map(function (k) { return pa[k]; }).join(', ')) : '') + '.</div>';
    }
    var ov = p.overlap || [];
    if (ov.length) {
      h += '<div class="cov-list"><div class="cov-h">Others asked for the same days · oldest first</div>' + ov.map(function (q) {
        var stt = ST[q.status] || ['off', q.status];
        return '<div class="cov-row' + (q.self ? ' self' : '') + '"><div class="row-title">' + esc(q.name) + (q.first ? ' <span class="badge">Asked first</span>' : '') + (q.self ? ' <span class="badge off">This request</span>' : '') + '</div>' +
          '<div class="row-sub">' + esc(q.polName) + ' · ' + esc(reqWhen(q)) + ' · <span class="badge ' + stt[0] + '">' + esc(stt[1]) + '</span></div>' +
          '<div class="row-sub">Asked ' + esc(q.submitted ? stamp(q.submitted) : '—') + ' · ' + esc(dy(q.hist.days)) + ' off in ' + esc(q.hist.year) + ' · last contested day: ' + esc(q.hist.lastContested ? fShort(q.hist.lastContested) + ', ' + q.hist.lastContested.slice(0, 4) : 'none') + '</div></div>';
      }).join('') + '</div>';
    }
    return h;
  }
  function pendingCard(list) {
    var open = list.filter(function (p) { return p.canDecide; }).length;
    var h = '<div class="card decide-card"><div class="card-head"><h2>Needs your decision</h2>' + (open ? '<span class="badge pend">' + open + ' waiting</span>' : '') + '</div>';
    if (!list.length) return h + '<p class="empty">No requests are waiting.</p></div>';
    return h + '<ul class="rows">' + list.map(function (p) {
      var amt = p.mh != null ? hrsT(p.mh) : p.mode === 'custom' ? num(p.hours) + ' hr' : dy(p.days), when = reqWhen(p);   // v18
      var extra = [];
      if (p.leftMh != null) extra.push(hrsT(p.leftMh) + ' ' + p.polName.toLowerCase() + ' left now'); else if (p.left != null) extra.push(num(p.left) + ' ' + p.polName.toLowerCase() + ' left now');   // v18
      if (p.alsoOut && p.alsoOut.length) extra.push('Also out: ' + p.alsoOut.join(', '));
      return '<li class="pend-item"><div class="row-main"><div class="row-title">' + esc(p.name) + (p.mine ? ' <span class="muted" style="font-weight:500">(you)</span>' : '') + '</div>' +
        '<div class="row-sub">' + esc(p.polName) + ' · ' + esc(when) + ' · ' + esc(amt) + '</div>' +
        (p.reason ? '<div class="row-sub">“' + esc(p.reason) + '”</div>' : '') + attHtml(p) +
        (extra.length ? '<div class="row-sub">' + esc(extra.join(' · ')) + '</div>' : '') +
        (p.canDecide ? covPhone(p) : '') +
        (p.canDecide ? '<div class="decide-btns"><button type="button" class="btn small primary" data-act="decide" data-kind="approve" data-id="' + esc(p.id) + '"' + (S.offline ? ' disabled' : '') + '>Approve</button><button type="button" class="btn small warn" data-act="decide" data-kind="reject" data-id="' + esc(p.id) + '"' + (S.offline ? ' disabled' : '') + '>Reject</button></div>'
          : '<div class="row-sub"><i>Another admin needs to approve your own request.</i></div>') + '</div></li>';
    }).join('') + '</ul></div>';
  }
  function openDecide(id, kind) {
    var p = (((S.to || {}).pending) || []).filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var ok = kind === 'approve';
    var amt = p.mh != null ? hrsT(p.mh) : p.mode === 'custom' ? num(p.hours) + ' hr' : dy(p.days);   // v18
    openSheet(ok ? 'Approve request' : 'Reject request',
      '<div class="card"><div class="row-title">' + esc(p.name) + '</div><div class="row-sub">' + esc(p.polName) + ' · ' + esc(reqWhen(p)) + ' · ' + esc(amt) + '</div>' + (p.reason ? '<div class="row-sub">“' + esc(p.reason) + '”</div>' : '') + attHtml(p) + (ok ? covPhone(p) : '') + '</div>' +
      '<div class="f"><label for="dc-note">Note to ' + esc(firstName(p.name) || 'them') + ' (optional)</label><textarea id="dc-note" maxlength="2000" placeholder="' + (ok ? 'e.g. Enjoy!' : 'e.g. Need coverage that day') + '"></textarea></div>' +
      '<p class="muted" style="margin:0;font-size:13px">Office Hub’s usual Time Off emails and calendar updates apply, the same as deciding on Trello.</p><p class="form-error" id="dc-err" role="alert"></p>' +
      '<button type="button" class="btn ' + (ok ? 'primary' : 'warn') + ' block" id="dc-go">' + (ok ? 'Approve' : 'Reject') + '</button><button type="button" class="btn block" data-close-sheet>Cancel</button>');
    $('#dc-go').addEventListener('click', function () {
      var note = $('#dc-note').value.trim();                    // v6: shows right away, saves in the background
      closeSheet();
      if (S.to && S.to.pending) S.to.pending = S.to.pending.filter(function (x) { return x.id !== id; });
      A.ls('cache.to', S.to); renderAll(); appBadge(localBadge());
      toast(ok ? 'Approved.' : 'Rejected.');
      saveLater({ a: 'to.decide', id: id, kind: kind, note: note }, (ok ? 'approval for ' : 'rejection for ') + (firstName(p.name) || 'the request'), function (j) {
        var m = (j && j.mail) || {};
        if (m.error) toast((ok ? 'Approved' : 'Rejected') + ', but the email could not be sent (' + m.error + ').', true);
        else if (m.missing && m.missing.length) toast('No email on file for ' + m.missing.join(', ') + '.');
      });
    });
  }

  /* ---------- post or edit an announcement (same fields as the Hub's form; v5 adds Email / Phone / acknowledgment / pin) ---------- */
  var annCid = '';
  function annFormHtml(a) {
    var v5 = !!(S.hub && S.hub.week), isEdit = !!a;
    return '<form class="req" id="an-form" novalidate>' +
      '<div class="f"><label for="an-title">Title</label><input id="an-title" type="text" maxlength="80" placeholder="e.g. Office closed Friday" autocomplete="off"></div>' +
      '<div class="f"><label for="an-msg">Message <span class="opt" id="an-count">0 / 400</span></label><textarea id="an-msg" maxlength="400" rows="5" placeholder="What should staff know?"></textarea></div>' +
      '<div class="f"><label for="an-url">Link <span class="opt">(optional, shown as “Click here”)</span></label><input id="an-url" type="text" maxlength="300" inputmode="url" autocapitalize="none" placeholder="https://…"></div>' +
      (isEdit ? '' : '<details class="office-link" id="an-sched"><summary>Schedule for later (optional)</summary><div class="f2" style="margin-top:8px"><div class="f"><label for="an-date">Date</label><input id="an-date" type="date"></div><div class="f"><label for="an-time">Time</label><input id="an-time" type="time"></div></div>' +
      '<p class="muted" style="font-size:12.5px;margin:6px 0 0">Times are US Central (Wisconsin). Staff won’t see it, and nothing is sent, until then.</p></details>') +
      (v5
        ? '<div class="chk-group"><div class="push-sub">' + (isEdit ? 'Let staff know about this change' : 'Let staff know') + '</div>' +
          '<label class="chk"><input type="checkbox" id="an-email"' + (isEdit ? '' : ' checked') + '><span>Email <span class="opt">(the usual announcement email)</span></span></label>' +
          '<label class="chk"><input type="checkbox" id="an-push"' + (isEdit ? '' : ' checked') + '><span>Phone notification <span class="opt">(Office Hub app)</span></span></label>' +
          '<div class="push-sub" style="margin-top:6px">Options</div>' +
          '<label class="chk"><input type="checkbox" id="an-ack"><span>Require acknowledgment <span class="opt">(staff tap “I’ve read this”)</span></span></label>' +
          '<label class="chk"><input type="checkbox" id="an-pin"><span>Pin to the top <span class="opt">(replaces any other pinned one)</span></span></label>' +
          '<label class="chk"><input type="checkbox" id="an-urgent"><span>Urgent <span class="opt">(phone notification marked URGENT; off unless ticked)</span></span></label></div>'
        : '<label class="chk"><input type="checkbox" id="an-notify" checked><span>Notify office <span class="opt">(sends the usual announcement email)</span></span></label>') +
      '<p class="form-error" id="an-err" role="alert"></p><button type="submit" class="btn primary block">Review</button>' +
      (isEdit ? '<button type="button" class="btn warn block" id="an-del">Delete announcement</button>' : '') + '</form>';
  }
  function annFill(v) {
    $('#an-title').value = v.title || ''; $('#an-msg').value = v.message || ''; $('#an-url').value = v.url || '';
    if ($('#an-date')) { $('#an-date').value = v.date || ''; $('#an-time').value = v.time || ''; if (v.date) $('#an-sched').open = true; }
    if ($('#an-email')) { $('#an-email').checked = !!v.email; $('#an-push').checked = !!v.push; $('#an-ack').checked = !!v.ack; $('#an-pin').checked = !!v.pin; }
    if ($('#an-urgent')) $('#an-urgent').checked = !!v.urgent;
    if ($('#an-notify')) $('#an-notify').checked = v.notify !== false;
  }
  function annWire(editId) {
    var m = $('#an-msg'), cnt = function () { $('#an-count').textContent = m.value.length + ' / 400'; };
    m.addEventListener('input', cnt); cnt();
    $('#an-form').addEventListener('submit', function (ev) { ev.preventDefault(); reviewAnnounce(editId); });
    if ($('#an-del')) $('#an-del').addEventListener('click', function () { deleteAnnounce(editId); });
  }
  function openAnnounce(editId) {
    var a = editId ? findAnn(editId) : null;
    if (editId && !a) return;
    annCid = Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'a').padEnd(8, 'a');
    openSheet(a ? 'Edit announcement' : 'Post announcement', annFormHtml(a));
    if (a) annFill({ title: a.title, message: a.message, url: a.url, email: false, push: false, ack: a.ackReq, pin: a.pinned, urgent: !!a.urgent });
    annWire(editId);
  }
  function reviewAnnounce(editId) {
    var isEdit = !!editId, a = isEdit ? findAnn(editId) : null, v5 = !!$('#an-email');
    var v = { title: $('#an-title').value.trim(), message: $('#an-msg').value.trim(), url: $('#an-url').value.trim(), date: $('#an-date') ? $('#an-date').value : '', time: $('#an-time') ? $('#an-time').value : '' };
    if (v5) { v.email = $('#an-email').checked; v.push = $('#an-push').checked; v.ack = $('#an-ack').checked; v.pin = $('#an-pin').checked; v.urgent = !!($('#an-urgent') && $('#an-urgent').checked); }
    else v.notify = $('#an-notify').checked;
    var err = $('#an-err');
    if (!v.title) { err.textContent = MSG.NEED_TITLE; return; }
    if (!v.message) { err.textContent = MSG.NEED_MESSAGE; return; }
    if ((v.date && !v.time) || (!v.date && v.time)) { err.textContent = MSG.NEED_BOTH; return; }
    var when = v.date ? fShort(v.date) + ' at ' + fHM(v.time) : '';
    var tell = v5 ? (v.email && v.push ? 'an email and a phone notification' : v.email ? 'an email' : v.push ? 'a phone notification' : '') : (v.notify ? 'an email' : '');
    var lines = [];
    if (isEdit) lines.push('Saves your changes now.' + (tell ? ' Staff get <b>' + tell + '</b> that it was updated.' : ' No email or notification.'));
    else if (when) lines.push('Goes live ' + esc(when) + ' (Central).' + (tell ? ' Staff get ' + tell + ' then.' : ' No email or notification.'));
    else lines.push('Posts to Office Hub right now.' + (tell ? ' Staff get <b>' + tell + '</b>.' : ' No email or notification.'));
    if (v5 && v.ack) lines.push(isEdit && a && a.ackReq && (a.title !== v.title || a.message !== v.message || (a.url || '') !== v.url) ? 'Because the words changed, staff will be asked to confirm again.' : 'Staff will be asked to tap “I’ve read this”.');
    if (v5 && v.pin) lines.push('Pinned to the top.');
    var body = $('#sheet-body');
    $('#sheet-title').textContent = isEdit ? 'Save changes?' : when ? 'Schedule announcement?' : 'Post announcement?';
    body.innerHTML = '<div class="card"><div class="row-title">' + esc(v.title) + '</div><p class="ann-msg">' + esc(v.message) + '</p>' + (v.url ? '<div class="row-sub">' + esc(v.url) + '</div>' : '') + '</div>' +
      '<p class="summary">' + lines.join(' ') + '</p>' +
      '<p class="form-error" id="an-err2" role="alert"></p><button type="button" class="btn primary block" id="an-go">' + (isEdit ? 'Save changes' : when ? 'Schedule' : 'Post now') + '</button><button type="button" class="btn block" id="an-back">Back</button>';
    $('#an-back').addEventListener('click', function () {
      body.innerHTML = annFormHtml(a); $('#sheet-title').textContent = isEdit ? 'Edit announcement' : 'Post announcement';
      annFill(v); annWire(editId);
    });
    $('#an-go').addEventListener('click', function () {
      var req = { a: isEdit ? 'ann.edit' : 'ann.post', title: v.title, message: v.message, url: v.url, cid: annCid };
      if (isEdit) req.id = editId; else { req.date = v.date; req.time = v.time; }
      if (v5) { req.email = v.email; req.push = v.push; req.ack = v.ack; req.pin = v.pin; req.notify = v.email; req.urgent = !!v.urgent; } else req.notify = v.notify;
      closeSheet();                                            // v6: shows right away, saves in the background
      annLocal(req, isEdit, !!when);
      toast(isEdit ? 'Changes saved.' : when ? 'Announcement scheduled.' : 'Announcement posted.');
      saveLater(req, isEdit ? 'your changes to “' + v.title + '”' : (when ? 'scheduled' : 'new') + ' announcement “' + v.title + '”', function (j) {
        if (j && j.mailError) toast('Saved, but the email step reported a problem (' + j.mailError + '); check Office Hub.', true);
      });
    });
  }
  function deleteAnnounce(id) {
    var a = findAnn(id); if (!a) return;
    openSheet('Delete announcement?', '<div class="card"><div class="row-title">' + esc(a.title) + '</div></div><p class="summary warn">This removes it from Office Hub for everyone, the same as Delete in Office Hub on a computer. No email or notification is sent.</p>' +
      '<p class="form-error" id="ad-err" role="alert"></p><button type="button" class="btn warn block" id="ad-go">Delete</button><button type="button" class="btn block" data-close-sheet>Keep it</button>');
    $('#ad-go').addEventListener('click', function () {
      closeSheet();                                            // v6: shows right away, saves in the background
      if (S.hub && S.hub.announcements) S.hub.announcements = S.hub.announcements.filter(function (x) { return x.id !== id; });
      A.ls('cache.hub', S.hub); renderAll(); appBadge(localBadge()); toast('Announcement deleted.');
      saveLater({ a: 'ann.delete', id: id }, 'deleting “' + a.title + '”', null);
    });
  }

  /* ---------- v5: Home Screen badge, read receipts, "I've read this" ---------- */
  function appBadge(n) {
    try {
      if (!('setAppBadge' in navigator)) return;
      if (n > 0) navigator.setAppBadge(Math.min(99, n)); else if (navigator.clearAppBadge) navigator.clearAppBadge(); else navigator.setAppBadge(0);
    } catch (e) {}
  }
  function localBadge() {
    var h = S.hub || {}, n = 0;
    (h.announcements || []).forEach(function (a) { if (!a.read || (a.ackReq && !a.acked)) n++; });
    if (h.canPost) n += (((S.to || {}).pending) || []).filter(function (p) { return !p.mine; }).length;
    return n;
  }
  function findAnn(id) { return (((S.hub || {}).announcements) || []).filter(function (a) { return a.id === id; })[0] || null; }
  function findDoc(id) { return (((S.hub || {}).documents) || []).filter(function (d) { return d.id === id; })[0] || null; }
  var readSent = {};
  function markRead() {
    if (S.tab !== 'hub' || document.hidden || S.offline || !A.getSession() || $('#scr-main').hidden || !S.hub || !S.hub.week) return;   // only with a v5 office server
    var ids = (S.hub.announcements || []).slice(0, 6).filter(function (a) { return !a.read && !readSent[a.id]; }).map(function (a) { return a.id; });
    if (!ids.length) return;
    ids.forEach(function (id) { readSent[id] = 1; });
    A.call({ a: 'ann.read', ids: ids }).then(function () {
      (S.hub.announcements || []).forEach(function (a) { if (ids.indexOf(a.id) >= 0) a.read = true; });
      A.ls('cache.hub', S.hub); appBadge(localBadge());
    }, function () { ids.forEach(function (id) { delete readSent[id]; }); });
  }
  function ackAnn(id, btn) {                                    // v6: shows right away, saves in the background
    var a = findAnn(id); if (!a) return;
    a.acked = true; a.reack = false; a.read = true; a.ackedAt = new Date().toISOString();
    A.ls('cache.hub', S.hub); renderHub(); appBadge(localBadge()); toast('Thanks. Your confirmation was saved.');
    saveLater({ a: 'ann.ack', id: id }, '“I’ve read this” for “' + a.title + '”', null);
  }
  function annLocal(req, isEdit, scheduled) {                   // v6: the announcement list as it will be once saved
    var h = S.hub; if (!h || scheduled) return;
    var list = h.announcements = h.announcements || [], a;
    if (isEdit) { a = findAnn(req.id); if (!a) return; a.title = req.title; a.message = req.message; a.url = req.url; if (req.ack != null) a.ackReq = !!req.ack; }
    else {
      var me = S.me || A.ls('me') || {};
      a = { id: req.cid, title: req.title, message: req.message, url: req.url, date: today(), created: new Date().toISOString(), author: me.name || '', read: true, v: 1, ackReq: !!req.ack, acked: false, canEdit: true };
      list.unshift(a);
    }
    if (req.pin === true) { list.forEach(function (x) { x.pinned = x === a; }); h.pin = a.id; }
    else if (req.pin === false && a.pinned) { a.pinned = false; h.pin = ''; }
    list.sort(function (x, y) { return (y.pinned ? 1 : 0) - (x.pinned ? 1 : 0); });
    A.ls('cache.hub', h); renderAll(); appBadge(localBadge());
  }
  function annRowHtml(a, i) {
    var long = (a.message || '').length > 160, open = S.annOpen[a.id];
    var when = a.created ? stamp(a.created.length > 10 ? a.created : a.created + 'T18:00:00Z').replace(/, \d.*$/, '') : '';
    var side = a.pinned ? '<span class="badge pin">Pinned</span>' : ((a.read === false || (a.read == null && i === 0)) ? '<span class="badge">New</span>' : '');
    var h = '<li class="ann-row' + (a.pinned ? ' is-pinned' : '') + '" data-ann="' + esc(a.id) + '"><div class="row-main"><div class="row-title">' + esc(a.title) + '</div><div class="row-sub">' + esc([a.author, when].filter(Boolean).join(' · ')) + '</div>' +
      (a.message ? '<p class="ann-msg">' + esc(long && !open ? a.message.slice(0, 150) + '…' : a.message) + '</p>' + (long ? '<button type="button" class="ann-more" data-act="ann" data-id="' + esc(a.id) + '">' + (open ? 'Show less' : 'Read more') + '</button>' : '') : '') +
      (a.url ? '<div style="margin-top:6px"><button type="button" class="doc-open" data-act="open-doc" data-title="' + esc(a.title) + '" data-url="' + esc(a.url) + '">Open link ›</button></div>' : '');
    if (a.ackReq) {
      if (a.acked) h += '<div class="ack-done">✓ You confirmed you read this' + (a.ackedAt ? ' · ' + esc(stamp(a.ackedAt)) : '') + '</div>';
      else h += '<div class="ack-box">' + (a.reack ? '<p>This announcement was updated. Please read it again.</p>' : '<p>Please confirm you have read this.</p>') +
        '<button type="button" class="btn small primary" data-act="ann-ack" data-id="' + esc(a.id) + '"' + (S.offline ? ' disabled' : '') + '>I’ve read this</button></div>';
    }
    if (a.stats) h += '<div class="ann-stats">Opened by ' + a.stats.read + ' of ' + a.stats.of + (a.stats.acked != null ? ' · Confirmed ' + a.stats.acked + ' of ' + a.stats.of : '') + '</div>';
    if (a.canEdit) h += '<div class="ann-admin"><button type="button" class="link-btn" data-act="ann-edit" data-id="' + esc(a.id) + '"' + (S.offline ? ' disabled' : '') + '>Edit</button></div>';
    return h + '</div>' + (side ? '<div class="row-side">' + side + '</div>' : '') + '</li>';
  }
  function weekHtml(h) {
    var w = h.week; if (!w) return '';
    var days = w.days || [];
    return '<div class="card week-card"><div class="card-head"><h2>' + esc(w.title || 'This week') + '</h2></div>' + (days.length ? '<ul class="rows week">' + days.map(function (d) {
      return '<li><div class="row-main"><div class="row-title">' + esc(d.label) + '</div>' + (d.items || []).map(function (it) { return '<div class="week-line k-' + esc(it.kind) + '">' + esc(it.text) + '</div>'; }).join('') + '</div></li>';
    }).join('') + '</ul>' : '<p class="empty">Everyone in ' + (w.title === 'Next week' ? 'next week' : 'this week') + '.</p>') + '</div>';
  }
  function ddListHtml() {
    var list = ((S.hub || {}).districtDays) || [];
    if (!list.length) return '';
    return '<div class="card"><div class="card-head"><h2>District Days</h2><span class="muted" style="font-size:12.5px">from Office Hub</span></div><ul class="rows">' + list.slice(0, 8).map(function (d) {
      return '<li><div class="row-main"><div class="row-title">' + esc(d.name || 'District Day') + '</div><div class="row-sub">' + esc(fRange(d.date, d.end || d.date)) + (d.note ? ' · ' + esc(d.note) : '') + '</div></div><div class="row-side">' + (d.date <= today() && (d.end || d.date) >= today() ? '<span class="badge">Today</span>' : '') + '</div></li>';
    }).join('') + '</ul></div>';
  }

  /* ---------- v5: Apple Maps route with every stop (unified Maps link; never Google) ---------- */
  function appleRoute(M) {
    var ll = function (o) { return o.lat + ',' + o.lon; };
    var stops = M.items.filter(function (it) { return (it.k === 'meeting' || it.k === 'charge' || it.k === 'break') && it.lat != null && it.lon != null; });
    var u = 'https://maps.apple.com/directions?source=' + routePt(M.start) + '&destination=' + routePt(M.end);
    stops.forEach(function (s) { u += '&waypoint=' + ll(s); });
    return u + '&mode=driving';
  }

  /* ---------- v5: signatures (finger-drawn) ---------- */
  function sigPad(canvas) {
    var ctx = canvas.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1), drawn = false, last = null, box = null;
    function size() {
      var r = canvas.getBoundingClientRect(); canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b1f3a'; ctx.lineWidth = 2.6;
    }
    size();
    function pt(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function grow(p) { if (!box) box = { a: p.x, b: p.y, c: p.x, d: p.y }; box.a = Math.min(box.a, p.x); box.b = Math.min(box.b, p.y); box.c = Math.max(box.c, p.x); box.d = Math.max(box.d, p.y); }
    canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (x) {} last = pt(e); grow(last); ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, 7); ctx.fillStyle = '#0b1f3a'; ctx.fill(); drawn = true; canvas.dispatchEvent(new Event('sigchange')); });
    canvas.addEventListener('pointermove', function (e) {
      if (!last) return; e.preventDefault(); var p = pt(e), mid = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };
      ctx.beginPath(); ctx.moveTo(last.mx || last.x, last.my || last.y); ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y); ctx.stroke();
      p.mx = mid.x; p.my = mid.y; last = p; grow(p);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { canvas.addEventListener(n, function () { if (last) { last = null; canvas.dispatchEvent(new Event('sigchange')); } }); });
    return {
      empty: function () { return !drawn || !box || (box.c - box.a < 12 && box.d - box.b < 12); },
      clear: function () { ctx.clearRect(0, 0, canvas.width, canvas.height); drawn = false; box = null; canvas.dispatchEvent(new Event('sigchange')); },
      png: function () {   // cropped to the ink, transparent background
        var pad = 8, x = Math.max(0, (box.a - pad) * dpr), y = Math.max(0, (box.b - pad) * dpr), w = Math.min(canvas.width - x, (box.c - box.a + pad * 2) * dpr), h = Math.min(canvas.height - y, (box.d - box.b + pad * 2) * dpr);
        var out = document.createElement('canvas'); out.width = Math.round(w); out.height = Math.round(h);
        out.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, out.width, out.height);
        return out.toDataURL('image/png');
      }
    };
  }
  function openSign(id) {
    var d = findDoc(id), me = S.me || A.ls('me') || {}; if (!d) return;
    var printed = String(me.name || '').replace(/^(Rep\.|Sen\.)\s+/i, '');
    openSheet('Sign document',
      '<div class="card"><div class="row-title">' + esc(d.title) + '</div><div class="row-sub">' + esc(d.version > 1 ? 'Version ' + d.version + ' · updated, please sign again' : (d.category || 'Document')) + '</div>' +
      (d.url ? '<div style="margin-top:8px"><button type="button" class="btn small" data-act="open-doc" data-title="' + esc(d.title) + '" data-url="' + esc(d.url) + '" data-preview="' + esc(d.preview || '') + '">Read the document</button></div>' : '') + '</div>' +
      '<p class="summary">I have received, read, and understand this document.</p>' +
      '<div class="f"><label for="sg-name">Printed name</label><input id="sg-name" type="text" maxlength="60" autocomplete="name" value="' + esc(printed) + '"></div>' +
      '<div class="f"><span class="lab">Sign with your finger</span><div class="sig-pad"><canvas id="sg-pad" aria-label="Signature pad"></canvas><span class="sig-x" aria-hidden="true">✕</span><span class="sig-line" aria-hidden="true"></span><span class="sig-hint" id="sg-hint">Sign here</span></div>' +
      '<div class="sig-actions"><button type="button" class="btn small" id="sg-clear">Clear</button></div></div>' +
      '<p class="muted" style="margin:0;font-size:12.5px">Your signature, printed name, date and time are saved with this version of the document, and a signed copy is kept by the office. You will be asked to sign again only if the office changes the document.</p>' +
      '<p class="form-error" id="sg-err" role="alert"></p><button type="button" class="btn primary block" id="sg-go"' + (S.offline ? ' disabled' : '') + '>Submit signature</button><button type="button" class="btn block" data-close-sheet>Cancel</button>');
    var pad = sigPad($('#sg-pad'));
    $('#sg-pad').addEventListener('sigchange', function () { $('#sg-hint').hidden = !pad.empty(); });
    $('#sg-clear').addEventListener('click', function () { pad.clear(); });
    $('#sg-go').addEventListener('click', function () {
      var name = $('#sg-name').value.trim().replace(/\s+/g, ' '), err = $('#sg-err');
      if (name.length < 3) { err.textContent = 'Please type your full name.'; return; }
      if (pad.empty()) { err.textContent = 'Please sign in the box.'; return; }
      var b = $('#sg-go'); b.disabled = true; b.textContent = 'Saving your signature…'; err.textContent = '';
      A.call({ a: 'doc.sign', docId: id, name: name, image: pad.png(), v: d.version || 1 }, { timeout: 60000 }).then(function (j) {
        closeSheet(); d.needsSign = false; A.ls('cache.hub', S.hub); renderHub();
        toast(j.already ? 'You already signed this version.' : 'Signed. Thank you. Your signed copy is under Documents.'); return refresh(false);
      }, function (e) {
        b.disabled = false; b.textContent = 'Submit signature';
        err.textContent = e.code === 'DOC_CHANGED' ? 'This document was just updated. Close this, refresh, and read the new version first.' : e.code === 'NEED_SIGNATURE' ? 'Please sign in the box.' : e.code === 'NOT_REQUIRED' ? 'You are not asked to sign this document.' : msg(e);
      });
    });
  }
  function viewSigned(docId, v, title) {
    toast('Opening your signed copy…');
    A.call({ a: 'doc.file', docId: docId, v: v, kind: 'pdf', full: 1 }, { timeout: 45000 }).then(function (j) {
      var bin = atob(j.b64), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var blob = new Blob([arr], { type: j.type === 'text/html' ? 'text/html' : 'application/pdf' }), url = URL.createObjectURL(blob);   // v27: a signed record page (Cloudflare signing) is text/html
      if (j.type === 'text/html') {   // a record page: smaller margins, so it fits the phone. The stored copy is not changed
        var page = new TextDecoder().decode(arr).replace('</head>', '<style>body{margin:24px 16px!important}div{max-width:100%}</style></head>');
        openDoc('Signed: ' + title, '', URL.createObjectURL(new Blob([page], { type: 'text/html' })));
      } else {
        openDoc('Signed: ' + title, '', '', arr);   // v28.6: the whole document, then the signature page, drawn to fit the screen
        if (/^Signature page - /.test(j.name || '')) toast('Only the signature page could be opened.');
      }
      var drive = $('#doc-drive');
      drive.textContent = 'Save or share'; drive.removeAttribute('href');
      drive.onclick = function (ev) {
        ev.preventDefault();
        try { var f = new File([blob], j.name || (blob.type === 'text/html' ? 'Signed record.html' : 'Signed copy.pdf'), { type: blob.type }); if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: title }).catch(function () {}); return; } } catch (e) {}
        window.open(url, '_blank');
      };
    }, function (e) { var c = e && e.code; toast(c === 'NOT_AVAILABLE' || c === 'FILE_MISSING' || c === 'NOT_FOUND' ? 'This signed copy is no longer stored, so it can’t be opened.' : msg(e), true); });   // v28.3: older test signings whose files were deleted
  }

  /* ---------- v5: Face ID (a passkey on this phone; the office server checks it) ---------- */
  function b64uBytes(s) { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  function bytesB64u(buf) { var a = new Uint8Array(buf), s = ''; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  var FID_OK = null;
  function faceIdSupported() {
    if (FID_OK != null) return Promise.resolve(FID_OK);
    try {
      if (!window.PublicKeyCredential || !navigator.credentials || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) return Promise.resolve(FID_OK = false);
      return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(function (v) { return (FID_OK = !!v); }, function () { return (FID_OK = false); });
    } catch (e) { return Promise.resolve(FID_OK = false); }
  }
  function faceIdOn() {
    return A.call({ a: 'wa.regstart' }).then(function (st) {
      return navigator.credentials.create({ publicKey: {
        challenge: b64uBytes(st.challenge), rp: { id: st.rpId, name: 'Office Hub' },
        user: { id: b64uBytes(st.user.id), name: st.user.name, displayName: st.user.name },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
        timeout: 60000, attestation: 'none' } });
    }).then(function (cred) {
      if (!cred) throw A.err('FACE_ID_CANCELLED');
      return A.call({ a: 'wa.register', cdj: bytesB64u(cred.response.clientDataJSON), ao: bytesB64u(cred.response.attestationObject) });
    }).then(function (j) { A.ls('faceid', { on: true, id: j.credId }); if (j.next && j.next.c) A.ls('fidnext', j.next); return j; }, function (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'AbortError')) throw A.err('FACE_ID_CANCELLED');
      if (e && e.name && !e.code) throw A.err('FACE_ID_FAILED');
      throw e;
    });
  }
  function faceIdOff() { A.ls('faceid', null); A.ls('fidnext', null); return A.call({ a: 'wa.off' }).then(null, function () {}); }
  function faceIdUnlock() {
    var tok = A.ls('token');
    return A.call({ a: 'wa.challenge', token: tok }, { noAuth: true }).then(function (c) {
      return navigator.credentials.get({ publicKey: { challenge: b64uBytes(c.challenge), rpId: c.rpId, allowCredentials: [{ type: 'public-key', id: b64uBytes(c.credId), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } }).then(function (as) {
        return A.call({ a: 'wa.unlock', token: tok, credId: bytesB64u(as.rawId), cdj: bytesB64u(as.response.clientDataJSON), ad: bytesB64u(as.response.authenticatorData), sig: bytesB64u(as.response.signature) }, { noAuth: true });
      });
    }, function (e) {
      if (e && (e.code === 'OFFLINE' || e.code === 'TIMEOUT')) {          // no connection: Face ID opens the saved copy, like the PIN does offline
        var f = A.ls('faceid') || {}, ch = new Uint8Array(32); crypto.getRandomValues(ch);
        return navigator.credentials.get({ publicKey: { challenge: ch, rpId: location.hostname, allowCredentials: f.id ? [{ type: 'public-key', id: b64uBytes(f.id), transports: ['internal'] }] : [], userVerification: 'required', timeout: 60000 } }).then(function () { return { offline: true }; });
      }
      if (e && e.code === 'NO_FACE_ID') A.ls('faceid', null);
      throw e;
    }).then(function (j) {
      if (j.offline) return j;
      A.ls('me', j.me); A.setSession(j.s, j.exp, j.keep); if (j.next && j.next.c) A.ls('fidnext', j.next); return j;
    });
  }
  /* v8: quick Face ID. After each unlock the office hands this phone its next one-time check. Opening the app starts
     Face ID with it at once (no wait for the office first). When Face ID passes on the phone, the saved copy shows right
     away while one trip to the office checks the answer (same checks as before) and brings the latest data back. */
  function fidNext() { var n = A.ls('fidnext'); return n && n.c && n.credId && n.exp > Date.now() + 60000 ? n : null; }
  function fidSigned(j) { A.ls('me', j.me); A.setSession(j.s, j.exp, j.keep); if (j.next && j.next.c) A.ls('fidnext', j.next); S.me = j.me; }
  function fastUnlock(pay) {
    pay.sync = 1; pay.dd = needDd() ? 1 : 0;
    var dd = pay.dd; S.lastTry = Date.now();
    var p = A.call(pay, { noAuth: true, noRetry: true }).then(function (j) { fidSigned(j); return j; });
    S.fidP = p; A.setPending(p);
    return p.then(function (j) {
      if (S.fidP === p) S.fidP = null;
      if (j.sync && j.sync.ok) { syncDone(j.sync, dd); return; }
      return refresh(true);
    }, function (e) {
      if (S.fidP !== p) return;
      S.fidP = null; fidFail(e, pay);
    });
  }
  function fidFail(e, pay) {
    var c = e && e.code;
    if (c === 'OFFLINE' || c === 'TIMEOUT' || c === 'NO_ADDON') {      // no connection: keep the saved copy (like Face ID offline) and send the answer later
      S.fidPay = { a: 'wa.fast', token: pay.token, credId: pay.credId, cdj: pay.cdj, ad: pay.ad, sig: pay.sig };
      S.netFails = 2; S.offline = true; offlineBar(); renderAll(); reconnectSoon(); return;
    }
    if (c === 'REVOKED') { A.forget(); showPair(MSG.REVOKED); return; }
    if (c === 'NO_FACE_ID') { A.ls('faceid', null); A.ls('fidnext', null); showLock('Face ID is off for this phone. Use your PIN.'); return; }
    if (c === 'EXPIRED') { showLock('', true); return; }        // the saved check was already used: Face ID again, the v6 way
    showLock('Face ID didn’t work this time. Use your PIN.');
  }
  function lockFaceIdFast(n, auto) {
    var f = A.ls('faceid'), btn = $('#lock-faceid'), tok = A.ls('token');
    lockBusy = true; if (btn) btn.disabled = true; $('#lock-err').textContent = '';
    var g;
    try {
      g = navigator.credentials.get({ publicKey: { challenge: b64uBytes(n.c), rpId: n.rpId || location.hostname, allowCredentials: [{ type: 'public-key', id: b64uBytes(n.credId || f.id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
    } catch (e0) { g = Promise.reject(e0); }
    g.then(function (as) {
      lockBusy = false; if (btn) btn.disabled = false;
      A.ls('fidnext', null);                                     // used: never sent twice
      var pay = { a: 'wa.fast', token: tok, credId: bytesB64u(as.rawId), cdj: bytesB64u(as.response.clientDataJSON), ad: bytesB64u(as.response.authenticatorData), sig: bytesB64u(as.response.signature) };
      S.offline = false; S.me = A.ls('me');
      enterMain(!S.loadedOnce, pay);
    }, function (e) {
      lockBusy = false; if (btn) btn.disabled = false;
      if (auto && e && e.name === 'NotAllowedError') { $('#lock-err').textContent = ''; return; }   // iPhone wants a tap first: the Face ID button is ready
      $('#lock-err').textContent = e && e.name === 'NotAllowedError' ? '' : 'Face ID didn’t work this time. Use your PIN.';
    });
  }
  function lockFaceId(auto) {
    var f = A.ls('faceid'), btn = $('#lock-faceid'); if (!f || !f.on || lockBusy) return;
    var n = fidNext(); if (n && A.ls('token') && A.url()) { lockFaceIdFast(n, auto); return; }   // v8
    lockBusy = true; if (btn) btn.disabled = true; $('#lock-err').textContent = '';
    faceIdUnlock().then(function (j) {
      lockBusy = false; if (btn) btn.disabled = false;
      if (j.offline) { S.offline = true; S.me = A.ls('me'); enterMain(false); return; }
      S.me = j.me; S.offline = false; enterMain(!S.loadedOnce);
    }, function (e) {
      lockBusy = false; if (btn) btn.disabled = false;
      if (e && e.code === 'REVOKED') { A.forget(); showPair(MSG.REVOKED); return; }
      if (!A.ls('faceid')) { if (btn) btn.hidden = true; }
      if (!auto || (e && e.code && e.code !== 'FACE_ID_CANCELLED')) $('#lock-err').textContent = e && e.name === 'NotAllowedError' ? '' : 'Face ID didn’t work this time. Use your PIN.';
    });
  }
  function faceIdRender() {
    var box = $('#fid-body'); if (!box) return;
    faceIdSupported().then(function (ok) {
      if (!ok) { box.innerHTML = '<p class="push-note">This phone can’t use Face ID for Office Hub. Your PIN works as always.</p>'; return; }
      var on = !!(A.ls('faceid') || {}).on;
      box.innerHTML = on
        ? '<div class="push-state"><span class="push-dot" aria-hidden="true"></span><b>Face ID is on</b></div><p class="push-note">Office Hub opens with your face. Your PIN still works if Face ID doesn’t.</p><div class="push-row"><button type="button" class="btn small" data-act="fid-off">Turn off</button></div>'
        : '<p class="push-note">Open Office Hub with Face ID instead of typing your PIN. Your PIN still works.</p><button type="button" class="btn primary block" data-act="fid-on"' + (S.offline ? ' disabled' : '') + '>Turn on Face ID</button>';
    });
  }
  function fidOnTap(btn, after) {
    if (btn) { btn.disabled = true; btn.textContent = 'Waiting for Face ID…'; }
    faceIdOn().then(function () { toast('Face ID is on.'); if (after) after(true); faceIdRender(); }, function (e) {
      if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || 'Turn on Face ID'; }
      if (e.code !== 'FACE_ID_CANCELLED') toast(e.code === 'NOT_SUPPORTED' ? 'The office server needs the v5 Phone Addon for Face ID.' : msg(e), true);
      if (after) after(false);
    });
  }

  /* ---------- v5: welcome (once, after pairing or after this update) ---------- */
  function maybeWelcome() {
    if (A.ls('welcomed') || $('#scr-main').hidden || !$('#sheet-wrap').hidden || !$('#doc-wrap').hidden || S.offline) return;
    if (!S.hub || !S.hub.week) return;                                     // only once the office server is on v5
    faceIdSupported().then(function (fid) {
      if (A.ls('welcomed') || !$('#sheet-wrap').hidden) return;
      var sup = pushSupport(), me = S.me || A.ls('me') || {};
      var rows = '';
      if (fid) rows += '<div class="wel-row"><div class="wel-ic" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 9.5v1M15 9.5v1M12 9v4h-1M9.5 15.5c1.4 1 3.6 1 5 0"/></svg></div><div class="wel-main"><b>Face ID</b><span>Open Office Hub with your face instead of the PIN.</span></div><button type="button" class="btn small primary" data-act="wel-fid" data-label="Allow">Allow</button></div>';
      rows += '<div class="wel-row"><div class="wel-ic" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></div><div class="wel-main"><b>Notifications</b><span>' + (sup.ok ? 'Get a buzz for announcements and time off' + (me.admin ? ' requests' : '') + '.' : (sup.why === 'home' ? 'First add Office Hub to your Home Screen (Share, then Add to Home Screen).' : 'This phone needs iPhone software 16.4 or newer.')) + '</span></div>' +
        (sup.ok ? '<button type="button" class="btn small primary" data-act="wel-push" data-label="Allow">Allow</button>' : '') + '</div>';
      openSheet('Welcome to Office Hub', '<p class="muted" style="margin:0">Two quick choices. You can change both any time in Settings.</p><div class="card wel-card">' + rows + '</div><button type="button" class="btn block" data-act="wel-skip">Skip for now</button>');
      A.ls('welcomed', 1);
    });
  }
  function welPush(btn) {
    var ask; try { ask = Notification.requestPermission(); } catch (e) { ask = 'denied'; }   // must be the first thing in the tap
    btn.disabled = true; btn.textContent = 'Turning on…';
    Promise.resolve(ask).then(function (perm) {
      if (perm !== 'granted') throw A.err(perm === 'denied' ? 'PUSH_DENIED' : 'PUSH_CANCELLED');
      return A.call({ a: 'push.info' }).then(function (j) { PUSH.info = j; if (!j.enabled) throw A.err('PUSH_NOT_SET_UP'); return pushSubscribe(); });
    }).then(function () { btn.textContent = 'On ✓'; btn.classList.remove('primary'); }, function (e) {
      btn.disabled = false; btn.textContent = 'Allow';
      if (e.code === 'PUSH_DENIED') toast('Notifications are blocked. You can allow them later in the iPhone Settings app.', true);
      else if (e.code !== 'PUSH_CANCELLED') toast(msg(e), true);
    });
  }

  /* ---------- sheets ---------- */
  function openSheet(title, html) { $('#sheet-title').textContent = title; $('#sheet-body').innerHTML = html; $('#sheet-wrap').hidden = false; document.body.classList.add('sheet-open'); }
  function closeSheet() { $('#sheet-wrap').hidden = true; $('#sheet-body').innerHTML = ''; document.body.classList.remove('sheet-open'); }
  function openRequest() {
    var to = S.to || {}, pols = reqPolsOf(to), t = today();
    if (!pols.length) { toast(MSG.NO_TIMEOFF, true); return; }
    var sc = to.schedule || { hours: 8 };
    openSheet('Request time off',
      '<form class="req" id="req-form" novalidate>' +
      '<div class="f"><label for="rq-pol">Type</label><select id="rq-pol">' + pols.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="seg" id="rq-mode"><label class="on"><input type="radio" name="rqm" value="full" checked>Full days</label><label><input type="radio" name="rqm" value="custom">Part of a day</label></div>' +
      '<div class="f2" id="rq-days"><div class="f"><label for="rq-start">First day</label><input type="date" id="rq-start" value="' + t + '" min="' + addDays(t, -31) + '"></div><div class="f"><label for="rq-end">Last day</label><input type="date" id="rq-end" value="' + t + '"></div></div>' +
      '<div class="f2" id="rq-times" hidden><div class="f"><label for="rq-from">From</label><input type="time" id="rq-from" value="13:00" step="900"></div><div class="f"><label for="rq-to">To</label><input type="time" id="rq-to" value="17:00" step="900"></div></div>' +
      '<div class="f"><label for="rq-reason">Note for the office (optional)</label><textarea id="rq-reason" maxlength="1000" placeholder="Anything the office should know"></textarea></div>' +
      '<div class="f"><label>Attach a file (optional)</label><input type="file" id="rq-file" accept="image/*,application/pdf" multiple hidden><button type="button" class="btn block" id="rq-file-btn">Attach a photo or PDF</button><div id="rq-file-list"></div></div>' +
      '<div class="summary" id="rq-sum"></div><p class="form-error" id="rq-err" role="alert"></p>' +
      '<button type="submit" class="btn primary block" id="rq-go">Send request</button></form>');
    var f = $('#req-form');
    ATT.files = [];
    function attDraw() { $('#rq-file-list').innerHTML = attListHtml(); $('#rq-file-btn').hidden = ATT.files.length >= ATT.max; }
    $('#rq-file-btn').addEventListener('click', function () { $('#rq-file').click(); });
    $('#rq-file').addEventListener('change', function () {
      var inp = $('#rq-file'), er = $('#rq-err'); er.textContent = '';
      Array.prototype.forEach.call(inp.files || [], function (fl) {
        if (ATT.files.length >= ATT.max) { er.textContent = 'You can attach up to ' + ATT.max + ' files.'; return; }
        if (!(/^image\//.test(fl.type) || fl.type === 'application/pdf')) { er.textContent = '“' + fl.name + '” isn’t a photo or a PDF.'; return; }
        if (fl.size > ATT.bytes * (/^image\//.test(fl.type) ? 4 : 1)) { er.textContent = '“' + fl.name + '” is too big.'; return; }
        ATT.files.push({ name: fl.name, size: fl.size, type: fl.type, blob: fl });
      });
      inp.value = ''; attDraw();
    });
    $('#rq-file-list').addEventListener('click', function (ev) { var rb = ev.target.closest && ev.target.closest('[data-act="att-rm"]'); if (!rb) return; ev.stopPropagation(); ATT.files.splice(+rb.dataset.i, 1); attDraw(); });
    function mode() { var c = $('input[name="rqm"]:checked', f); return c ? c.value : 'full'; }
    function pol() { var id = $('#rq-pol').value; return pols.filter(function (p) { return p.id === id; })[0]; }
    function upd() {
      var p = pol(), m = mode();
      var customOk = p && p.custom; $('#rq-mode').hidden = !customOk; if (!customOk && m === 'custom') { $('input[value="full"]', f).checked = true; m = 'full'; }
      $$('#rq-mode label').forEach(function (l) { l.classList.toggle('on', $('input', l).checked); });
      $('#rq-times').hidden = m !== 'custom'; $('#rq-end').closest('.f').hidden = m === 'custom';
      var s = $('#rq-start').value, e = m === 'custom' ? s : $('#rq-end').value;
      if (m === 'full' && s && e < s) { $('#rq-end').value = s; e = s; }
      var n = workdayCount(s, e), sum = $('#rq-sum'), txt, warn = false;
      if (m === 'custom') {
        var a = /^(\d\d):(\d\d)/.exec($('#rq-from').value), b = /^(\d\d):(\d\d)/.exec($('#rq-to').value);
        var hrs = a && b ? ((+b[1] * 60 + +b[2]) - (+a[1] * 60 + +a[2])) / 60 : 0;
        var inH = n ? schedHours12(sc, s, s, true, $('#rq-from').value, $('#rq-to').value) : 0;   // v12
        txt = n ? hrsT(Math.round(inH * 1000)) + ' on ' + fShort(s) : 'That day isn’t on your schedule.'; warn = !n || hrs <= 0;   // v18: hours
        if (n && outsideSched12(sc, s, $('#rq-from').value, $('#rq-to').value)) { var w12 = winAt12(sc, s); txt = 'Those hours are outside your office hours that day (' + fHM(w12.from) + ' – ' + fHM(w12.to) + ').'; warn = true; }
      } else { var fd12 = n ? schedHours12(sc, s, e, false) / (sc.hours || 8) : 0; txt = n ? hrsT(Math.round(schedHours12(sc, s, e, false) * 1000)) + ' (' + n + ' day' + (n === 1 ? '' : 's') + (sc.always ? ')' : ', weekends and closed days skipped)') : 'None of those days are on your schedule.'; warn = !n; }   // v18: hours
      if (p && p.balance && p.balance.mh && !p.balance.mh.none) txt += ' · ' + hrsT(p.balance.mh.remaining) + ' left now';   // v18
      else if (p && p.limit != null && p.balance && !p.balance.none) {
        var left = p.balance.remaining - (p.balance.pend || 0);
        txt += ' · ' + num(left) + ' left';
      }
      if (p && p.approvals && !(p.adminOnly && phoneIsAdmin())) txt += ' · needs approval'; else if (p) txt += ' · approved right away';
      sum.textContent = txt; sum.className = 'summary' + (warn ? ' warn' : '');
    }
    f.addEventListener('change', upd); f.addEventListener('input', upd); upd();
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var m = mode(), s = $('#rq-start').value, e = m === 'custom' ? s : $('#rq-end').value;
      var r = { pol: $('#rq-pol').value, start: s, end: e, mode: m, from: m === 'custom' ? $('#rq-from').value.slice(0, 5) : '', to: m === 'custom' ? $('#rq-to').value.slice(0, 5) : '', reason: $('#rq-reason').value.trim() };
      if (!s || !e || e < s) { $('#rq-err').textContent = MSG.BAD_DATES; return; }
      var btn = $('#rq-go'); btn.disabled = true; btn.textContent = ATT.files.length ? 'Uploading…' : 'Sending…'; $('#rq-err').textContent = '';
      (ATT.files.length ? attUploadAll().then(function (fm) { r.files = fm; btn.textContent = 'Sending…'; }) : Promise.resolve()).then(function () { return A.call({ a: 'to.request', req: r }); }).then(function (j) {
        closeSheet(); toast(j.status === 'approved' ? 'Approved. It’s on the office calendar.' : 'Request sent. The office will review it.');
        return refresh(false);
      }, function (er) {
        btn.disabled = false; btn.textContent = 'Send request';
        if (!er.code) { $('#rq-err').textContent = er.message || 'Could not send. Try again.'; return; }
        $('#rq-err').textContent = er.code === 'NOTICE' ? (er.policy || 'This type') + ' needs ' + er.notice + ' day' + (er.notice === 1 ? '' : 's') + ' notice.' :
          er.code === 'MAX_RUN' ? (er.policy || 'This type') + ' can be at most ' + (er.maxRunMh != null ? hrsT(er.maxRunMh) : dy(er.maxRun)) + ' at a time.' :
          er.code === 'OVERLAP' ? MSG.OVERLAP + ' (' + fRange(er.start, er.end) + ')' : er.code === 'ADMIN_ONLY' ? 'This type is only for admins.' : msg(er);
      });
    });
  }

  function openOverride() {
    var to = S.to || {}, staff = to.staff || [], pols = to.policies || [], t = today();
    if (!to.canOverride) { toast('Only office admins can add time off for staff.', true); return; }
    if (!staff.length || !pols.length) { toast(MSG.NO_TIMEOFF, true); return; }
    openSheet('Add time off for staff',
      '<p class="summary">Admin override. Approved right away. Skips notice, limits and approval. It still counts against the person’s balance.</p>' +
      '<form class="req" id="ov-form" novalidate>' +
      '<div class="f"><label for="ov-emp">Staff member</label><select id="ov-emp">' + staff.map(function (p) { return '<option value="' + esc(p.emp) + '">' + esc(p.name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="f"><label for="ov-pol">Type</label><select id="ov-pol">' + pols.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="seg" id="ov-mode"><label class="on"><input type="radio" name="ovm" value="full" checked>Full days</label><label><input type="radio" name="ovm" value="custom">Part of a day</label></div>' +
      '<div class="f2" id="ov-days"><div class="f"><label for="ov-start">First day</label><input type="date" id="ov-start" value="' + t + '"></div><div class="f" id="ov-end-wrap"><label for="ov-end">Last day</label><input type="date" id="ov-end" value="' + t + '"></div></div>' +
      '<div class="f2" id="ov-times" hidden><div class="f"><label for="ov-from">Out from</label><input type="time" id="ov-from" value="13:00" step="900"></div><div class="f"><label for="ov-to">Back at</label><input type="time" id="ov-to" value="17:00" step="900"></div></div>' +
      '<div class="f"><label for="ov-reason">Reason / note (optional)</label><textarea id="ov-reason" maxlength="1000"></textarea></div>' +
      '<div class="summary" id="ov-sum"></div><p class="form-error" id="ov-err" role="alert"></p>' +
      '<button type="submit" class="btn primary block" id="ov-go">Add and approve</button></form>');
    var f = $('#ov-form');
    function fillOvPol() {   // v18: only the policies given to the chosen staff member
      var id = $('#ov-emp').value, cur = $('#ov-pol').value, list = pols.filter(function (p) { return !Array.isArray(p.assignees) || p.assignees.indexOf(id) >= 0; });
      $('#ov-pol').innerHTML = list.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('');
      if (list.some(function (p) { return p.id === cur; })) $('#ov-pol').value = cur;
    }
    $('#ov-emp').addEventListener('change', fillOvPol); fillOvPol();
    function mode() { var c = $('input[name="ovm"]:checked', f); return c ? c.value : 'full'; }
    function empOf() { var id = $('#ov-emp').value; return staff.filter(function (p) { return p.emp === id; })[0] || { name: 'them' }; }
    function pol() { var id = $('#ov-pol').value; return pols.filter(function (p) { return p.id === id; })[0]; }
    function upd() {
      var m = mode();
      $$('#ov-mode label').forEach(function (l) { l.classList.toggle('on', $('input', l).checked); });
      $('#ov-times').hidden = m !== 'custom'; $('#ov-end-wrap').hidden = m === 'custom';
      var s = $('#ov-start').value, e = m === 'custom' ? s : $('#ov-end').value;
      if (m === 'full' && s && e < s) { $('#ov-end').value = s; e = s; }
      var scO0 = empOf().schedule, n = scO0 ? wdCount12(scO0, s, e) : workdayCount(s, e), sum = $('#ov-sum'), name = empOf().name, p = pol(), txt, warn = false;   // v12
      var scO = empOf().schedule || sc;   // v12: the chosen staff member's schedule (Phone Addon v13), else mine
      if (m === 'custom') {
        var a = /^(\d\d):(\d\d)/.exec($('#ov-from').value), b = /^(\d\d):(\d\d)/.exec($('#ov-to').value);
        var hrs = a && b ? ((+b[1] * 60 + +b[2]) - (+a[1] * 60 + +a[2])) / 60 : 0;
        var inO = n ? schedHours12(scO, s, s, true, $('#ov-from').value, $('#ov-to').value) : 0;
        txt = n ? hrsT(Math.round(inO * 1000)) + ' on ' + fShort(s) + ' for ' + name : 'That day isn’t on ' + name + '’s schedule.';   // v18
        warn = !n || hrs <= 0;
        if (n && outsideSched12(scO, s, $('#ov-from').value, $('#ov-to').value)) { var wO = winAt12(scO, s); txt = 'Those hours are outside ' + name + '’s office hours that day (' + fHM(wO.from) + ' – ' + fHM(wO.to) + ').'; warn = true; }
      } else {
        var fdO = n ? schedHours12(scO, s, e, false) / (+scO.hours > 0 ? +scO.hours : (sc.hours || 8)) : 0;
        txt = n ? hrsT(Math.round(schedHours12(scO, s, e, false) * 1000)) + ' for ' + name + ' (' + n + ' day' + (n === 1 ? '' : 's') + ')' : 'None of those days are on ' + name + '’s schedule.';   // v18
        warn = !n;
      }
      if (p && p.limit != null && p.balance && !p.balance.none && n) txt += ' · still counts against their balance';
      txt += ' · approved right away (override)';
      sum.textContent = txt; sum.className = 'summary' + (warn ? ' warn' : '');
    }
    f.addEventListener('change', upd); f.addEventListener('input', upd); upd();
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var m = mode(), start = $('#ov-start').value, end = m === 'custom' ? start : $('#ov-end').value;
      if (!start || !end || end < start) { $('#ov-err').textContent = MSG.BAD_DATES; return; }
      var r = { emp: $('#ov-emp').value, pol: $('#ov-pol').value, start: start, end: end, mode: m, from: m === 'custom' ? $('#ov-from').value.slice(0, 5) : '', to: m === 'custom' ? $('#ov-to').value.slice(0, 5) : '', reason: $('#ov-reason').value.trim() };
      var btn = $('#ov-go'); btn.disabled = true; btn.textContent = 'Saving…'; $('#ov-err').textContent = '';
      A.call({ a: 'to.override', req: r }).then(function (j) {
        closeSheet();
        var t = 'Added and approved for ' + (j.name || empOf().name) + ' (admin override).';
        var mail = j.mail || {};
        if (mail.error) t += ' Saved, but the email could not be sent.';
        else if (mail.missing && mail.missing.length) t += ' No email on file for ' + mail.missing.join(', ') + '.';
        else if (mail.sent) t += ' They will get an email.';
        toast(t, !!mail.error); return refresh(false);
      }, function (er) {
        btn.disabled = false; btn.textContent = 'Add and approve';
        $('#ov-err').textContent = er.code === 'OVERLAP' ? MSG.OVERLAP + (er.start ? ' (' + fRange(er.start, er.end) + ')' : '') : msg(er);
      });
    });
  }
  function cancelReq(id) {
    var r = ((S.to && S.to.requests) || []).filter(function (x) { return x.id === id; })[0]; if (!r) return;
    openSheet('Cancel request?', '<div class="card"><div class="row-title">' + esc(r.polName) + '</div><div class="row-sub">' + esc(reqWhen(r)) + ' · ' + esc(reqAmount(r)) + '</div></div>' +
      '<p class="muted" style="margin:0">The office will see it as cancelled. This can’t be undone; you can send a new request later.</p><p class="form-error" id="cx-err"></p>' +
      '<button type="button" class="btn warn block" id="cx-go">Cancel request</button><button type="button" class="btn block" data-close-sheet>Keep it</button>');
    $('#cx-go').addEventListener('click', function () {
      var b = $('#cx-go'); b.disabled = true;
      A.call({ a: 'to.cancel', id: id }).then(function () { closeSheet(); toast('Request cancelled.'); return refresh(false); }, function (e) { b.disabled = false; $('#cx-err').textContent = msg(e); });
    });
  }

  /* ---------- push notifications (v4) ---------- */
  var PUSH = { info: null, busy: false, note: '' };
  function pushSupport() {
    var standalone = !!(window.navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return { ok: true };
    return { ok: false, why: ios && !standalone ? 'home' : 'old' };
  }
  function pushKeyBytes(b64) { var s = String(b64).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  function pushGetKey() {
    var c = A.ls('push.key'), base = String(C.CF_URL || '').replace(/\/+$/, '');   // v28: the notification key comes from the Callahan Office server
    if (c && c.url === base && c.key) return Promise.resolve(c.key);
    return fetch(base + '/key', { cache: 'no-store', credentials: 'omit' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok || !j.key) throw A.err('PUSH_FAILED');
      A.ls('push.key', { url: base, key: j.key }); return j.key;
    });
  }
  function pushSubscribe() {
    return navigator.serviceWorker.ready.then(function (reg) {
      return pushGetKey().then(function (key) {
        var make = function () { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(key) }); };
        return reg.pushManager.getSubscription().then(function (ex) { return ex || make(); }).then(null, function () {
          return reg.pushManager.getSubscription().then(function (ex) { return ex ? ex.unsubscribe() : true; }).then(make);
        });
      });
    }).then(function (sub) {
      return A.call({ a: 'push.subscribe', sub: sub.toJSON() }).then(function () {
        A.ls('push', { on: true, at: Date.now() }); if (PUSH.info) { PUSH.info.on = true; PUSH.info.lost = false; } PUSH.fix = false;
      });
    });
  }
  function pushLocalOff() {
    A.ls('push', null);
    if (!('serviceWorker' in navigator)) return Promise.resolve();
    return navigator.serviceWorker.getRegistration().then(function (reg) { return reg && reg.pushManager ? reg.pushManager.getSubscription() : null; })
      .then(function (sub) { return sub ? sub.unsubscribe() : null; }).then(function () {}, function () {});
  }
  function pushLoad() {
    if (!pushSupport().ok || !A.getSession()) { pushRender(); return; }
    A.call({ a: 'push.info', check: 1 }).then(function (j) { PUSH.info = j; pushRender(); }, function (e) {
      PUSH.info = (e && (e.code === 'BAD_REQUEST' || e.code === 'NO_ADDON')) ? { enabled: false, old: true } : { enabled: true, offline: true, on: !!(A.ls('push') || {}).on, url: '' };
      pushRender();
    });
  }
  function pushRender() {
    var box = $('#push-body'); if (!box) return;
    var sup = pushSupport(), me = S.me || A.ls('me') || {}, i = PUSH.info, h;
    if (!sup.ok) {
      box.innerHTML = sup.why === 'home'
        ? '<p class="push-note">To get notifications, first add Office Hub to your Home Screen: tap the Share button in Safari, then <b>Add to Home Screen</b>. Open it from the Home Screen and come back here.</p>'
        : '<p class="push-note">This phone can’t get notifications from Office Hub. It needs iPhone software 16.4 or newer.</p>';
      return;
    }
    if (!i) { box.innerHTML = '<p class="push-note">Checking…</p>'; return; }
    if (!i.enabled) { box.innerHTML = '<p class="push-note">Notifications aren’t set up for the office yet.' + (me.admin ? ' The v4 setup guide has the steps.' : '') + '</p>'; return; }
    var perm = Notification.permission, on = !!i.on && !i.lost && perm === 'granted';
    if (perm !== 'denied' && (i.lost || PUSH.fix || (perm === 'default' && (A.ls('push') || {}).on))) {   // v6: this phone dropped off; one tap fixes it
      box.innerHTML = '<p class="push-note">Notifications need to be turned back on for this phone.</p><button type="button" class="btn primary block" data-act="push-on"' + (PUSH.busy ? ' disabled' : '') + '>Turn notifications back on</button>' +
        (PUSH.note ? '<p class="push-note push-msg" role="status">' + esc(PUSH.note) + '</p>' : '');
      return;
    }
    if (perm === 'denied') { box.innerHTML = '<p class="push-note">Notifications are blocked for Office Hub. Open the iPhone <b>Settings</b> app, tap <b>Notifications</b>, then <b>Office Hub</b>, and turn on <b>Allow Notifications</b>.</p>'; return; }
    if (on) {
      h = '<div class="push-state"><span class="push-dot" aria-hidden="true"></span><b>Notifications are on</b></div><p class="push-note">This phone will buzz for new announcements, your time off decisions' + (me.admin ? ' and requests waiting for you' : '') + '.</p>' +
        '<div class="push-row"><button type="button" class="btn small" data-act="push-test"' + (PUSH.busy ? ' disabled' : '') + '>Send a test</button><button type="button" class="btn small" data-act="push-off"' + (PUSH.busy ? ' disabled' : '') + '>Turn off</button></div>' + pushPrefsHtml(me);
    } else {
      h = '<p class="push-note">Get a buzz on this phone for new announcements, your time off decisions' + (me.admin ? ' and requests waiting for you' : '') + '.</p>' +
        '<button type="button" class="btn primary block" data-act="push-on"' + (PUSH.busy ? ' disabled' : '') + '>Turn on notifications</button>';
    }
    if (PUSH.note) h += '<p class="push-note push-msg" role="status">' + esc(PUSH.note) + '</p>';
    box.innerHTML = h;
  }
  /* notification choices (mirror of Trello Office Hub > Settings; same saved choices) */
  var PP_EV = [['ann', 'New announcements'], ['req', 'Time off requests waiting for me', 1], ['dec', 'Time off approved or not approved'], ['ovr', 'Time off an admin enters for me'], ['rem', 'Reminders (time off tomorrow, please read)']];
  var PP_LVL = { regular: 'Regular', urgent: 'Urgent', silent: 'Silent' };
  function ppOpt(v, label, cur) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function pushPrefsHtml(me) {
    var v = PUSH.info && PUSH.info.prefs; if (!v) return '';
    var dr = PUSH.draft || {}, allow = !!v.allow, dis = (allow && !PUSH.busy) ? '' : ' disabled';
    var h = '<div class="push-prefs"><div class="push-sub">What to get</div>';
    PP_EV.forEach(function (ev) {
      if (ev[2] && !(me && me.admin)) return;
      var d = v.defaults[ev[0]], mine = v.mine[ev[0]] || {}, cur = '';
      if (mine.on === false) cur = 'off'; else if (mine.lvl) cur = mine.lvl; else if (mine.on === true) cur = d.lvl;
      if (dr[ev[0]] != null) cur = dr[ev[0]];
      h += '<div class="pp-row"><label for="ppx-' + ev[0] + '">' + esc(ev[1]) + '</label><select id="ppx-' + ev[0] + '" data-pp="' + ev[0] + '"' + dis + '>' +
        ppOpt('', 'Office default (' + (d.on ? PP_LVL[d.lvl] : 'Off') + ')', cur) + ppOpt('off', 'Off', cur) + Object.keys(PP_LVL).map(function (k) { return ppOpt(k, PP_LVL[k], cur); }).join('') + '</select></div>';
    });
    var qh = dr.qh != null ? dr.qh : !!v.mine.qh, qf = dr.qf || v.mine.qf || '21:00', qt = dr.qt || v.mine.qt || '07:00';
    h += '<div class="pp-quiet"><label class="pp-check"><input type="checkbox" data-pp="qh"' + (qh ? ' checked' : '') + dis + '> Quiet hours</label><div class="pp-times"><input type="time" data-pp="qf" value="' + esc(qf) + '"' + dis + ' aria-label="Quiet hours start"> <span class="muted">to</span> <input type="time" data-pp="qt" value="' + esc(qt) + '"' + dis + ' aria-label="Quiet hours end"></div><p class="push-note">During quiet hours only Urgent alerts come through.</p></div>';
    var oq = (S.v5 || A.ls('v5') || {}).quiet;
    if (oq && oq.on) h += '<p class="push-note">Office quiet hours: ' + esc(fHM(oq.from)) + ' to ' + esc(fHM(oq.to)) + '. Only Urgent alerts come through then; the rest arrive in the morning.</p>';
    h += '<p class="push-note">Regular: normal banner and your phone’s usual sound. Urgent: marked URGENT and stays on screen until you tap it. Silent: banner with no sound. iPhones can’t play custom sounds or vibrations, and can’t break through Silent Mode or a Focus, so these are best effort.</p>';
    h += allow ? '<div class="push-row"><button type="button" class="btn small primary" data-act="push-prefs-save"' + (PUSH.busy ? ' disabled' : '') + '>Save choices</button><button type="button" class="btn small" data-act="push-prefs-reset"' + (PUSH.busy ? ' disabled' : '') + '>Use office defaults</button></div>'
      : '<p class="push-note">Your office admin set these for everyone.</p>';
    return h + '</div>';
  }
  function pushPrefsSave(reset) {
    if (PUSH.busy) return; PUSH.busy = true; PUSH.note = '';
    var prefs = {};
    PP_EV.forEach(function (ev) {
      var sel = $('#ppx-' + ev[0]); if (reset) { prefs[ev[0]] = null; return; } if (!sel) return;
      prefs[ev[0]] = sel.value === '' ? null : (sel.value === 'off' ? { on: false } : { on: true, lvl: sel.value });
    });
    if (reset) prefs.qh = false; else { prefs.qh = !!($('[data-pp="qh"]') || {}).checked; prefs.qf = ($('[data-pp="qf"]') || {}).value || '21:00'; prefs.qt = ($('[data-pp="qt"]') || {}).value || '07:00'; }
    pushRender();
    A.call({ a: 'push.prefs', prefs: prefs }).then(function (j) { if (PUSH.info) PUSH.info.prefs = j; PUSH.draft = null; PUSH.note = 'Saved.'; },
      function (e) { PUSH.note = e && e.code === 'LOCKED_BY_ADMIN' ? 'Your office admin set these for everyone.' : msg(e); }).then(function () { PUSH.busy = false; pushRender(); });
  }
  function pushOn() {
    if (PUSH.busy || !pushSupport().ok) return;
    PUSH.busy = true; PUSH.note = ''; pushRender();
    var ask; try { ask = Notification.requestPermission(); } catch (e) { ask = 'denied'; }   // must be the first thing in the tap
    Promise.resolve(ask).then(function (perm) {
      if (perm !== 'granted') { PUSH.note = perm === 'denied' ? '' : 'Notifications were not turned on.'; return; }
      return pushSubscribe().then(function () { toast('Notifications are on.'); });
    }).then(null, function (e) { PUSH.note = msg(e && e.code ? e : A.err('PUSH_FAILED')); }).then(function () { PUSH.busy = false; pushRender(); });
  }
  function pushOff() {
    if (PUSH.busy) return; PUSH.busy = true; PUSH.note = ''; pushRender();
    A.call({ a: 'push.unsubscribe' }).then(null, function () {}).then(function () { return pushLocalOff(); }).then(function () {
      if (PUSH.info) PUSH.info.on = false; PUSH.busy = false; toast('Notifications are off.'); pushRender();
    });
  }
  function pushTest() {
    if (PUSH.busy) return; PUSH.busy = true; PUSH.note = ''; pushRender();
    A.call({ a: 'push.test' }).then(function () { PUSH.note = 'Test sent. It should arrive in a few seconds.'; }, function (e) { PUSH.note = msg(e); }).then(function () { PUSH.busy = false; pushRender(); });
  }
  /* v23c PushRefresh: Apple can hold or drop a Home Screen web push subscription without telling the app. Every few hours, when the
     app opens or comes back to the front, quietly swap this phone's browser subscription for a fresh one (same VAPID key) and register
     it with the office the same way "Turn on notifications" does. Only when this phone already has notifications on and permission is
     already granted: never a permission prompt, never any message on screen. On any error the old subscription is put back if possible. */
  var PUSH_REFRESH_MS = 6 * 3600e3;
  var pushRefreshBusy = false;
  function pushRefresh(why) {
    try {
      var st = A.ls('push');
      if (pushRefreshBusy || !st || !st.on || !pushSupport().ok || !A.getSession() || S.offline) return;
      if (!('Notification' in window) || Notification.permission !== 'granted') return;          // never ask
      var last = Number(A.ls('push.refreshAt') || 0);
      if (last && Date.now() - last < PUSH_REFRESH_MS) return;
      pushRefreshBusy = true;
      A.ls('push.refreshAt', Date.now());                                                       // one try per few hours, even if it fails
      var reg = null, keyB64 = '', oldJson = null;
      navigator.serviceWorker.ready.then(function (r) {
        reg = r;
        return reg.pushManager.getSubscription();
      }).then(function (ex) {
        if (!ex) return null;                                                                    // nothing to refresh (pushSync handles a lost phone)
        oldJson = ex.toJSON();
        return (PUSH.info && PUSH.info.url ? Promise.resolve(PUSH.info) : A.call({ a: 'push.info' }).then(function (j) { if (j && j.ok) PUSH.info = j; return PUSH.info; }))
          .then(function () { return pushGetKey(); })                                                  // key first: nothing is removed before the key is known
          .then(function (key) {
          keyB64 = key;
          return ex.unsubscribe();
        }).then(function () {
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(keyB64) });
        }).then(function (sub) {
          return A.call({ a: 'push.subscribe', sub: sub.toJSON() }).then(function () {            // same call as "Turn on notifications": Worker replaces this device's entry
            A.ls('push', { on: true, at: Date.now() }); if (PUSH.info) { PUSH.info.on = true; PUSH.info.lost = false; }
          }, function (e) {
            // office did not save the new one: go back to the old subscription and register that again
            return sub.unsubscribe().catch(function () {}).then(function () {
              return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(keyB64) });
            }).then(function (back) { return A.call({ a: 'push.subscribe', sub: back.toJSON() }); }).catch(function () {});
          });
        }, function () {
          // new subscription failed: put the old one back (same key) and keep the office copy as it was
          return reg.pushManager.getSubscription().then(function (cur) { return cur || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(keyB64) }); })
            .then(function (back) { if (oldJson && back.endpoint !== oldJson.endpoint) return A.call({ a: 'push.subscribe', sub: back.toJSON() }); })
            .catch(function () {});
        });
      }).catch(function () {}).then(function () { pushRefreshBusy = false; });
    } catch (e) { pushRefreshBusy = false; }
  }
  // Phones sometimes change their notification address; quietly re-register every few days.
  function pushSync() {                                         // v6: every time the app opens, silently, no prompts
    var st = A.ls('push');
    if (!st || !st.on || !pushSupport().ok || !A.getSession() || S.offline) return;
    if (Notification.permission !== 'granted') { PUSH.fix = Notification.permission === 'default'; return; }
    A.call({ a: 'push.info', check: 1 }).then(function (j) {
      PUSH.info = j; if (!j || !j.enabled) return;
      if (j.lost || !j.on || !st.at || Date.now() - st.at > 3 * 864e5) return pushSubscribe().then(function () { PUSH.fix = false; if (PUSH.info) PUSH.info.lost = false; }, function () { PUSH.fix = true; });
      PUSH.fix = false;
    }).then(null, function () {});
  }
  // Tapping a notification opens the right tab (after the PIN, if the app was locked).
  function applyGo() {
    var g = S.go; if (!g || $('#scr-main').hidden) return;
    S.go = ''; S.goAt = Date.now(); if (g === 'hub' || g === 'off' || g === 'day' || g === 'cal') { closeSheet(); setTab(g); }
  }
  /* v23b: separate admin setting (office): days admin phones stay unlocked (0 = Every time, the v22 rules). Staff text is exactly v22. */
  function adminUnlockDays() { var v = Math.round(Number(((S.v5 || A.ls('v5') || {}).adminDays) || 0)); return v >= 1 && v <= 90 ? v : 0; }
  function lastRefreshText() {   // v28: "0.3s at 9:58 AM"
    if (!S.lastRefresh) return 'not yet';
    var d = new Date(S.lastRefresh), hh = d.getHours(), mm = d.getMinutes();
    return (S.refreshMs != null ? (Math.max(0, S.refreshMs) / 1000).toFixed(1) + 's at ' : '') + (hh % 12 || 12) + ':' + (mm < 10 ? '0' : '') + mm + ' ' + (hh < 12 ? 'AM' : 'PM');
  }
  function openSettings() {
    var me = S.me || A.ls('me') || {};
    var h = '<div class="card"><div class="kv"><span>Signed in as</span><b>' + esc(me.name || '') + '</b></div><div class="kv"><span>This phone</span><b>' + esc(me.label || 'Phone') + '</b></div>' +
      '<div class="kv"><span>Unlock</span><b>' + esc(me.admin && adminUnlockDays() ? 'Stays unlocked ' + adminUnlockDays() + (adminUnlockDays() === 1 ? ' day' : ' days') + ' on this phone' : me.admin ? 'Face ID or PIN each time you open the app' : 'Stays unlocked ' + ((S.v5 || A.ls('v5') || {}).staffDays || 30) + ' days on this phone') + '</b></div><div class="kv"><span>Version</span><b>' + esc(C.VERSION || '1') + '</b></div><div class="kv"><span>Last refresh</span><b>' + esc(lastRefreshText()) + '</b></div></div>';
    h += '<div class="card"><div class="card-head"><h2>Notifications</h2></div><div id="push-body"><p class="push-note">Checking…</p></div></div>';
    h += '<div class="card"><div class="card-head"><h2>Face ID</h2></div><div id="fid-body"><p class="push-note">Checking…</p></div></div>';
    h += '<div class="card"><div class="card-head"><h2>Calendar</h2></div><div id="cal-body">' + calBody((S.to || {}).cal) + '</div></div>';   // v9
    if (me.admin) {
      var adminBtns = '<button type="button" class="btn block" data-act="admin-add">Add a phone</button><button type="button" class="btn block" data-act="admin-phones">Paired phones</button>';
      if (!ddIsConnected()) adminBtns += '<button type="button" class="btn block" data-act="admin-dd">District Day link</button>';
      h += '<div class="card"><div class="card-head"><h2>Office admin</h2></div><div style="display:flex;flex-direction:column;gap:8px">' + adminBtns + '</div></div>';
      if (ddIsConnected()) h += '<button type="button" class="link-btn" data-act="admin-dd-change">Change connection</button>';
    }
    h += '<button type="button" class="btn block" data-act="lock-now">Lock now</button><button type="button" class="btn warn block" data-act="sign-out">Sign out of this phone</button>';
    h += '<p class="readonly-note">Full records (who opened, confirmed and signed) are in Office Hub on a computer.</p>';
    var pg = $('#page-set');   // v12: Settings is a tab; the gear buttons open that tab
    if (pg) { pg.innerHTML = '<div class="page-head"><div><h1>Settings</h1></div></div>' + h; }
    PUSH.note = ''; PUSH.draft = null; pushRender(); pushLoad(); faceIdRender(); calLoad();
  }
  /* v9: optional "Add to my Calendar" (office Time Off calendar: approved time off, holidays, office closed days, PTOA) */
  function calBody(c) {
    if (c === undefined) return '<p class="push-note">Checking…</p>';
    if (!c || !c.https) return '<p class="push-note">The office calendar link isn’t available yet. It appears here after the office script update.</p>';
    return '<p class="push-note">Optional: add office time off, holidays, office closed days and PTOA to the Calendar app. It updates on its own.</p>' +
      '<div style="display:flex;flex-direction:column;gap:8px">' + (c.webcal ? '<a class="btn primary block" href="' + esc(c.webcal) + '">Add to my Calendar</a>' : '') +
      '<button type="button" class="btn block" data-act="cal-copy">Copy calendar link</button></div>' +
      '<p class="push-note" style="margin:10px 0 0">When asked, tap <b>Subscribe</b>. For Account choose <b>iCloud</b> so it also shows on your Mac. Already added with iCloud on your Mac? You don’t need to add it again.</p>';
  }
  function calLoad() {
    if (S.to && S.to.cal && S.to.cal.https) return;
    A.call({ a: 'to.view' }).then(function (j) {
      if (j && j.ok !== false) { S.to = j; A.ls('cache.to', j); }
      var box = $('#cal-body'); if (box) box.innerHTML = calBody((j && j.cal) || null);
    }, function () { var box = $('#cal-body'); if (box) box.innerHTML = calBody(null); });
  }
  function calCopy() {
    var c = (S.to || {}).cal, u = c && c.https;
    if (!u) { toast('The calendar link isn’t available yet.', true); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(function () { toast('Calendar link copied.'); }, function () { toast('Couldn’t copy. Try again.', true); });
    else toast('Couldn’t copy on this phone.', true);
  }
  function adminAdd() {
    openSheet('Add a phone', '<p class="empty">Loading staff…</p>');
    A.call({ a: 'admin.staff' }).then(function (j) {
      $('#sheet-body').innerHTML = '<div class="f"><label for="ad-emp">Who is this phone for?</label><select id="ad-emp">' + j.staff.map(function (s) { return '<option value="' + esc(s.emp) + '">' + esc(s.name) + (s.approver ? ' (approver)' : '') + '</option>'; }).join('') + '</select></div>' +
        '<label style="display:flex;gap:10px;align-items:center;font-size:14px"><input type="checkbox" id="ad-admin"> Can add and remove phones</label>' +
        '<button type="button" class="btn primary block" id="ad-go">Make a pairing code</button><div id="ad-out"></div>';
      $('#ad-go').addEventListener('click', function () {
        var b = $('#ad-go'); b.disabled = true;
        A.call({ a: 'admin.code', emp: $('#ad-emp').value, admin: $('#ad-admin').checked, short: 1 }).then(function (r) {
          b.disabled = false;
          var short = !!r.short && !!C.OFFICE_URL;                  // v8: a short code needs the office link built into the app
          var link = location.origin + location.pathname + (short ? '' : '#c=' + encodeURIComponent(r.code.replace('-', '')) + '&u=' + encodeURIComponent(A.url()));
          var how = short ? 'Open ' + link + ' on your iPhone in Safari, tap Share, then Add to Home Screen. Open Office Hub from your Home Screen and enter this code: ' + r.code + '. It works once, for 24 hours.' : 'Your Office Hub phone code: ' + r.code;
          $('#ad-out').innerHTML = '<div class="card" style="text-align:center"><div class="muted">Code for ' + esc(r.name) + '</div><div class="code-big">' + esc(r.code) + '</div><div class="muted" style="font-size:13px">Works once, for ' + (r.hours ? r.hours + ' hours' : r.minutes + ' minutes') + '.</div>' +
            '<button type="button" class="btn block" id="ad-share" style="margin-top:10px">' + (short ? 'Share app link and code' : 'Share pairing link') + '</button></div><p class="muted" style="font-size:13px;margin:0">' + (short ? 'Send them the app link and this code. They add the app to the Home Screen, open it, and type the code.' : 'Send the link to their phone (text or email). They open it in Safari, create a PIN, then add it to the Home Screen.') + '</p>';
          $('#ad-share').addEventListener('click', function () {
            if (navigator.share) navigator.share({ title: 'Office Hub', text: how, url: link }).catch(function () {});
            else if (navigator.clipboard) navigator.clipboard.writeText(short ? how : link).then(function () { toast(short ? 'Copied.' : 'Link copied.'); });
          });
        }, function (e) { b.disabled = false; toast(msg(e), true); });
      });
    }, function (e) { $('#sheet-body').innerHTML = '<p class="form-error">' + esc(msg(e)) + '</p>'; });
  }
  function adminPhones() {
    openSheet('Paired phones', '<p class="empty">Loading…</p>');
    A.call({ a: 'admin.staff' }).then(function (j) {
      var on = j.devices.filter(function (d) { return !d.off; });
      $('#sheet-body').innerHTML = on.length ? '<div class="card"><ul class="rows">' + on.map(function (d) {
        return '<li><div class="row-main"><div class="row-title">' + esc(d.name) + (d.admin ? ' <span class="badge off">admin</span>' : '') + '</div><div class="row-sub">' + esc(d.label) + ' · ' + esc(d.last ? 'last used ' + stamp(d.last) : 'paired ' + stamp(d.created)) + (d.id === j.self ? ' · this phone' : '') + '</div></div>' +
          '<div class="row-side">' + (d.id === j.self ? '' : '<button type="button" class="btn small warn" data-act="revoke" data-id="' + esc(d.id) + '">Remove</button>') + '</div></li>';
      }).join('') + '</ul></div>' : '<p class="empty">No phones yet.</p>';
    }, function (e) { $('#sheet-body').innerHTML = '<p class="form-error">' + esc(msg(e)) + '</p>'; });
  }
  function adminDd(changing) {
    openSheet(changing ? 'New District Day link' : 'District Day link', '<p class="muted" style="margin:0">Paste the District Day link the office gave you. The office server checks it and links with its own read key; no Trello keys are used.</p>' +
      '<div class="f"><label for="dd-url">District Day link</label><input id="dd-url" type="url" inputmode="url" spellcheck="false" placeholder="https://…"></div><p class="form-error" id="dd-err"></p><button type="button" class="btn primary block" id="dd-go">' + (changing ? 'Save new link' : 'Connect') + '</button>');
    $('#dd-go').addEventListener('click', function () {
      var b = $('#dd-go'); b.disabled = true; $('#dd-err').textContent = '';
      A.call({ a: 'admin.dd', url: $('#dd-url').value.trim() }).then(function () { closeSheet(); toast('District Day is connected.'); S.ddErr = null; S.ddConnected = true; return refresh(false); }, function (e) { b.disabled = false; $('#dd-err').textContent = msg(e); });
    });
  }
  function adminDdChange() {
    openSheet('Change connection',
      '<p class="summary">District Day is already connected. Only change this if the office set up a new District Day script.</p>' +
      '<button type="button" class="btn primary block" id="dd-change-go">Continue</button>' +
      '<button type="button" class="btn block" data-close-sheet>Cancel</button>');
    $('#dd-change-go').addEventListener('click', function () { adminDd(true); });
  }
  function signOut() {
    openSheet('Sign out?', '<p class="muted" style="margin:0">This phone will need a new pairing code from the office to sign in again.</p><button type="button" class="btn warn block" id="so-go">Sign out</button><button type="button" class="btn block" data-close-sheet>Stay signed in</button>');
    $('#so-go').addEventListener('click', function () {
      var done = function () { stopDrive(); pushLocalOff(); A.forget(); A.setSession(null); S.hub = S.feed = S.to = null; S.days = {}; closeSheet(); showPair('Signed out.'); };
      A.call({ a: 'signout' }).then(done, done);
    });
  }

  /* ---------- v14: announcement popup ----------
     When the app opens or refreshes and there is a live announcement this person has not cleared yet, a card shows over a
     dimmed screen, one at a time, urgent ones first. "Require acknowledgment" -> one "I've read this" button (saved with the
     same ann.ack as the Overview button; the card comes back until it is confirmed). Otherwise one "Got it" button, which
     clears it on this phone (kept in this phone's storage) and sends the usual "opened" receipt. Tapping the card opens
     the announcement on the Overview. Nothing new is stored on the office server. */
  var POP = { q: [], cur: null, session: {} };
  function popStore(k) { var v = A.ls(k); return v && typeof v === 'object' ? v : {}; }
  function popKey(a) { return a.id + ':' + (a.v || 1); }
  function popRemember(k, a) {
    var m = popStore(k); m[popKey(a)] = Date.now();
    var ks = Object.keys(m); if (ks.length > 200) ks.sort(function (x, y) { return m[x] - m[y]; }).slice(0, ks.length - 200).forEach(function (x) { delete m[x]; });
    A.ls(k, m);
  }
  function popCreated(a) { var c = a.created || a.date || ''; var t = c ? Date.parse(c.length > 10 ? c : c + 'T18:00:00Z') : NaN; return isNaN(t) ? 0 : t; }
  function popWanted(a) {
    if (!a || !a.id || POP.session[popKey(a)]) return false;
    var me = S.me || {};
    if (a.author && me.name && a.author === me.name) return false;              // your own announcement
    if (a.ackReq) return !a.acked;                                                 // required: until "I've read this"
    if (popStore('annpop.seen')[popKey(a)]) return false;                        // "Got it" already tapped on this phone
    if (a.read && !popStore('annpop.pend')[popKey(a)]) return false;             // opened before (here or in Trello)
    var c = popCreated(a); return !c || Date.now() - c < 14 * 864e5;               // only recent ones
  }
  function popBlocked() {
    return document.hidden || $('#scr-main').hidden || editing() || !$('#sheet-wrap').hidden || !$('#doc-wrap').hidden;
  }
  function popCheck() {
    if (POP.cur || !S.hub || !Array.isArray(S.hub.announcements) || popBlocked()) return;
    var list = S.hub.announcements.filter(popWanted).sort(function (x, y) {
      return ((y.urgent ? 1 : 0) - (x.urgent ? 1 : 0)) || (popCreated(y) - popCreated(x));
    });
    if (!list.length) return;
    list.forEach(function (a) { if (!a.ackReq) popRemember('annpop.pend', a); });
    POP.q = list.map(function (a) { return a.id; });
    popNext();
  }
  function popClose() { var w = $('#ann-pop'); if (w) w.remove(); POP.cur = null; }
  function popNext() {
    popClose();
    while (POP.q.length) {
      var a = findAnn(POP.q.shift());
      if (a && popWanted(a)) { popShow(a); return; }
    }
  }
  function popShow(a) {
    POP.cur = a.id; POP.session[popKey(a)] = 1;
    var when = a.created ? stamp(a.created.length > 10 ? a.created : a.created + 'T18:00:00Z').replace(/, \d.*$/, '') : '';
    var msg = String(a.message || '').replace(/\s+/g, ' ').trim(), prev = msg.length > 180 ? msg.slice(0, 170).replace(/\s+\S*$/, '') + '…' : msg;
    var tag = a.urgent ? '<span class="ap-urgent">Urgent</span>' : '<span class="badge">New</span>';
    var btn = a.ackReq ? '<button type="button" class="btn primary block" data-act="ap-ack" data-id="' + esc(a.id) + '">I’ve read this</button>'
      : '<button type="button" class="btn primary block" data-act="ap-got" data-id="' + esc(a.id) + '">Got it</button>';
    var html = '<div class="ap-wrap" id="ann-pop" role="dialog" aria-modal="true" aria-labelledby="ap-title"><div class="ap-dim"></div><div class="ap-center">' +
      '<div class="ap-card' + (a.urgent ? ' urgent' : '') + '" data-act="ap-open" data-id="' + esc(a.id) + '">' + (a.urgent ? '' : '<div class="ap-top"></div>') +
      '<div class="ap-in"><div class="ap-head"><img class="ap-seal" src="img/wi-seal-loader.png" alt=""><div class="ap-hd"><div class="ap-hrow"><p class="ap-kicker">Office Announcement</p><div class="ap-tags">' + tag + '</div></div>' +
      '<p class="ap-meta">' + esc([a.author || 'Office of Rep. Callahan', when].filter(Boolean).join(' · ')) + '</p></div></div>' +
      '<h2 class="ap-title" id="ap-title">' + esc(a.title) + '</h2>' + (prev ? '<p class="ap-preview">' + esc(prev) + '</p>' : '') +
      '<div class="ap-btns">' + btn + '</div></div></div></div></div>';
    document.body.insertAdjacentHTML('beforeend', html);
  }
  function popGot(id) {
    var a = findAnn(id);
    if (a) {
      popRemember('annpop.seen', a);
      if (!a.read && !readSent[a.id] && A.getSession() && !S.offline && S.hub && S.hub.week) {   // the usual "opened" receipt (v5 office server)
        readSent[a.id] = 1;
        A.call({ a: 'ann.read', ids: [a.id] }).then(function () { a.read = true; A.ls('cache.hub', S.hub); appBadge(localBadge()); }, function () { delete readSent[a.id]; });
      }
    }
    popNext();
  }
  function popOpen(id) {
    var a = findAnn(id);
    if (a && !a.ackReq) popRemember('annpop.seen', a);
    POP.q = []; popClose();
    if (!a) return;
    S.annOpen[id] = true;
    if (S.tab !== 'hub') setTab('hub'); else renderHub();
    setTimeout(function () { var row = document.querySelector('[data-ann="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]'); if (row) row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60);
  }

  /* ---------- v17 NotesPhotos + CompleteDay: each staff member's own notes and photos on a meeting; Complete day ----------
     Notes and photos are kept by the office (District Day sheet + Drive) through the Office Hub script. You edit only your own
     notes and remove only your own photos. Every save is kept. A completed day is locked and leaves this list. */
  S.staff = S.staff || {}; var NP = { day: null, key: null, confirm: null, busy: 0, cd: false, ro: null };
  function npHit(x, it) { return (it.id && x.meetingId === it.id) || (!x.meetingId && x.meetingTitle && x.meetingTitle === it.title); }
  function npCount(dayId, it) {
    var j = S.staff[dayId]; if (!j || !j.data) return 0;
    return (j.data.notes || []).filter(function (n) { return npHit(n, it); }).length + (j.data.photos || []).filter(function (p) { return npHit(p, it); }).length;
  }
  function npBtnHtml(d, it) {
    if (!it.id) return '';
    var n = npCount(d.id, it);
    return '<button type="button" class="btn small np-btn" data-act="np-open" data-key="' + esc(it.key) + '">Notes &amp; photos<span class="np-count" data-np-count="' + esc(it.key) + '"' + (n ? '' : ' hidden') + '>' + n + '</span></button>';
  }
  function npCounts(d) {
    if (!d) return; var M = dayModel(d);
    M.meetings.forEach(function (it) { var el = document.querySelector('[data-np-count="' + it.key + '"]'); if (!el) return; var n = npCount(d.id, it); el.hidden = !n; el.textContent = n; });
  }
  function loadStaff(d, force) {
    if (!d || !A.getSession() || S.offline) return Promise.resolve(null);
    var c = S.staff[d.id];
    if (c && !force && (c.busy || Date.now() - c.at < 60000)) return Promise.resolve(c.data);
    S.staff[d.id] = { at: Date.now(), data: c && c.data, busy: true };
    return A.call({ a: 'dd.staff', dayId: d.id }).then(function (j) {
      S.staff[d.id] = { at: Date.now(), data: j };
      if (S.sel === d.id) npCounts(currentDay());
      if (NP.day === d.id && !$('#sheet-wrap').hidden) npRender();
      return j;
    }, function () { S.staff[d.id] = { at: Date.now(), data: c && c.data }; return null; });
  }
  function npMeeting() {
    var d = currentDay(); if (!d || d.id !== NP.day) return null;
    return dayModel(d).meetings.filter(function (m) { return m.key === NP.key; })[0] || null;
  }
  function npOpen(key) {
    var d = currentDay(); if (!d) return;
    NP.day = d.id; NP.key = key; NP.confirm = null;
    var it = npMeeting(); if (!it) return;
    openSheet(it.title || 'Meeting', ''); $('#sheet-body').classList.add('np-sheet'); npRender();
    loadStaff(d, true);
  }
  function npWhen(iso) { return iso ? stamp(iso).replace(/^\w+ \d+, /, '') : ''; }
  function npRender() {
    var it = npMeeting(), body = $('#sheet-body'); if (!it || !body) return;
    var d = currentDay(), c = S.staff[d.id], j = (c && c.data) || null, locked = !!(j && j.completed);
    var notes = j ? (j.notes || []).filter(function (n) { return npHit(n, it); }) : [];
    var mine = notes.filter(function (n) { return n.mine; }).sort(function (a, b) { return String(a.savedAt) < String(b.savedAt) ? 1 : -1; })[0] || null;
    var others = notes.filter(function (n) { return !n.mine; }).sort(function (a, b) { return String(a.savedAt) < String(b.savedAt) ? -1 : 1; });
    var photos = j ? (j.photos || []).filter(function (p) { return npHit(p, it); }).sort(function (a, b) { return String(a.addedAt) < String(b.addedAt) ? -1 : 1; }) : [];
    var draft = $('#np-text') ? $('#np-text').value : null;
    var html = '<p class="np-sub">' + esc([fShort(d.date), it.by != null ? 'Arrive by ' + fT(it.by) : '', it.addr || ''].filter(Boolean).join(' · ')) + '</p>';
    if (locked) html += '<p class="np-locked"><span class="badge off">Completed</span> This day was completed' + (j.completed.by ? ' by ' + esc(j.completed.by) : '') + '. Notes and photos are locked.</p>';
    if (!j) html += '<p class="np-meta">' + (S.offline ? 'Notes and photos need a connection.' : 'Loading notes and photos…') + '</p>';
    else if (locked) html += '<div><label class="np-label">Your notes</label>' + (mine ? '<div class="np-other-note"><div class="np-other-text">' + esc(mine.text) + '</div></div>' : '<p class="np-meta" style="margin:0">No notes from you.</p>') + '</div>';
    else html += '<div><label class="np-label" for="np-text">Your notes</label><textarea class="np-text" id="np-text" placeholder="Type your notes from this meeting">' + esc(draft != null ? draft : (mine ? mine.text : '')) + '</textarea>' +
      '<div class="np-row"><span class="np-meta" id="np-meta">' + (mine ? 'Saved · ' + esc(npWhen(mine.savedAt)) : 'Not saved yet') + '</span><button type="button" class="btn primary" data-act="np-save">Save</button></div></div>';
    if (j) {
      html += '<div class="np-sec"><label class="np-label">Notes from other staff</label>' + (others.length ? others.map(function (o) {
        return '<div class="np-other-note"><div class="np-other-head"><b>' + esc(o.name || 'Staff') + '</b><span>' + esc(npWhen(o.savedAt)) + '</span></div><div class="np-other-text">' + esc(o.text) + '</div></div>';
      }).join('') : '<p class="np-meta" style="margin:0">No notes from other staff yet.</p>') + '</div>';
      var conf = NP.confirm && photos.filter(function (p) { return p.photoId === NP.confirm && p.mine; })[0];
      html += '<div class="np-sec"><label class="np-label">Photos</label>' +
        (conf ? '<div class="np-confirm" role="alertdialog" aria-label="Remove photo"><div class="np-confirm-row">' + (conf.thumb ? '<img src="data:image/jpeg;base64,' + esc(conf.thumb) + '" alt="">' : '') + '<div><b>Remove your photo?</b><span>It will be removed from this meeting for everyone.</span></div></div>' +
          '<div class="np-confirm-acts"><button type="button" class="btn small" data-act="np-cancel">Cancel</button><button type="button" class="btn small warn" data-act="np-confirm">Remove photo</button></div></div>' : '') +
        (photos.length || NP.busy ? '<div class="np-thumbs">' + photos.map(function (p) {
          var cap = (p.name || 'Staff') + ' · ' + npWhen(p.addedAt);
          return '<div class="np-thumbwrap"><button type="button" class="np-thumb" data-act="np-view" data-id="' + esc(p.photoId) + '" data-cap="' + esc(cap) + '">' + (p.thumb ? '<img src="data:image/jpeg;base64,' + esc(p.thumb) + '" alt="Meeting photo">' : '') + '<span class="np-by">' + esc(cap) + '</span></button>' +
            (p.mine && !locked ? '<button type="button" class="np-remove" data-act="np-rm" data-id="' + esc(p.photoId) + '" aria-label="Remove your photo">Remove</button>' : '') + '</div>';
        }).join('') + (NP.busy ? '<div class="np-thumbwrap"><div class="np-thumb np-uploading"><span class="np-by">Adding…</span></div></div>' : '') + '</div>' : '<p class="np-meta" style="margin:0 0 10px">No photos yet.</p>') +
        (locked ? '' : '<button type="button" class="btn block np-add" data-act="np-add">Add photo</button><input type="file" id="np-file" accept="image/*" multiple hidden>' +
          '<p class="np-hint">Take a photo or choose from your library. You can remove photos you added.</p>') + '</div>';
    }
    body.innerHTML = html;
  }
  function npErr(e, what) {
    var c = e && e.code;
    toast(c === 'DAY_COMPLETED' ? 'This day was completed. Notes and photos are locked.' : c === 'NOT_YOURS' ? 'You can remove only photos you added.' : c === 'TOO_BIG' ? 'That photo is too large.' : (S.offline || c === 'OFFLINE' || c === 'TIMEOUT') ? 'No connection. ' + what + ' wasn’t saved. Try again.' : 'Couldn’t save. Try again.', true);
    if (c === 'DAY_COMPLETED') loadStaff(currentDay(), true);
  }
  function npSave() {
    var it = npMeeting(), t = $('#np-text'); if (!it || !t) return;
    var d = currentDay(), text = t.value, meta = $('#np-meta');
    if (meta) { meta.textContent = 'Saving…'; meta.classList.remove('ok'); }
    A.call({ a: 'dd.note', dayId: d.id, meetingId: it.id, meetingTitle: it.title || '', text: text }).then(function (r) {
      var c = S.staff[d.id] || (S.staff[d.id] = { at: Date.now(), data: { notes: [], photos: [] } }), j = c.data || (c.data = { notes: [], photos: [] });
      j.notes = (j.notes || []).filter(function (n) { return !(n.mine && npHit(n, it)); });
      if (text) j.notes.push({ meetingId: it.id, meetingTitle: it.title, name: (S.me && S.me.name) || '', text: text, savedAt: r.savedAt || new Date().toISOString(), mine: true });
      var m2 = $('#np-meta'); if (m2) { m2.textContent = 'Saved · ' + npWhen(r.savedAt || new Date().toISOString()); m2.classList.add('ok'); }
      npCounts(d);
    }, function (e) { var m3 = $('#np-meta'); if (m3) m3.textContent = 'Not saved'; npErr(e, 'Your notes'); });
  }
  function npResize(file, max, q) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        var du = c.toDataURL('image/jpeg', q); res({ data: du.slice(du.indexOf(',') + 1), w: c.width, h: c.height, img: img });
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('img')); };
      img.src = url;
    });
  }
  function npAdd(files) {
    var it = npMeeting(), d = currentDay(); if (!it || !d) return;
    Array.prototype.slice.call(files || [], 0, 6).reduce(function (p, f) {
      return p.then(function () {
        NP.busy++; npRender();
        return Promise.all([npResize(f, 1600, 0.82), npResize(f, 360, 0.7)]).then(function (r) {
          return A.call({ a: 'dd.photo.add', dayId: d.id, meetingId: it.id, meetingTitle: it.title || '', data: r[0].data, thumb: r[1].data, w: r[0].w, h: r[0].h }, { timeout: 90000 });
        }).then(function () { NP.busy--; return loadStaff(d, true); }, function (e) { NP.busy--; npRender(); npErr(e, 'The photo'); });
      });
    }, Promise.resolve());
  }
  function npView(id, cap) {
    var v = document.createElement('div'); v.className = 'np-viewer';
    v.innerHTML = '<button type="button" class="icon-btn np-vclose" aria-label="Close">✕</button><div class="np-vcap">Loading photo…</div>';
    v.addEventListener('click', function () { v.remove(); }); document.body.appendChild(v);
    A.call({ a: 'dd.photo.get', photoId: id }, { timeout: 60000 }).then(function (j) {
      v.innerHTML = '<button type="button" class="icon-btn np-vclose" aria-label="Close">✕</button><img src="data:' + esc(j.mime || 'image/jpeg') + ';base64,' + esc(j.data) + '" alt="Meeting photo"><div class="np-vcap">' + esc(cap) + '</div>';
    }, function () { v.innerHTML = '<div class="np-vcap">Couldn’t load this photo. Try again.</div>'; });
  }
  function npAct(act, b, e) {
    if (act === 'np-open') { npOpen(b.dataset.key); return; }
    if (act === 'np-save') { npSave(); return; }
    if (act === 'np-add') { var f = $('#np-file'); if (f) f.click(); return; }
    if (act === 'np-rm') { NP.confirm = b.dataset.id; npRender(); var c = document.querySelector('.np-confirm'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'center' }); return; }
    if (act === 'np-cancel') { NP.confirm = null; npRender(); return; }
    if (act === 'np-view') { npView(b.dataset.id, b.dataset.cap || ''); return; }
    if (act === 'np-confirm') {
      var id = NP.confirm, d = currentDay(); NP.confirm = null; if (!id || !d) return;
      A.call({ a: 'dd.photo.rm', photoId: id }).then(function () {
        var c2 = S.staff[d.id]; if (c2 && c2.data) c2.data.photos = (c2.data.photos || []).filter(function (p) { return p.photoId !== id; });
        npRender(); npCounts(d); toast('Photo removed.');
      }, function (er) { npRender(); npErr(er, 'The change'); });
    }
  }
  document.addEventListener('change', function (e) { if (e.target && e.target.id === 'np-file' && e.target.files && e.target.files.length) { npAdd(e.target.files); e.target.value = ''; } });

  function completeHtml(d) {
    if (!d || !d.id) return '';
    if (NP.cd === d.id) return '<div class="card cd-card" id="cd-card"><div class="np-confirm" role="alertdialog" aria-label="Complete day" style="margin:0"><div class="np-confirm-row"><div><b>Complete this day?</b><span>Notes and photos will be locked for everyone, and the day leaves this list. Nothing is deleted. An admin can reopen it.</span></div></div>' +
      '<div class="np-confirm-acts"><button type="button" class="btn small" data-act="cd-cancel">Cancel</button><button type="button" class="btn small primary" data-act="cd-yes" data-id="' + esc(d.id) + '">Complete day</button></div></div></div>';
    return '<div class="card cd-card" id="cd-card"><div class="row-main"><div class="row-title">Done with this day?</div><div class="row-sub">Completing it locks everyone’s notes and photos and takes the day off this list. The office keeps everything.</div></div>' +
      '<button type="button" class="btn block" data-act="cd-ask" data-id="' + esc(d.id) + '" style="margin-top:10px">Complete day</button></div>';
  }
  function completedHtml() {
    if (!phoneIsAdmin()) return '';
    var list = ((S.feed && S.feed.days) || []).filter(function (d) { return d && d.completed; }).slice().reverse().slice(0, 10);
    if (!list.length) return '';
    return '<div class="card"><div class="card-head"><h2>Completed days</h2><span class="muted" style="font-size:12.5px">admins</span></div><ul class="rows">' + list.map(function (d) {
      var ask = NP.ro === d.id;
      return '<li><div class="row-main"><div class="row-title">' + esc(fShort(d.date)) + (d.title ? ' · ' + esc(d.title) : '') + '</div><div class="row-sub">Completed' + (d.completed.by ? ' by ' + esc(d.completed.by) : '') + (d.completed.at ? ' · ' + esc(stamp(d.completed.at)) : '') + '</div>' +
        (ask ? '<div class="np-confirm" style="margin:8px 0 0"><div class="np-confirm-row"><div><b>Reopen this day?</b><span>It returns to everyone’s list and notes and photos unlock. The reopen is logged.</span></div></div><div class="np-confirm-acts"><button type="button" class="btn small" data-act="cd-ro-cancel">Cancel</button><button type="button" class="btn small primary" data-act="cd-ro-yes" data-id="' + esc(d.id) + '">Reopen day</button></div></div>' : '') +
        '</div>' + (ask ? '' : '<div class="row-side"><button type="button" class="btn small" data-act="cd-ro" data-id="' + esc(d.id) + '">Reopen</button></div>') + '</li>';
    }).join('') + '</ul></div>';
  }
  function cdSet(id, completed) {
    (S.feed && S.feed.days || []).forEach(function (d) { if (d.id === id) d.completed = completed; });
    if (S.feed) A.ls('cache.feed', S.feed);
  }
  function cdAct(act, b) {
    var id = b.dataset.id;
    if (act === 'cd-ask') { NP.cd = id; renderDay(); var c = $('#cd-card'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'center' }); return; }
    if (act === 'cd-cancel') { NP.cd = false; renderDay(); return; }
    if (act === 'cd-ro') { NP.ro = id; renderDay(); return; }
    if (act === 'cd-ro-cancel') { NP.ro = null; renderDay(); return; }
    if (act === 'cd-yes') {
      b.disabled = true;
      A.call({ a: 'dd.complete', dayId: id }).then(function (r) {
        NP.cd = false; cdSet(id, (r && r.completed) || { by: (S.me && S.me.name) || '', at: new Date().toISOString() });
        if (S.staff[id]) S.staff[id].at = 0;
        if (S.sel === id) S.sel = null; renderDay(); toast('Day completed. Notes and photos are locked.');
      }, function (e) { b.disabled = false; toast((e && (e.code === 'OFFLINE' || e.code === 'TIMEOUT')) ? 'No connection. The day wasn’t completed. Try again.' : 'Couldn’t complete the day. Try again.', true); });
      return;
    }
    if (act === 'cd-ro-yes') {
      b.disabled = true;
      A.call({ a: 'dd.reopen', dayId: id }).then(function () {
        NP.ro = null; cdSet(id, null); if (S.staff[id]) S.staff[id].at = 0; renderDay(); toast('Day reopened. It is back on everyone’s list.');
      }, function (e) { b.disabled = false; toast(e && e.code === 'FORBIDDEN' ? 'Only admins can reopen a day.' : 'Couldn’t reopen the day. Try again.', true); });
    }
  }
  /* ---------- events ---------- */
  document.addEventListener('change', function (e) {                    // keep unsaved notification choices when the card redraws
    var f = e.target && e.target.dataset && e.target.dataset.pp; if (!f) return;
    PUSH.draft = PUSH.draft || {}; PUSH.draft[f] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-close-sheet]')) { closeSheet(); return; }
    var tb = e.target.closest('[data-tab]'); if (tb) { setTab(tb.dataset.tab); return; }
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.dataset.act, id = b.dataset.id;
    if (act === 'ap-ack') { ackAnn(id, b); popNext(); return; }   // v14 popup
    if (act === 'ap-got') { popGot(id); return; }
    if (act === 'ap-open') { popOpen(id); return; }
    if (act === 'settings') { closeSheet(); setTab('set'); return; }   // v12
    if (act === 'cal-prev' || act === 'cal-next') { CALS.m = calMonthShift(CALS.m || today().slice(0, 7), act === 'cal-prev' ? -1 : 1); CALS.sel = CALS.m === today().slice(0, 7) ? today() : CALS.m + '-01'; renderCal(); return; }   // v12
    if (act === 'cal-today') { CALS.m = today().slice(0, 7); CALS.sel = today(); renderCal(); return; }
    if (act === 'cal-day') { CALS.sel = b.dataset.day; if (CALS.sel.slice(0, 7) !== CALS.m) CALS.m = CALS.sel.slice(0, 7); renderCal(); return; }
    else if (act === 'open-day') { S.sel = id; setTab('day'); }
    else if (act === 'day') { S.sel = id; renderDay(); if (!S.days[id]) A.call({ a: 'dd.day', id: id }).then(function (j) { S.days[id] = j.day; A.ls('cache.days', S.days); if (S.sel === id) renderDay(); }, function () {}); }
    else if (act === 'past') { S.past = !S.past; renderDay(); }
    else if (act === 'jump-tl') { var tl = $('#tl-card'); if (tl) tl.scrollIntoView({ behavior: 'smooth' }); }
    else if (act === 'arrive') arrive(b.dataset.key, false);
    else if (act && act.indexOf('np-') === 0) npAct(act, b, e);   // v17 notes & photos
    else if (act && act.indexOf('cd-') === 0) cdAct(act, b);      // v17 complete / reopen day
    else if (act === 'ann') { S.annOpen[id] = !S.annOpen[id]; renderHub(); }
    else if (act === 'cat') { S.docCat = b.dataset.cat; renderHub(); }
    else if (act === 'new-req') openRequest();
    else if (act === 'att-view') attView(b);
    else if (act === 'override-req') openOverride();
    else if (act === 'open-doc') { e.preventDefault(); openDoc(b.dataset.title, b.dataset.url, b.dataset.preview); }
    else if (act === 'doc-close') closeDoc();
    else if (act === 'decide') openDecide(id, b.dataset.kind);
    else if (act === 'ann-new') openAnnounce();
    else if (act === 'ann-edit') openAnnounce(id);
    else if (act === 'ann-ack') ackAnn(id, b);
    else if (act === 'sign-doc') openSign(id);
    else if (act === 'view-signed') viewSigned(id, +b.dataset.v || 0, b.dataset.title || 'Document');
    else if (act === 'fid-on') fidOnTap(b);
    else if (act === 'fid-off') faceIdOff().then(function () { toast('Face ID is off. Use your PIN.'); faceIdRender(); });
    else if (act === 'wel-fid') fidOnTap(b, function (ok) { if (ok) { b.textContent = 'On ✓'; b.classList.remove('primary'); b.disabled = true; } });
    else if (act === 'wel-push') welPush(b);
    else if (act === 'wel-skip') closeSheet();
    else if (act === 'cancel-req') cancelReq(id);
    else if (act === 'comp-new') compNew();                      // v18 comp time earned
    else if (act === 'comp-cancel') compCancel(id);
    else if (act === 'comp-decide') compDecide(id, b.dataset.kind);
    else if (act === 'adj-back') backNew(id);                    // v19 I'm back
    else if (act === 'adj-mu') muNew(id);                        // v19 made up time
    else if (act === 'adj-chg') chgNew(id);                      // v19 change an approved request
    else if (act === 'adj-cancel') adjCancel(b.dataset.ek, id);
    else if (act === 'adj-decide') adjDecide(id, b.dataset.kind, b.dataset.ek);
    else if (act === 'admin-add') adminAdd();
    else if (act === 'admin-phones') adminPhones();
    else if (act === 'admin-dd') adminDd(false);
    else if (act === 'admin-dd-change') adminDdChange();
    else if (act === 'revoke') { b.disabled = true; A.call({ a: 'admin.revoke', id: id }).then(function () { toast('Phone removed.'); adminPhones(); }, function (er) { b.disabled = false; toast(msg(er), true); }); }
    else if (act === 'cal-copy') calCopy();
    else if (act === 'lock-now') { closeSheet(); showLock(''); }
    else if (act === 'sign-out') signOut();
    else if (act === 'push-on') pushOn();
    else if (act === 'push-off') pushOff();
    else if (act === 'push-test') pushTest();
    else if (act === 'push-prefs-save') pushPrefsSave(false);
    else if (act === 'push-prefs-reset') pushPrefsSave(true);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { S.hiddenAt = Date.now(); return; }
    /* v21: every time the app comes back to the front -> Overview, however short the time away (quick switch, unlock).
       Exceptions: a push link (#go=) opens its own page; while a sheet or document is open or a field is being typed in, stay put and go to Overview the next time the app comes to the front once that is done. */
    S.hiddenAt = 0;
    pushRefresh('visible');                                      // v23c: quiet push subscription refresh (at most once every few hours; also while locked)
    if ($('#scr-main').hidden) return;                            // locked: the unlock (enterMain) opens on Overview
    overviewOnReturn();
    markRead();
    POP.session = {}; setTimeout(popCheck, 1200);                // v14: back on screen: an unconfirmed required announcement shows again
    if (S.drive && !S.wake && 'wakeLock' in navigator) navigator.wakeLock.request('screen').then(function (w) { S.wake = w; }, function () {});
    wake();                                                      // v6: check right away (and reconnect by itself)
  });
  window.addEventListener('pageshow', wake);
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);
  $('#offline-bar').addEventListener('click', tapReconnect);
  $('#toast').addEventListener('click', function () { if (this.dataset.retry) retryFailed(); });
  setInterval(function () { if (!document.hidden && S.tab === 'day' && !$('#scr-main').hidden && $('#sheet-wrap').hidden) { var d = currentDay(); if (d && d.date === today()) { var hero = $('#page-day .hero'); if (hero) { var tmp = document.createElement('div'); tmp.innerHTML = heroHtml(d, dayModel(d)); hero.replaceWith(tmp.firstChild); } } } }, 30000);

  /* ---------- boot ---------- */
  function boot() {
    buildPad($('[data-pad="pair"]'), pairDigit, function () { pairPin = pairPin.slice(0, -1); dots($('#pair-dots'), pairPin.length); });
    buildPad($('[data-pad="lock"]'), lockDigit, function () { lockPin = lockPin.slice(0, -1); dots($('#lock-dots'), lockPin.length); });
    $('#pair-next').addEventListener('click', pairNext);
    $('#pair-form').addEventListener('submit', function (e) { e.preventDefault(); pairNext(); });
    $('#pair-back').addEventListener('click', function () { $('#pair-step-code').hidden = false; $('#pair-step-pin').hidden = true; pairReset(); });
    $('#pair-code').addEventListener('input', function () {   // v8: 482-913 (6 digits); older ABCD-2345 codes still work
      var v = this.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      this.value = /^\d*$/.test(v) && v.length <= 6 ? (v.length > 3 ? v.slice(0, 3) + '-' + v.slice(3) : v) : (v.length > 4 ? v.slice(0, 4) + '-' + v.slice(4) : v);
    });
    $('#pair-letters').addEventListener('click', function () { var i = $('#pair-code'); i.setAttribute('inputmode', 'text'); i.placeholder = 'XXXX-XXXX'; i.focus(); });
    $('#lock-faceid').addEventListener('click', function () { lockFaceId(false); });
    $('#scr-lock').addEventListener('click', function (e) {      // v28.1: iPhone only starts Face ID after a touch, so a touch anywhere on the lock screen (except the keypad and Forgot PIN) starts it
      if (e.target.closest && e.target.closest('.keypad, #lock-forgot, #lock-faceid')) return;
      if ((A.ls('faceid') || {}).on) lockFaceId(false);
    });
    $('#lock-forgot').addEventListener('click', function () {
      openSheet('Forgot PIN?', '<p class="muted" style="margin:0">Ask the office for a new pairing code, then sign out here and pair again with a new PIN.</p><button type="button" class="btn warn block" id="fg-go">Sign out of this phone</button><button type="button" class="btn block" data-close-sheet>Back</button>');
      $('#fg-go').addEventListener('click', function () { A.forget(); closeSheet(); showPair(''); });
    });
    document.addEventListener('keydown', function (e) {
      if (!/^\d$/.test(e.key) && e.key !== 'Backspace') return;
      if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      var pad = !$('#scr-lock').hidden ? 'lock' : (!$('#pair-step-pin').hidden && !$('#scr-pair').hidden) ? 'pair' : null; if (!pad) return;
      var k = $('[data-pad="' + pad + '"] [data-k="' + (e.key === 'Backspace' ? 'del' : e.key) + '"]'); if (k) k.click();
    });
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(function () {});
    window.OHPApp = { npOpen: npOpen, npRender: npRender, loadStaff: loadStaff, feedDays: feedDays, state: S, refresh: refresh, renderAll: renderAll, setTab: setTab, lock: showLock, arrive: arrive, openRequest: openRequest, openSettings: openSettings, adminAdd: adminAdd, adminPhones: adminPhones, closeSheet: closeSheet, openAnnounce: openAnnounce, openSign: openSign, annPopup: popCheck, welcome: maybeWelcome, appleRoute: appleRoute, dayModel: dayModel };
    var gm = /[#&]go=(hub|cal|off|day)(?:&|$)/.exec(location.hash || '');
    if (gm) { S.go = gm[1]; if (!/[#&]c=/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} } }
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (ev) { var d = ev && ev.data; if (d && d.type === 'ohp-go' && /^(hub|cal|off|day)$/.test(d.go)) { S.go = d.go; applyGo(); if (!$('#scr-main').hidden) refresh(false); } });
    var hasHash = /[#&]c=/.test(location.hash);
    initPair();
    if (A.ls('token') && !hasHash) {
      if (A.getSession()) { S.me = A.ls('me'); enterMain(true); }
      else showLock('', true);
    } else showPair('');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
