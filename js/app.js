/* District Day Planner: demo UI. Vanilla JS, no build step. */
(function () {
  'use strict';
  var E = window.DDPEngine, Store = window.DDPStore;
  var LOCS = {
    home: { id: 'home', label: 'Home', addr: 'N9048 Fox Farm Road, Tripoli, WI 54564', lat: 45.4434, lon: -90.0220,
      note: 'Confirmed pin 45.4434, \u221290.0220. Address: N9048 Fox Farm Road, Tripoli, WI 54564.' },
    pr: { id: 'pr', label: 'Park and ride (Madison)', addr: 'American Center park and ride, US 151 / American Pkwy, Madison, WI (near 1702 Willow Rock Road, Madison, WI 53718)', lat: 43.1478, lon: -89.2863,
      note: 'WisDOT park and ride lot 13-04 "Madison, American Center" (US 151 / American Parkway), GPS 43.1478, -89.2863 from wisconsindot.gov. About 2 miles from the Willow Rock Road apartment (geocoded 43.1219, -89.2847).' }
  };
  var CH = window.DDP_CHARGERS || [];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return 'm' + Math.random().toString(36).slice(2, 9); }
  /* v10 HideDeleted: every day gets its own id (uid) when it is made or finalized. It is saved in the finalized copy, so the phone app and the
     calendar can tell "this finalized day" from "a new day on the same date". Deleting a day adds it to state.deleted (see js/store.js). */
  function dayUid() { return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function markDeleted(d) {
    if (!d || !S) return;
    if (!d.uid) d.uid = dayUid();
    if (!Array.isArray(S.deleted)) S.deleted = [];
    S.deleted.push({ id: String(d.id || d.date), uid: d.uid, at: Date.now() });
    var cutoff = Date.now() - 120 * 86400000;
    S.deleted = S.deleted.filter(function (t) { return t && t.at > cutoff; }).slice(-300);
  }
  var ICON = {
    up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
    down: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    del: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>'
  };

  ICON.grip = '<svg width="16" height="22" viewBox="0 0 16 22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="5" r="1.6"/><circle cx="11" cy="5" r="1.6"/><circle cx="5" cy="11" r="1.6"/><circle cx="11" cy="11" r="1.6"/><circle cx="5" cy="17" r="1.6"/><circle cx="11" cy="17" r="1.6"/></svg>';
  ICON.lock = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  ICON.chevDown = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  ICON.chevUp = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';

  /* ---------- dates ---------- */
  function ctToday() { var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); return p; }
  function addDays(ds, n) { var p = ds.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)); return d.toISOString().slice(0, 10); }
  function longDate(ds) { var p = ds.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); }
  function shortDate(ds) { var p = ds.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); }
  function hm(min) { var x = Math.round(min), hh = String(Math.floor(x / 60) % 24); return ('0' + hh).slice(-2) + ':' + ('0' + (x % 60)).slice(-2); }

  /* ---------- state ---------- */
  var S, plan = null, calcToken = 0, routeMode = '', geoQueue = Promise.resolve(), lastGeoAt = 0, cacheLegs = {};
  function settings() { var o = {}, s = S.settings || {}; Object.keys(E.DEFAULTS).forEach(function (k) { o[k] = s[k] != null ? s[k] : E.DEFAULTS[k]; }); o.override = !!s.override; o.preparedBy = s.preparedBy || ''; return o; }
  function vehLabel(v, longName) {
    if (v === 'tesla') return longName ? 'Tesla (2026 Model Y Dual Motor)' : 'Tesla';
    return 'Gas car';
  }
  function cur() { return (S && S.current && S.days) ? S.days[S.current] : null; }
  var lastEditAt = 0;
  function noteEdit() { lastEditAt = Date.now(); }
  function touch(day) { var d = day || cur(); if (d) d.updatedAt = Date.now(); noteEdit(); setSync('saving'); Store.save(); }
  function newDay(date) {
    var id = date || addDays(ctToday(), 7);
    while (S.days[id] && S.days[id].meetings.length) id = addDays(id, 1);
    var d = { id: id, date: id, uid: dayUid(), title: '', start: 'home', end: 'home', vehicle: 'gas', startPct: null, meetings: [], breaks: [], charges: [], order: [], finalized: null, updatedAt: Date.now() };
    S.days[id] = d; S.current = id; return d;
  }
  function sampleDay(kind) {
    var date = addDays(ctToday(), 7), d = S.days[date];
    if (d && d.meetings.length && !confirm('Replace the day planned for ' + shortDate(date) + ' with the sample?')) return;
    if (d) markDeleted(d);   // v10: the replaced day is a deleted day
    var M = function (title, desc, wear, addr, lat, lon, time, dur, notes) { return { id: uid(), title: title, desc: desc, wear: wear, addr: addr, lat: lat, lon: lon, geoAddr: addr, geoNote: 'Sample coordinates (town center)', time: time, dur: dur, notes: notes || '' }; };
    d = { id: date, date: date, uid: dayUid(), title: kind === 'madison' ? 'SAMPLE: Madison session day' : 'SAMPLE: AD35 district day', start: 'home', end: 'home', vehicle: 'tesla', startPct: null, finalized: null, updatedAt: Date.now(), sample: true, meetings: kind === 'madison' ? [
      M('SAMPLE Committee briefing', 'Sample entry: briefing with committee staff.', 'Business formal', 'Madison, WI (sample address)', 43.0747, -89.3842, '11:00', 90, 'Bring the session briefing binder. Confirm the room with committee staff on arrival.'),
      M('SAMPLE Stakeholder lunch', 'Sample entry: lunch meeting with a local group.', 'Business casual', 'Madison, WI (sample address, east side)', 43.0995, -89.3300, '14:30', '', 'Confirm the guest list with the host the morning of. Leave time to walk back to the car.')
    ] : [
      M('SAMPLE Coffee with constituents', 'Sample entry: open coffee hour.', 'Business casual, name tag', 'Tomahawk, WI (sample address)', 45.4719, -89.7298, '09:00', 60, 'Bring extra business cards. Ask about the library board vacancy.'),
      M('SAMPLE Chamber lunch', 'Sample entry: Chamber of Commerce member lunch.', 'Business casual', 'Merrill, WI (sample address)', 45.1805, -89.6837, '12:00', 75, 'Confirm the lunch count with the Chamber office the day before.'),
      M('SAMPLE County board visit', 'Sample entry: courthouse visit, no duration entered on purpose.', 'Business formal', 'Antigo, WI (sample address)', 45.1400, -89.1537, '15:00', '', 'Get a copy of the latest county highway resolution.')
    ] };
    d.breaks = kind === 'madison' ? [
      { id: uid(), type: 'lunch', startMode: 'time', time: '13:00', afterId: '', dur: 45, addr: '', notes: 'Sample lunch between the briefing and the afternoon meeting.', lat: null, lon: null }
    ] : [
      { id: uid(), type: 'lunch', startMode: 'after', time: '', afterId: d.meetings[0].id, dur: 45, addr: '', notes: 'Sample lunch after the morning coffee hour.', lat: null, lon: null }
    ];
    S.days[date] = d; S.current = date; touch(); openEditor(date);
  }

  /* ---------- sync badge ---------- */
  function isLiveGoogle() {
    var b = Store.backend && Store.backend();
    return !!(b && typeof b.finalize === 'function');
  }
  function setSync(s, extra) {
    var el = $('#sync-pill'); if (!el) return;
    if (s === 'err') {
      el.textContent = 'Not saved: ' + (extra || '');
      el.className = 'badge bad';
      return;
    }
    if (!isLiveGoogle()) {
      el.className = 'badge ovr';
      el.innerHTML = 'Not connected — saved in this browser only · <button type="button" data-section="settings">Settings</button>';
      return;
    }
    el.textContent = s === 'saving' ? 'Saving…' : 'Saved to Google';
    el.className = 'badge ' + (s === 'saving' ? 'off' : 'ok');
  }
  Store.onChange(function (e) {
    if (e.error) setSync('err', e.error);
    else if (e.saved || e.pulled) {
      setSync('saved');
      if (e.merged) toast('Merged with changes saved from another device');
      if (e.saved) renderDaysList();
    }
  });

  /* ---------- navigation ---------- */
  function show(sec) {
    if (sec === 'days') sec = 'plan';
    $$('[data-section-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-section-panel') !== sec; });
    $$('.nav-btn[data-section]').forEach(function (b) { var on = b.getAttribute('data-section') === sec; b.classList.toggle('is-active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (sec === 'plan') showPlanList();
    if (sec === 'itin') { ensureItinId(); renderItin(); if (itinId) loadItinPlan(itinId); else scheduleMapFit(); } if (sec === 'settings') renderSettings();
    if (sec === 'chargers') slRenderPage('charger'); if (sec === 'meetlocs') slRenderPage('meet');   // v9
    var m = $('#main'); if (m) m.scrollTop = 0;
  }
  function showPlanList() {
    var list = $('#plan-list'), ed = $('#plan-editor');
    if (list) list.hidden = false; if (ed) ed.hidden = true;
    $$('[data-section-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-section-panel') !== 'plan'; });
    $$('.nav-btn[data-section]').forEach(function (b) { var on = b.getAttribute('data-section') === 'plan'; b.classList.toggle('is-active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    renderDaysList();
    var m = $('#main'); if (m) m.scrollTop = 0;
  }
  function openEditor(id) {
    if (id) S.current = id;
    if (!cur()) return;
    if (!cur().breaks) cur().breaks = [];
    collapsed = {};
    var list = $('#plan-list'), ed = $('#plan-editor');
    if (list) list.hidden = true; if (ed) ed.hidden = false;
    $$('[data-section-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-section-panel') !== 'plan'; });
    $$('.nav-btn[data-section]').forEach(function (b) { var on = b.getAttribute('data-section') === 'plan'; b.classList.toggle('is-active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    renderPlan(); renderEditorFinalize(); recalc(true);
    var m = $('#main'); if (m) m.scrollTop = 0;
  }
  function saveAndReturn() {
    flushMeetings(); flushBreaks(); flushCharges();
    if (cur()) touch();
    toast('Day saved.');
    showPlanList();
  }
  function toast(msg) { var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600); }

  /* ---------- geocoding + routing ---------- */
  /* Nominatim (1 req/s) -> Photon (CORS) -> US Census (JSONP; the JSON API has no CORS headers). */
  function fetchJson(url, ms) {
    return new Promise(function (resolve, reject) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, ms || 8000);
      fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) {
        if (done) return; if (!r.ok) throw new Error('http ' + r.status); return r.json();
      }).then(function (j) { if (!done) { done = true; clearTimeout(t); resolve(j); } }, function (err) { if (!done) { done = true; clearTimeout(t); reject(err); } });
    });
  }
  function censusJsonp(q) {
    return new Promise(function (resolve, reject) {
      var name = 'ddpGeo' + Date.now() + Math.floor(Math.random() * 1e6);
      var s = document.createElement('script');
      var timer = setTimeout(function () { cleanup(); reject(new Error('timeout')); }, 8000);
      function cleanup() { clearTimeout(timer); try { delete window[name]; } catch (e) { window[name] = undefined; } if (s.parentNode) s.parentNode.removeChild(s); }
      window[name] = function (data) { cleanup(); resolve(data); };
      s.onerror = function () { cleanup(); reject(new Error('jsonp')); };
      s.src = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&callback=' + name + '&address=' + encodeURIComponent(q);
      document.head.appendChild(s);
    });
  }
  function tokens(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(function (w) {
      return w.length >= 3 && !/^(the|and|for|street|road|avenue|drive|lane|court|boulevard|place|township|county|wisconsin)$/.test(w);
    });
  }
  function plausible(q, r) {
    if (!r || !isFinite(r.lat) || !isFinite(r.lon)) return null;
    if (r.country && !/^us$|united states/i.test(r.country)) return null;
    var qt = tokens(q), name = r.name || '';
    if (!qt.length) return r;
    var hit = qt.some(function (w) { return name.toLowerCase().indexOf(w) >= 0; });
    return hit ? r : null;
  }
  /* v8 GeoFix: a numbered street address ("304 Kaphaem Rd, Tomahawk") is looked up in the US Census geocoder first (house-level).
     If the street isn't found, close spellings that OpenStreetMap knows near there are tried (Kaphem -> Kaphaem). A match on the
     street only (no house number) is kept but marked Approximate, so it shows in the planner. */
  function parseNominatim(j) {
    var x = j && j[0]; if (!x) return null; var ad = x.address || {};
    return { lat: +x.lat, lon: +x.lon, name: x.display_name, country: x.display_name, src: 'Nominatim', house: !!ad.house_number, street: ad.road || '' };
  }
  function parsePhotonF(f) {
    if (!f || !f.geometry || !f.geometry.coordinates) return null;
    var c = f.geometry.coordinates, p = f.properties || {};
    var name = [p.name, [p.housenumber, p.street].filter(Boolean).join(' '), p.city, p.state, p.postcode].filter(Boolean).join(', ');
    return { lat: +c[1], lon: +c[0], name: name || 'Match', country: p.countrycode || p.country, src: 'Photon', house: !!p.housenumber, street: p.street || (p.osm_key === 'highway' ? p.name : '') || '' };
  }
  function parsePhoton(j) { return parsePhotonF(j && j.features && j.features[0]); }
  function parseCensus(j) {
    var m = j && j.result && j.result.addressMatches && j.result.addressMatches[0];
    if (!m || !m.coordinates) return null;
    return { lat: +m.coordinates.y, lon: +m.coordinates.x, name: m.matchedAddress, src: 'US Census', house: true };
  }
  var HOUSE_RE = /^\s*([NSEW]?\d+[A-Za-z]?)\s+([A-Za-z].*)$/;
  function splitAddr(q) {
    var parts = String(q || '').split(','), m = HOUSE_RE.exec(parts[0] || '');
    return m ? { num: m[1], street: m[2].trim(), rest: parts.slice(1).join(',').trim() } : null;
  }
  function streetCore(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(road|rd|street|st|avenue|ave|drive|dr|lane|ln|court|ct|boulevard|blvd|way|trail|trl|place|pl|circle|cir|parkway|pkwy|north|south|east|west|n|s|e|w)\b/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function lev(a, b) {
    var m = a.length, n = b.length, d = [], i, j; for (i = 0; i <= m; i++) d[i] = [i]; for (j = 1; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  function censusOne(q) { return censusJsonp(q).then(parseCensus).catch(function () { return null; }); }
  function nominatimOne(q) {
    var wait = Math.max(0, 1100 - (Date.now() - lastGeoAt)); lastGeoAt = Date.now() + wait;
    return new Promise(function (r) { setTimeout(r, wait); }).then(function () {
      return fetchJson('https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&countrycodes=us&q=' + encodeURIComponent(q)).then(parseNominatim);
    }).catch(function () { return null; });
  }
  function photonAll(q) {
    return fetchJson('https://photon.komoot.io/api/?limit=5&lang=en&q=' + encodeURIComponent(q)).then(function (j) {
      return ((j && j.features) || []).map(parsePhotonF).filter(Boolean);
    }).catch(function () { return []; });
  }
  function geocodeHouse(q, A) {   // numbered street address
    return censusOne(q).then(function (r) { if (r) return r;
      return nominatimOne(q).then(function (r1) {
        r1 = plausible(q, r1); if (r1 && r1.house) return r1;
        return photonAll(q).then(function (list) {
          var r2 = list.map(function (x) { return plausible(q, x); }).filter(Boolean)[0] || null;
          if (r2 && r2.house) return r2;
          var want = streetCore(A.street), seen = {}, cands = [];
          [r1].concat(list).forEach(function (x) {
            var nm = x && x.street; if (!nm) return; var core = streetCore(nm);
            if (!core || core === want || seen[core] || lev(core, want) > 2) return;
            seen[core] = 1; cands.push(nm);
          });
          var chain = Promise.resolve(null);
          cands.slice(0, 3).forEach(function (nm) {
            chain = chain.then(function (hit) { if (hit) return hit;
              return censusOne(A.num + ' ' + nm + (A.rest ? ', ' + A.rest : '')).then(function (c) { if (c) c.fixed = nm; return c; });
            });
          });
          return chain.then(function (hit) {
            if (hit) return hit;
            var near = r1 || r2; if (near) near.approx = true;   // street only: keep it, but mark Approximate
            return near;
          });
        });
      });
    });
  }
  function geocodeOne(q) {
    var A = splitAddr(q);
    if (A) return geocodeHouse(q, A);
    return nominatimOne(q).then(function (r) { return plausible(q, r); }).then(function (r) {
      if (r) return r;
      return fetchJson('https://photon.komoot.io/api/?limit=1&lang=en&q=' + encodeURIComponent(q)).then(parsePhoton).then(function (r2) { return plausible(q, r2); }).catch(function () { return null; });
    }).then(function (r) {
      if (r) return r;
      return censusJsonp(q).then(parseCensus).then(function (r2) { return plausible(q, r2); }).catch(function () { return null; });
    });
  }
  function geocode(q) {
    q = String(q || '').trim();
    var tries = [q];
    if (!/,\s*WI\b|\bwisco/i.test(q)) tries.push(q + ', WI');
    var parts = q.split(',');
    if (parts.length > 2) tries.push(parts.slice(1).join(',').trim());
    var run = function () {
      var chain = Promise.resolve(null);
      tries.forEach(function (t, i) {
        chain = chain.then(function (res) { if (res && !res.approx) return res;
          return geocodeOne(t).then(function (r) { if (r && i > 0 && i === tries.length - 1 && parts.length > 2) r.approx = true; if (r && i > 0) r.partial = !!r.approx; return (r && (!res || !r.approx)) ? r : res; });
        });
      });
      return chain;
    };
    geoQueue = geoQueue.then(run, run); return geoQueue;
  }
  function geoNoteOf(r) { return (r.approx || r.partial ? 'Approximate: ' : 'Match: ') + r.name + (r.fixed ? ' (spelling: ' + r.fixed + ')' : '') + (r.src ? ' (' + r.src + ')' : '') + (r.approx ? ' \u00b7 street only, house number not found' : ''); }
  /* v8: shown as Approximate when the lookup said so, or (older saved stops) when a numbered address matched without its house number */
  function isApprox(x) {
    if (!x || x.lat == null) return false;
    if (x.geoApprox || /^Approximate:/.test(String(x.geoNote || ''))) return true;
    var A = splitAddr(x.geoAddr || x.addr), note = String(x.geoNote || '');
    if (!A || !/^Match:/.test(note) || /US Census|Sample coordinates/.test(note)) return false;
    return note.toLowerCase().indexOf(String(A.num).toLowerCase() + ' ') < 0;
  }
  function approxBadge(x, id) { return '<span class="badge ovr geo-status" data-relocate="' + h(id || x.id || '') + '" role="button" tabindex="0" title="' + h((x.geoNote || '') + ' \u00b7 Click to look it up again') + '">Approximate, check address</span>'; }
  function legRoute(a, b) {
    if (a && b && Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) {
      return Promise.resolve({ miles: 0, minutes: 0, pts: [[a[0], a[1]]], estimate: false });
    }
    var o = settings(), key = [a[0], a[1], b[0], b[1]].map(function (x) { return x.toFixed(4); }).join(',');
    if (cacheLegs[key]) return Promise.resolve(cacheLegs[key]);
    var timeout = new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, 9000); });
    return Promise.race([E.osrmLeg(a, b, function (u) { return fetch(u); }, o), timeout]).catch(function () { return E.straightLeg(a, b, o); }).then(function (l) { cacheLegs[key] = l; return l; });
  }
  function ensureBreaks(d) { if (d && !d.breaks) d.breaks = []; return d && d.breaks ? d.breaks : []; }
  function breakLabel(b) { return (b && b.type === 'lunch') ? 'Lunch' : 'Break'; }
  function nodesFor(d) {
    if (Array.isArray(d.order) || (d.charges && d.charges.length)) return orderedNodes(d);
    return legacyNodesFor(d);
  }
  function legacyNodesFor(d) {
    var warns = [], st = routeLoc(d, 'start', warns), en = routeLoc(d, 'end', warns), nodes = [{ kind: 'start', label: st.label, addr: st.addr, lat: st.lat, lon: st.lon }], skipped = [];
    var meetNodes = [];
    d.meetings.forEach(function (m, i) {
      var t = E.parseHM(m.time);
      if (m.lat != null && t != null) meetNodes.push({ kind: 'meeting', label: m.title || 'Meeting ' + (i + 1), addr: m.addr, lat: m.lat, lon: m.lon, ref: { id: m.id, title: m.title, time: t, dur: m.dur === '' ? null : m.dur, m: m }, _i: i });
      else skipped.push(m.title || 'Meeting ' + (i + 1));
    });
    var mid = [];
    meetNodes.forEach(function (n) { mid.push(n); });
    var placed = [];
    ensureBreaks(d).forEach(function (b) {
      var br = {
        kind: 'break',
        label: breakLabel(b),
        addr: b.addr || '',
        lat: b.lat, lon: b.lon,
        ref: { id: b.id, type: b.type, time: E.parseHM(b.time), dur: b.dur === '' ? null : b.dur, startMode: b.startMode, afterId: b.afterId, notes: b.notes, addr: b.addr, b: b }
      };
      var idx;
      if (b.startMode === 'after' && b.afterId) {
        idx = -1;
        for (var i = 0; i < mid.length; i++) if (mid[i].kind === 'meeting' && mid[i].ref.id === b.afterId) idx = i;
        if (idx < 0) { skipped.push(breakLabel(b) + ' (after a meeting that is not in the route yet)'); return; }
        var atAfter = idx + 1;
        while (atAfter < mid.length && mid[atAfter].kind === 'break') atAfter++;
        mid.splice(atAfter, 0, br);
      } else if (E.parseHM(b.time) != null) {
        var tm = E.parseHM(b.time), at = mid.length;
        for (var j = 0; j < mid.length; j++) {
          if (mid[j].kind === 'meeting' && mid[j].ref.time > tm) { at = j; break; }
          if (mid[j].kind === 'meeting') at = j + 1;
        }
        mid.splice(at, 0, br);
      } else {
        skipped.push(breakLabel(b) + ' (set a start time or “after meeting”)');
        return;
      }
      placed.push(br);
    });
    // Fill coords for breaks with no location: stay at the previous point so no extra drive is added.
    var prev = nodes[0];
    mid.forEach(function (n) {
      if (n.kind === 'break' && (n.lat == null || n.lon == null)) { n.lat = prev.lat; n.lon = prev.lon; if (!n.addr) n.addr = prev.addr; }
      nodes.push(n); prev = n;
    });
    nodes.push({ kind: 'end', label: en.label, addr: en.addr, lat: en.lat, lon: en.lon });
    return { nodes: nodes, skipped: skipped, warns: warns };
  }
  /* ---------- v7 DragStops: day plan list (Start pinned first, End pinned last) ---------- */
  /* Additive, optional day fields: order (ids), charges (manual charging stops), startCustom/endCustom.
     Additive optional setting: places (saved start/end locations). Days without day.order use the
     exact v6 placement, so old saved days load and print the same. Collapsed state is UI-only. */
  function ensureCharges(d) { if (d && !d.charges) d.charges = []; return d && d.charges ? d.charges : []; }
  function placesList() { var s = (S && S.settings) || {}; return Array.isArray(s.places) ? s.places : []; }
  /* ---------- v9 SavedLists: Chargers page and Meeting locations page ----------
     Two SEPARATE shared lists in the planner settings blob (same place as saved start/end locations):
       settings.savedChargers  / settings.savedChargersHidden    (charging stops only)
       settings.savedMeetLocs  / settings.savedMeetLocsHidden    (meetings only)
     Entry: { id, name, addr, lat, lon, geoNote, geoApprox, addedAt, updatedAt }. Hidden: [address keys] of list entries removed,
     so a stop in an older day does not bring a removed entry back. The lists never change a day: picking copies name/address/
     coordinates into the stop; editing or removing a list entry only edits the list. Seed (read-only): charging stops already in
     stored days appear on Chargers, meetings on Meeting locations, until edited or removed. */
  var SL = {
    charger: { saved: 'savedChargers', hidden: 'savedChargersHidden', box: '#sl-chargers', one: 'charger', many: 'saved chargers', page: 'chargers' },
    meet: { saved: 'savedMeetLocs', hidden: 'savedMeetLocsHidden', box: '#sl-meetlocs', one: 'meeting location', many: 'saved meeting locations', page: 'meetlocs' }
  };
  function slKey(addr) { return String(addr || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function slSettings(kind) {
    var k = SL[kind]; if (!S.settings) S.settings = {};
    if (!Array.isArray(S.settings[k.saved])) S.settings[k.saved] = [];
    if (!Array.isArray(S.settings[k.hidden])) S.settings[k.hidden] = [];
    return S.settings;
  }
  function slSeed(kind) {   // read-only scan of stored days
    var out = [], seen = {};
    Object.keys((S && S.days) || {}).sort().forEach(function (dk) {
      var d = S.days[dk]; if (!d) return;
      var items = kind === 'charger' ? (Array.isArray(d.charges) ? d.charges : []) : (Array.isArray(d.meetings) ? d.meetings : []);
      items.forEach(function (x) {
        var addr = String((x && x.addr) || '').trim(), key = slKey(addr);
        if (!key || seen[key]) return;
        seen[key] = 1;
        var name = kind === 'meet' && String(x.title || '').trim() ? String(x.title).trim() : addr;
        out.push({ id: 'seed:' + kind + ':' + key, name: name, addr: addr, lat: x.lat == null ? null : x.lat, lon: x.lon == null ? null : x.lon, geoNote: x.geoNote || '', geoApprox: !!x.geoApprox, seed: true });
      });
    });
    return out;
  }
  function slList(kind) {
    var k = SL[kind], s = (S && S.settings) || {};
    var saved = Array.isArray(s[k.saved]) ? s[k.saved] : [], hidden = Array.isArray(s[k.hidden]) ? s[k.hidden] : [];
    var byKey = {}, order = [];
    saved.forEach(function (c) { var key = slKey(c.addr) || ('id:' + c.id); if (byKey[key]) return; byKey[key] = c; order.push(key); });
    slSeed(kind).forEach(function (c) { var key = slKey(c.addr); if (byKey[key] || hidden.indexOf(key) >= 0) return; byKey[key] = c; order.push(key); });
    return order.map(function (key) { return byKey[key]; }).filter(function (c) { return hidden.indexOf(slKey(c.addr)) < 0; })
      .sort(function (a, b) { return String(a.name || a.addr).localeCompare(String(b.name || b.addr)); });
  }
  function slFind(kind, id) { var l = slList(kind); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function slUpsert(kind, entry, matchAddr) {   // writes a list entry (never a day). matchAddr: address key to replace (edit of a seeded entry)
    var st = slSettings(kind), k = SL[kind], key = slKey(matchAddr == null ? entry.addr : matchAddr), found = null;
    st[k.saved].forEach(function (c) { if (slKey(c.addr) === key) found = c; });
    if (found) { ['name', 'addr', 'lat', 'lon', 'geoNote', 'geoApprox'].forEach(function (f) { if (f in entry) found[f] = entry[f]; }); found.updatedAt = Date.now(); }
    else { entry.id = entry.id && entry.id.indexOf('seed:') !== 0 ? entry.id : (kind === 'charger' ? 'ch' : 'ml') + uid(); entry.addedAt = entry.addedAt || Date.now(); st[k.saved].push(entry); }
    var hi = st[k.hidden].indexOf(slKey(entry.addr)); if (hi >= 0) st[k.hidden].splice(hi, 1);
    return found || entry;
  }
  function slSaveOnly() { noteEdit(); setSync('saving'); Store.save(); }   // saves settings without touching any day's updatedAt
  function slIsKind(kind, x) {
    var d = cur(); if (!d || !x) return false;
    return kind === 'charger' ? !!(Array.isArray(d.charges) && d.charges.indexOf(x) >= 0) : !!(Array.isArray(d.meetings) && d.meetings.indexOf(x) >= 0);
  }
  function slRemember(kind, x) {   // a charging stop / meeting whose location was found is added to ITS OWN list once
    var addr = String((x && x.addr) || '').trim(), key = slKey(addr);
    if (!key) return false;
    var list = slList(kind), i, have = null;
    for (i = 0; i < list.length; i++) if (slKey(list[i].addr) === key) have = list[i];
    if (have && !(have.lat == null && x.lat != null)) return false;
    if (have && have.seed) return false;   // already shown from an older day
    var name = have ? (have.name || addr) : (kind === 'meet' && String(x.title || '').trim() ? String(x.title).trim() : addr);
    slUpsert(kind, { name: name, addr: addr, lat: x.lat, lon: x.lon, geoNote: x.geoNote || '', geoApprox: !!x.geoApprox });
    slSaveOnly(); slRenderAll();
    return true;
  }
  function slPickerHtml(kind, x) {
    var list = slList(kind), key = slKey(x.addr), k = SL[kind];
    var opts = '<option value="">' + (list.length ? (kind === 'charger' ? 'Choose a saved charger\u2026' : 'Choose a saved meeting location\u2026') : 'No ' + k.many + ' yet') + '</option>' +
      list.map(function (c) {
        var nm = c.name || c.addr, extra = (c.addr && slKey(nm) !== slKey(c.addr)) ? ' \u2014 ' + c.addr : '';
        return '<option value="' + h(c.id) + '"' + (key && slKey(c.addr) === key ? ' selected' : '') + '>' + h(nm + extra) + '</option>';
      }).join('');
    var label = kind === 'charger' ? 'Saved charger' : 'Saved meeting location';
    var hint = kind === 'charger' ? 'optional \u2014 pick one, or type a new location under Location; a new one is saved to Chargers'
      : 'optional \u2014 fills in the address (and the meeting title only if it is blank); a new meeting address is saved to Meeting locations';
    return '<div class="field sl-pick"><label>' + label + ' <span class="opt">' + hint + '</span></label>' +
      '<select data-slpick="' + kind + '"' + (list.length ? '' : ' disabled') + '>' + opts + '</select></div>';
  }
  function slSyncInputs(el, attrs) {   // put data values into the inputs before renderDayPlan() reads the inputs back
    Object.keys(attrs).forEach(function (a) { var inp = el.querySelector('[' + a + ']'); if (inp) inp.value = attrs[a] == null ? '' : attrs[a]; });
  }
  function slPick(sel) {
    var kind = sel.getAttribute('data-slpick'), d = cur(); if (!d) return;
    var loc = slFind(kind, sel.value); if (!loc) return;
    flushMeetings(); flushBreaks(); flushCharges();
    if (kind === 'charger') {
      var ce = sel.closest('.chg[data-cid]'); var c = ce && (d.charges || []).filter(function (x) { return x.id === ce.getAttribute('data-cid'); })[0]; if (!c) return;
      c.addr = loc.addr || loc.name || '';
      c.lat = loc.lat == null ? null : loc.lat; c.lon = loc.lon == null ? null : loc.lon;
      c.geoAddr = c.lat == null ? '' : c.addr; c.geoNote = loc.geoNote || ''; c.geoApprox = !!loc.geoApprox; c.geoSeq = (c.geoSeq || 0) + 1;
      slSyncInputs(ce, { 'data-cf="addr"': c.addr });
      touch(); renderDayPlan(); recalc(true);
      if (c.lat == null) scheduleLocate(c, true);
    } else {
      var me = sel.closest('.meeting[data-mid]'); var m = me && d.meetings.filter(function (x) { return x.id === me.getAttribute('data-mid'); })[0]; if (!m) return;
      if (String(loc.name || '').trim() && !String(m.title || '').trim()) m.title = loc.name;   // v9b: fill the title from the saved name only if the title is blank; a typed title is never overwritten. Name, address and coordinates only; description, notes, wear, time and length stay as they were
      m.addr = loc.addr || '';
      m.lat = loc.lat == null ? null : loc.lat; m.lon = loc.lon == null ? null : loc.lon;
      m.geoAddr = m.lat == null ? '' : m.addr; m.geoNote = loc.geoNote || ''; m.geoApprox = !!loc.geoApprox; m.geoSeq = (m.geoSeq || 0) + 1;
      slSyncInputs(me, { 'data-f="title"': m.title, 'data-f="addr"': m.addr });
      touch(); renderDayPlan(); recalc(true);
      if (m.lat == null) scheduleLocate(m, true);
    }
  }

  /* pages */
  var slEdit = null;   // { kind, id } of the list entry being edited
  function slRenderAll() { slRenderPage('charger'); slRenderPage('meet'); }
  function slRenderPage(kind) {
    var k = SL[kind], box = $(k.box); if (!box) return;
    var list = slList(kind);
    var html = list.map(function (c) {
      var nm = c.name || c.addr, sub = (c.addr && slKey(nm) !== slKey(c.addr)) ? c.addr : '';
      var badge = c.lat == null ? ' <span class="badge off">Not located</span>' : (isApprox(c) ? ' <span class="badge ovr">Approximate</span>' : '');
      if (slEdit && slEdit.kind === kind && slEdit.id === c.id) {
        return '<div class="saved-item sl-editing"><div class="grid2" style="flex:1 1 auto">' +
          '<div class="field"><label>Name</label><input type="text" data-sl-edit-name value="' + h(nm) + '"></div>' +
          '<div class="field"><label>Address</label><input type="text" data-sl-edit-addr value="' + h(c.addr) + '"></div></div>' +
          '<div class="saved-acts"><button type="button" class="primary sm-btn" data-sl-save="' + kind + '" data-id="' + h(c.id) + '">Save</button><button type="button" class="ghost sm-btn" data-sl-cancel="1">Cancel</button></div></div>';
      }
      return '<div class="saved-item"><div><div class="nm">' + h(nm) + badge + '</div>' + (sub ? '<div class="e-sub">' + h(sub) + '</div>' : '') + '</div>' +
        '<div class="saved-acts"><button type="button" class="ghost sm-btn" data-sl-edit="' + kind + '" data-id="' + h(c.id) + '">Edit</button>' +
        '<button type="button" class="icon-btn del" data-sl-remove="' + kind + '" data-id="' + h(c.id) + '" title="Remove from ' + k.many + '">' + ICON.del + '</button></div></div>';
    }).join('');
    if (!list.length) html = '<p class="muted small-note" style="margin:0">No ' + k.many + ' yet. Add one above, or add a ' + (kind === 'charger' ? 'charging stop' : 'meeting') + ' with a location in a day.</p>';
    box.innerHTML = html + '<p class="muted small-note">' + (kind === 'charger' ? 'Charging stops' : 'Meetings') + ' in days that already use one of these keep their own name and address when it is edited or removed here.</p>';
    var inp = $('[data-sl-edit-name]', box); if (inp) inp.focus();
  }
  function slStatus(kind, text, cls) {
    var el = $('#sl-add-status-' + kind); if (!el) return;
    el.textContent = text || ''; el.className = 'badge ' + (cls || 'off'); el.hidden = !text;
  }
  function slAdd(kind) {
    var n = $('#sl-add-name-' + kind), a = $('#sl-add-addr-' + kind);
    var name = n ? n.value.trim() : '', addr = a ? a.value.trim() : '';
    if (!addr) { toast('Type the address first.'); if (a) a.focus(); return; }
    var key = slKey(addr), list = slList(kind), i;
    for (i = 0; i < list.length; i++) if (slKey(list[i].addr) === key) { toast('That address is already on this list.'); return; }
    slStatus(kind, 'Locating\u2026', 'off');
    geocode(addr).then(function (r) {
      slUpsert(kind, { name: name || addr, addr: addr, lat: r ? r.lat : null, lon: r ? r.lon : null, geoNote: r ? geoNoteOf(r) : 'Couldn\u2019t find, check address', geoApprox: !!(r && (r.approx || r.partial)) });
      slSaveOnly(); if (n) n.value = ''; if (a) a.value = '';
      slStatus(kind, r ? (r.approx || r.partial ? 'Added. Approximate, check address' : 'Added. Located') : 'Added. Couldn\u2019t find the address', r && !(r.approx || r.partial) ? 'ok' : 'ovr');
      slRenderPage(kind); if (cur()) renderDayPlan();
    }, function () {
      slUpsert(kind, { name: name || addr, addr: addr, lat: null, lon: null, geoNote: 'Couldn\u2019t find, check address', geoApprox: false });
      slSaveOnly(); slStatus(kind, 'Added. Address lookup failed', 'ovr'); slRenderPage(kind);
    });
  }
  function slSaveEdit(kind, id) {
    var c = slFind(kind, id); if (!c) return;
    var panel = $(SL[kind].box), n = $('[data-sl-edit-name]', panel), a = $('[data-sl-edit-addr]', panel);
    var name = n ? n.value.trim() : '', addr = a ? a.value.trim() : '';
    if (!name && !addr) { toast('Type a name or address first.'); return; }
    var oldAddr = c.addr, addrChanged = slKey(addr) !== slKey(oldAddr);
    var entry = { name: name || addr, addr: addr || oldAddr };
    if (!addrChanged) { entry.lat = c.lat == null ? null : c.lat; entry.lon = c.lon == null ? null : c.lon; entry.geoNote = c.geoNote || ''; entry.geoApprox = !!c.geoApprox; }
    else { entry.lat = null; entry.lon = null; entry.geoNote = ''; entry.geoApprox = false; }
    slUpsert(kind, entry, oldAddr);
    if (addrChanged) {   // edited a seeded entry's address: hide the old address so the older day does not list it again
      var stH = slSettings(kind), ok = slKey(oldAddr);
      if (ok && stH[SL[kind].hidden].indexOf(ok) < 0) stH[SL[kind].hidden].push(ok);
    }
    slEdit = null; slSaveOnly(); slRenderPage(kind); if (cur()) renderDayPlan();
    if (addrChanged && entry.addr) {
      geocode(entry.addr).then(function (r) {
        slUpsert(kind, { lat: r ? r.lat : null, lon: r ? r.lon : null, geoNote: r ? geoNoteOf(r) : 'Couldn\u2019t find, check address', geoApprox: !!(r && (r.approx || r.partial)) }, entry.addr);
        slSaveOnly(); slRenderPage(kind);
      }, function () {});
    }
  }
  function slRemove(kind, id) {
    var c = slFind(kind, id); if (!c) return;
    confirmDlg('Remove \u201c' + (c.name || c.addr) + '\u201d from ' + SL[kind].many + '? Days that already use it keep it.', function () {
      var st = slSettings(kind), k = SL[kind], key = slKey(c.addr);
      st[k.saved] = st[k.saved].filter(function (x) { return slKey(x.addr) !== key; });
      if (key && st[k.hidden].indexOf(key) < 0) st[k.hidden].push(key);
      if (slEdit && slEdit.id === id) slEdit = null;
      slSaveOnly(); slRenderPage(kind); if (cur()) renderDayPlan();
    }, 'Remove');
  }
  function findPlace(id) { var l = placesList(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function locOf(d, which) {
    var key = d && d[which];
    if (LOCS[key]) return LOCS[key];
    var p = findPlace(key), c = d && d[which + 'Custom'];
    if (p && p.lat != null) return { label: p.label, addr: p.addr, lat: p.lat, lon: p.lon, place: p.id };
    if (c && c.lat != null) return { label: c.label || 'Custom address', addr: c.addr || '', lat: c.lat, lon: c.lon, custom: true };
    if (!key && !c) return LOCS.home;
    return { label: (c && c.label) || (p && p.label) || 'Custom address', addr: (c && c.addr) || (p && p.addr) || '', lat: null, lon: null, unresolved: true };
  }
  function routeLoc(d, which, warns) {
    var l = locOf(d, which);
    if (l.lat != null) return l;
    warns.push((which === 'start' ? 'Start' : 'End') + ' address could not be found yet' + (l.addr ? ' (' + l.addr + ')' : '') + '. Times use Home until it is fixed.');
    return { label: l.label, addr: l.addr, lat: LOCS.home.lat, lon: LOCS.home.lon, unresolved: true };
  }
  function autoTesla(d) { return d.vehicle === 'tesla' && d.charges === undefined; }
  function itemLabel(it) { return it.kind === 'meeting' ? (it.x.title || 'Meeting') : it.kind === 'charge' ? 'Charging stop' : breakLabel(it.x); }
  function legacyOrder(d) {
    var mid = d.meetings.map(function (m) { return { kind: 'meeting', id: m.id, time: E.parseHM(m.time) }; }), tail = [];
    ensureBreaks(d).forEach(function (b) {
      var br = { kind: 'break', id: b.id }, i, at;
      if (b.startMode === 'after' && b.afterId) {
        var idx = -1;
        for (i = 0; i < mid.length; i++) if (mid[i].kind === 'meeting' && mid[i].id === b.afterId) idx = i;
        if (idx < 0) { tail.push(br); return; }
        at = idx + 1; while (at < mid.length && mid[at].kind === 'break') at++;
        mid.splice(at, 0, br);
      } else if (E.parseHM(b.time) != null) {
        var tm = E.parseHM(b.time); at = mid.length;
        for (i = 0; i < mid.length; i++) {
          if (mid[i].kind === 'meeting' && mid[i].time != null && mid[i].time > tm) { at = i; break; }
          if (mid[i].kind === 'meeting' && mid[i].time != null) at = i + 1;
        }
        mid.splice(at, 0, br);
      } else tail.push(br);
    });
    return mid.concat(tail).map(function (x) { return x.id; });
  }
  function dayItems(d) {
    var all = [], byId = {}, out = [], seen = {};
    d.meetings.forEach(function (m) { all.push({ kind: 'meeting', id: m.id, x: m }); });
    ensureBreaks(d).forEach(function (b) { all.push({ kind: 'break', id: b.id, x: b }); });
    (d.charges || []).forEach(function (c) { all.push({ kind: 'charge', id: c.id, x: c }); });
    all.forEach(function (it) { byId[it.id] = it; });
    (Array.isArray(d.order) ? d.order : legacyOrder(d)).forEach(function (id) { if (byId[id] && !seen[id]) { out.push(byId[id]); seen[id] = 1; } });
    all.forEach(function (it) { if (!seen[it.id]) { out.push(it); seen[it.id] = 1; } });
    return out;
  }
  function ensureOrder(d) { if (!Array.isArray(d.order)) d.order = dayItems(d).map(function (it) { return it.id; }); else d.order = dayItems(d).map(function (it) { return it.id; }); return d.order; }
  function orderedNodes(d) {
    var warns = [], st = routeLoc(d, 'start', warns), en = routeLoc(d, 'end', warns);
    var nodes = [{ kind: 'start', label: st.label, addr: st.addr, lat: st.lat, lon: st.lon }], skipped = [], prev = nodes[0], mNo = 0;
    dayItems(d).forEach(function (it) {
      var n, x = it.x;
      if (it.kind === 'meeting') {
        mNo++;
        var t = E.parseHM(x.time);
        if (x.lat == null || t == null) { skipped.push(x.title || 'Meeting ' + mNo); return; }
        n = { kind: 'meeting', label: x.title || 'Meeting ' + mNo, addr: x.addr, lat: x.lat, lon: x.lon, ref: { id: x.id, title: x.title, time: t, dur: x.dur === '' ? null : x.dur, m: x } };
      } else if (it.kind === 'break') {
        n = { kind: 'break', label: breakLabel(x), addr: x.addr || '', lat: x.lat, lon: x.lon,
          ref: { id: x.id, type: x.type, time: x.startMode === 'time' ? E.parseHM(x.time) : null, dur: x.dur === '' ? null : x.dur, startMode: x.startMode, afterId: x.afterId, notes: x.notes, addr: x.addr, b: x } };
      } else {
        n = { kind: 'break', label: 'Charging stop', addr: x.addr || '', lat: x.lat, lon: x.lon,
          ref: { id: x.id, type: 'charge', charge: true, time: null, dur: (x.dur === '' || x.dur == null) ? 30 : x.dur, notes: x.notes, addr: x.addr, b: x } };
      }
      if (n.lat == null || n.lon == null) { n.lat = prev.lat; n.lon = prev.lon; if (!n.addr) n.addr = prev.addr; }
      nodes.push(n); prev = n;
    });
    nodes.push({ kind: 'end', label: en.label, addr: en.addr, lat: en.lat, lon: en.lon });
    return { nodes: nodes, skipped: skipped, warns: warns };
  }
  function isChargeT(t) { return !!(t && t.type === 'break' && t.br && t.br.type === 'charge'); }

  var collapsed = {};
  function isCol(it) {
    if (collapsed[it.id] === undefined) collapsed[it.id] = it.kind === 'meeting' ? !!(it.x.title && it.x.addr && it.x.time) : true;
    return collapsed[it.id];
  }
  function placeOptions(sel) {
    var o = ['home', 'pr'].map(function (k) { return '<option value="' + k + '"' + (sel === k ? ' selected' : '') + '>' + h(LOCS[k].label) + '</option>'; }).join('');
    o += placesList().map(function (p) { return '<option value="' + h(p.id) + '"' + (sel === p.id ? ' selected' : '') + '>' + h(p.label) + '</option>'; }).join('');
    var isCustom = !(LOCS[sel] || findPlace(sel));
    return o + '<option value="custom"' + (isCustom ? ' selected' : '') + '>Custom address\u2026</option>';
  }
  function endCard(d, which) {
    var isStart = which === 'start', key = d[which], custom = !(LOCS[key] || findPlace(key)), c = d[which + 'Custom'] || {}, l = locOf(d, which);
    var geo = custom && c.addr ? (c.lat != null ? (isApprox(c) ? '<span class="badge ovr geo-status" title="' + h(c.geoNote || '') + '">Approximate, check address</span>' : '<span class="badge ok geo-status" title="' + h(c.geoNote || '') + '">Located</span>') : (c.geoNote ? '<span class="badge bad geo-status">Couldn\u2019t find, check address</span>' : '')) : '';
    return '<div class="stop pinned-stop" data-pin="' + which + '">' +
      '<div class="grip locked" aria-hidden="true">' + ICON.lock + '</div>' +
      '<div class="entry pinned" data-endcard="' + which + '">' +
        '<div class="entry-top"><div class="e-titlerow"><span class="badge">' + (isStart ? 'Start' : 'End') + '</span><span class="e-sub">' + (isStart ? 'Pinned first' : 'Pinned last') + '</span>' + geo + '</div>' +
          '<span class="calc" data-pintime="' + which + '"></span></div>' +
        '<div class="pin-row">' +
          '<div class="field"><label>' + (isStart ? 'Start from' : 'End at') + '</label><select data-end="' + which + '">' + placeOptions(key) + '</select></div>' +
          (custom
            ? '<div class="field"><label>Address</label><input type="text" data-endaddr="' + which + '" value="' + h(c.addr || '') + '" placeholder="Street, city, WI"></div>'
            : '<div class="field"><label>Address</label><input type="text" value="' + h(l.addr) + '" readonly tabindex="-1" style="background:var(--bg);color:var(--muted)"></div>') +
        '</div>' +
        (custom ? '<div class="loc-save"><div class="field"><label>Save this location as <span class="opt">optional, to use again later</span></label><input type="text" data-savelabel="' + which + '" value="" placeholder="e.g. District office"></div><button type="button" class="ghost" data-saveloc="' + which + '">Save location</button></div>' : '') +
      '</div></div>';
  }
  function legRow(prev, next) {
    return '<div class="leg" data-prev="' + h(prev) + '" data-next="' + h(next) + '"><div></div><div class="leg-line"><span data-legto="' + h(next) + '"></span></div></div>';
  }
  function geoBadgeFor(x) {
    return !x.addr ? '' : (x.lat != null ? (isApprox(x) ? approxBadge(x) : '<span class="badge ok geo-status" title="' + h(x.geoNote || '') + '">Located</span>') : (x.geoNote ? '<span class="badge bad geo-status" title="' + h(x.geoNote) + '">Couldn\u2019t find, check address</span>' : ''));
  }
  function itemCard(d, it, meetNo) {
    var x = it.x, grip = '<div class="grip" title="Drag to reorder" aria-label="Drag to reorder">' + ICON.grip + '</div>';
    var delAttr = it.kind === 'meeting' ? 'data-act="del"' : it.kind === 'charge' ? 'data-chg="del"' : 'data-brk="del"';
    var del = '<button type="button" class="icon-btn del" ' + delAttr + ' title="Remove">' + ICON.del + '</button>';
    var badge = it.kind === 'meeting' ? '<span class="badge">Meeting ' + meetNo + '</span>' : it.kind === 'charge' ? '<span class="badge ok">Charging stop</span>' : '<span class="badge">' + h(breakLabel(x)) + '</span>';
    var chev = function (open) { return '<button type="button" class="icon-btn chev" data-toggle="' + it.id + '" title="' + (open ? 'Collapse' : 'Expand') + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-label="' + (open ? 'Collapse' : 'Expand') + '">' + (open ? ICON.chevUp : ICON.chevDown) + '</button>'; };
    var idAttr = it.kind === 'meeting' ? ' data-mid="' + it.id + '"' : it.kind === 'charge' ? ' data-cid="' + it.id + '"' : ' data-bid="' + it.id + '"';
    var kindCls = it.kind === 'meeting' ? 'meeting' : it.kind === 'charge' ? 'chg charging' : 'brk lunchbrk';
    if (isCol(it)) {
      var place = it.kind === 'meeting' ? (x.addr || 'No address yet') : (x.addr || 'At the previous stop');
      var title = it.kind === 'meeting' ? (x.title || 'Untitled meeting') : (x.notes || '');
      return '<div class="stop item is-collapsed" data-id="' + it.id + '" data-kind="' + it.kind + '">' + grip +
        '<div class="entry compact ' + (it.kind === 'meeting' ? 'c-meet' : it.kind === 'charge' ? 'charging' : 'lunchbrk') + '" data-open="' + it.id + '" tabindex="0" role="button" aria-label="Open to edit">' +
        '<div class="compact-row"><div class="e-titlerow c-line1">' + badge + '<span class="c-title">' + h(title) + '</span>' + (x.addr && isApprox(x) ? approxBadge(x, it.id) : '') + '<span class="c-late" data-late="' + it.id + '"></span></div>' +
        '<div class="c-place">' + h(place) + '</div>' +
        '<div class="c-side"><span class="calc" data-calc="' + it.id + '"></span><div class="icon-row">' + chev(false) + del + '</div></div></div></div></div>';
    }
    var top = '<div class="entry-top"><div class="e-titlerow">' + badge + geoBadgeFor(x) + '</div><div class="e-tools"><span class="calc" data-calc="' + it.id + '"></span><div class="icon-row">' + chev(true) + del + '</div></div></div>';
    var body;
    if (it.kind === 'meeting') {
      body = slPickerHtml('meet', x) +   // v9 SavedLists
        '<div class="grid2"><div class="field"><label>Meeting title</label><input type="text" data-f="title" value="' + h(x.title) + '" placeholder="e.g. Chamber lunch"></div>' +
        '<div class="field"><label>Meeting address</label><input type="text" data-f="addr" value="' + h(x.addr) + '" placeholder="Street, city, WI"></div></div>' +
        '<div class="field"><label>Description</label><textarea class="sm" data-f="desc" placeholder="What is the meeting about?">' + h(x.desc) + '</textarea></div>' +
        '<div class="field"><label>Notes <span class="opt">staff only — on the staff sheet, not the clerk PDF</span></label><textarea class="sm" data-f="notes" placeholder="What staff should remember for this stop">' + h(x.notes) + '</textarea></div>' +
        '<div class="grid3"><div class="field"><label>What to wear</label><input type="text" data-f="wear" value="' + h(x.wear) + '" placeholder="e.g. Business casual"></div>' +
        '<div class="field"><label>Arrive by</label><input type="time" data-f="time" value="' + h(x.time) + '"></div>' +
        '<div class="field"><label>Length (min) <span class="opt">optional</span></label><input type="number" min="5" step="5" data-f="dur" value="' + h(x.dur) + '" placeholder="' + settings().defaultDur + ' assumed"></div></div>';
    } else if (it.kind === 'charge') {
      body = slPickerHtml('charger', x) +   // v9 SavedLists
        '<div class="grid2"><div class="field"><label>Length (min)</label><input type="number" min="5" step="5" data-cf="dur" value="' + h(x.dur) + '" placeholder="30"></div>' +
        '<div class="field"><label>Location <span class="opt">optional — blank stays at the previous stop</span></label><input type="text" data-cf="addr" value="' + h(x.addr) + '" placeholder="Charger name or address"></div></div>' +
        '<div class="field"><label>Note <span class="opt">optional — staff sheet and calendar only</span></label><input type="text" data-cf="notes" value="' + h(x.notes) + '" placeholder="e.g. Supercharger behind the Kwik Trip"></div>';
    } else {
      var tval = x.startMode === 'time' ? (x.time || '') : '';
      body = '<div class="grid3"><div class="field"><label>Type</label><select data-bf="type"><option value="lunch"' + (x.type === 'lunch' ? ' selected' : '') + '>Lunch</option><option value="break"' + (x.type !== 'lunch' ? ' selected' : '') + '>Break</option></select></div>' +
        '<div class="field"><label>Length (min)</label><input type="number" min="5" step="5" data-bf="dur" value="' + h(x.dur) + '" placeholder="' + (x.type === 'lunch' ? '60' : '30') + '"></div>' +
        '<div class="field"><label>Start time <span class="opt">optional</span></label><input type="time" data-bf="time" value="' + h(tval) + '"></div></div>' +
        '<div class="field"><label>Location <span class="opt">optional — blank stays at the previous stop</span></label><input type="text" data-bf="addr" value="' + h(x.addr) + '" placeholder="Leave blank to stay at the previous stop"></div>' +
        '<div class="field"><label>Note <span class="opt">optional — staff sheet and calendar only</span></label><input type="text" data-bf="notes" value="' + h(x.notes) + '" placeholder="e.g. Reservation under Callahan"></div>';
    }
    var foot = '<div class="card-foot"><span class="e-sub">Save folds this into one line. Tap the line later to edit.</span><button type="button" class="primary sm-btn" data-fold="' + it.id + '">Save</button></div>';
    return '<div class="stop item" data-id="' + it.id + '" data-kind="' + it.kind + '">' + grip + '<div class="entry ' + kindCls + '"' + idAttr + '>' + top + body + foot + '</div></div>';
  }
  function renderDayPlan() {
    flushMeetings(); flushBreaks(); flushCharges();
    var d = cur(), box = $('#dayplan'); if (!box || !d) return;
    var items = dayItems(d), html = endCard(d, 'start'), mNo = 0, prev = 'start';
    items.forEach(function (it) { html += legRow(prev, it.id); if (it.kind === 'meeting') mNo++; html += itemCard(d, it, mNo); prev = it.id; });
    html += legRow(prev, 'end') + endCard(d, 'end');
    if (!items.length) html = endCard(d, 'start') + '<div class="empty" style="margin:10px 0 10px 38px"><strong>No stops yet</strong>Add a meeting, charging stop, lunch or break below.</div>' + endCard(d, 'end');
    box.innerHTML = html;
    var note = $('#tesla-legacy');
    if (note) {
      note.hidden = !autoTesla(d);
      note.innerHTML = autoTesla(d) ? '<p class="muted small-note" style="margin:0">This day was planned with automatic Tesla charging (older setting). Those stops still show in the schedule and on the staff sheet. <button type="button" class="ghost sm-btn" id="btn-manual-charge">Use my own charging stops</button></p>' : '';
    }
    updateDayPlanTimes();
  }
  function updateDayPlanTimes() {
    var d = cur(), p = plan, box = $('#dayplan'); if (!d || !box) return;
    var byId = {}, into = {}, routed = {};
    if (p && p.timeline && !p.pending) {
      (p.nodes || []).forEach(function (n) { if (n.ref && n.ref.id) routed[n.ref.id] = 1; });
      p.timeline.forEach(function (t) {
        var key = null;
        if (t.type === 'meeting') byId[t.meeting.id] = t;
        else if (t.type === 'break') byId[t.br.id] = t;
        if (t.type === 'drive') key = t.to.kind === 'end' ? 'end' : (t.to.ref && t.to.ref.id);
        else if (t.type === 'charge') { var tn = p.nodes[t.leg + 1]; key = tn && (tn.kind === 'end' ? 'end' : tn.ref && tn.ref.id); }
        if (!key) return;
        var a = into[key] || (into[key] = { mi: 0, min: 0, ch: 0 });
        if (t.type === 'drive') { a.mi += t.miles; a.min += t.end - t.at; } else a.ch += t.end - t.at;
      });
    }
    var have = !!(p && p.timeline && !p.pending), hasMeet = have && p.timeline.some(function (x) { return x.type === 'meeting'; });
    $$('[data-legto]', box).forEach(function (el) {
      var id = el.getAttribute('data-legto'), a = into[id], txt;
      if (!have) txt = 'Calculating\u2026';
      else if (id !== 'end' && !routed[id]) txt = 'Not in the route yet: needs an address that can be found and an arrive-by time';
      else if (!a || (a.mi < 0.05 && !a.ch)) txt = 'No drive \u00b7 same place';
      else txt = '<b>' + h(E.fmtDur(a.min)) + '</b> drive \u00b7 ' + Math.round(a.mi) + ' mi' + (a.ch ? ' + ' + h(E.fmtDur(a.ch)) + ' automatic charging' : '') + (p.estimate ? ' (estimate)' : '');
      el.innerHTML = txt;
    });
    $$('[data-calc]', box).forEach(function (el) {
      var id = el.getAttribute('data-calc'), t = byId[id], late = $('[data-late="' + id + '"]', box);
      if (!t) { el.textContent = ''; if (late) late.innerHTML = ''; return; }
      if (t.type === 'meeting') el.innerHTML = 'Arrive <b>' + h(E.fmtT(t.at)) + '</b> \u00b7 Leave <b>' + h(E.fmtT(t.departAt)) + '</b>';
      else el.innerHTML = '<b>' + h(E.fmtT(t.at)) + ' \u2013 ' + h(E.fmtT(t.end)) + '</b>';
      if (late) late.innerHTML = t.type === 'meeting' && t.late ? '<span class="badge bad">Late</span>' : '';
      var card = el.closest('.entry'); if (card) card.classList.toggle('is-late', !!(t.type === 'meeting' && t.late));
    });
    var ps = $('[data-pintime="start"]', box), pe = $('[data-pintime="end"]', box);
    if (ps) ps.innerHTML = hasMeet ? 'Leave <b>' + h(E.fmtT(p.leaveAt)) + '</b>' : '';
    if (pe) pe.innerHTML = hasMeet && p.arriveEnd != null ? 'Arrive <b>' + h(E.fmtT(p.arriveEnd)) + '</b>' : '';
  }
  function flushCharges() {
    var d = cur(); if (!d || !d.charges) return;
    $$('.chg[data-cid]').forEach(function (el) {
      var c = d.charges.find(function (x) { return x.id === el.getAttribute('data-cid'); }); if (!c) return;
      $$('[data-cf]', el).forEach(function (t) { writeChargeField(c, t); });
    });
  }
  function writeChargeField(c, t) {
    var f = t.getAttribute('data-cf'); if (!c || !f) return;
    var val = t.value; if (f === 'dur') val = val === '' ? '' : +val;
    c[f] = val;
  }
  function findC(el) { var e = el.closest('.chg[data-cid]'), d = cur(); return e && d && d.charges ? d.charges.find(function (c) { return c.id === e.getAttribute('data-cid'); }) : null; }
  function addItem(kind) {
    var d = cur(); if (!d) return;
    ensureOrder(d);
    var it;
    if (kind === 'meeting') { it = { id: uid(), title: '', desc: '', notes: '', wear: '', addr: '', lat: null, lon: null, time: '', dur: '' }; d.meetings.push(it); }
    else if (kind === 'charge') { it = { id: uid(), dur: 30, addr: '', notes: '', lat: null, lon: null }; ensureCharges(d).push(it); }
    else { it = { id: uid(), type: kind, startMode: 'after', afterId: '', time: '', dur: kind === 'lunch' ? 60 : 30, addr: '', notes: '', lat: null, lon: null }; ensureBreaks(d).push(it); }
    d.order.push(it.id); collapsed[it.id] = false;
    touch(); renderDayPlan(); recalc(true);
    var el = document.querySelector('.stop.item[data-id="' + it.id + '"]');
    if (el) { el.scrollIntoView({ block: 'center' }); var inp = el.querySelector('input[type=text]'); if (inp && kind === 'meeting') inp.focus({ preventScroll: true }); }
  }
  function removeItem(id) {
    var d = cur(); if (!d) return;
    ensureOrder(d);
    d.meetings = d.meetings.filter(function (m) { return m.id !== id; });
    d.breaks = ensureBreaks(d).filter(function (b) { return b.id !== id; });
    if (d.charges) d.charges = d.charges.filter(function (c) { return c.id !== id; });
    d.order = d.order.filter(function (x) { return x !== id; });
    delete collapsed[id];
    touch(); renderDayPlan(); recalc(true);
  }
  function moveItem(id, beforeId) {   // beforeId: an item id, or 'end'
    var d = cur(); if (!d) return false;
    var ids = dayItems(d).map(function (it) { return it.id; }), was = ids.join();
    ids = ids.filter(function (x) { return x !== id; });
    var to = beforeId === 'end' ? ids.length : ids.indexOf(beforeId); if (to < 0) to = ids.length;
    ids.splice(to, 0, id);
    if (ids.join() === was) return false;
    d.order = ids; touch(); renderDayPlan(); recalc(true);
    return true;
  }
  function setEnd(which, val) {
    var d = cur(); if (!d) return;
    if (val === 'custom') { d[which] = 'custom'; if (!d[which + 'Custom']) d[which + 'Custom'] = { addr: '', lat: null, lon: null }; }
    else {
      d[which] = val;
      var p = findPlace(val);
      if (p) d[which + 'Custom'] = { label: p.label, addr: p.addr, lat: p.lat, lon: p.lon, placeId: p.id };
    }
    touch(); renderDayPlan(); renderSummary(); recalc(true);
  }
  var endGeo = {};
  function locateEnd(which, immediate) {
    clearTimeout(endGeo[which]);
    endGeo[which] = setTimeout(function () {
      var d = cur(); if (!d) return;
      var c = d[which + 'Custom'] || (d[which + 'Custom'] = { addr: '', lat: null, lon: null }), q = (c.addr || '').trim();
      if (!q) { c.lat = c.lon = null; c.geoNote = ''; recalc(true); return; }
      if (c.geoAddr === q && c.lat != null) return;
      c.geoSeq = (c.geoSeq || 0) + 1; var seq = c.geoSeq;
      geocode(q).then(function (r) {
        if (!cur() || cur() !== d || seq !== c.geoSeq) return;
        if (r) { c.lat = r.lat; c.lon = r.lon; c.geoAddr = q; c.geoNote = geoNoteOf(r); c.geoApprox = !!(r.approx || r.partial); }
        else { c.lat = c.lon = null; c.geoAddr = q; c.geoNote = 'Couldn\u2019t find, check address'; }
        touch(); renderDayPlan(); recalc(true);
      }, function () { if (seq !== c.geoSeq) return; c.geoNote = 'Couldn\u2019t find, check address'; touch(); renderDayPlan(); recalc(true); });
    }, immediate ? 0 : 900);
  }
  function saveLocation(which) {
    var d = cur(); if (!d) return;
    var c = d[which + 'Custom'] || {}, inp = $('[data-savelabel="' + which + '"]'), lab = inp ? inp.value.trim() : '';
    if (!lab) { toast('Type a name for this location first.'); if (inp) inp.focus(); return; }
    if (c.lat == null) { toast('Enter an address that can be found first.'); return; }
    if (!S.settings) S.settings = {};
    if (!Array.isArray(S.settings.places)) S.settings.places = [];
    var id = 'p' + uid();
    S.settings.places.push({ id: id, label: lab, addr: c.addr, lat: c.lat, lon: c.lon });
    d[which] = id; d[which + 'Custom'] = { label: lab, addr: c.addr, lat: c.lat, lon: c.lon, placeId: id };
    touch(); renderDayPlan(); renderSettings(); recalc(true);
    toast('Saved \u201c' + lab + '\u201d');
  }
  function renderPlaces() {
    var box = $('#set-places'); if (!box) return;
    var rows = ['home', 'pr'].map(function (k) { return { id: k, label: LOCS[k].label, addr: LOCS[k].addr, builtIn: true }; }).concat(placesList());
    box.innerHTML = rows.map(function (p) {
      return '<div class="saved-item"><div><div class="nm">' + h(p.label) + (p.builtIn ? ' <span class="badge ver">Built in</span>' : '') + '</div><div class="e-sub">' + h(p.addr) + '</div></div>' +
        (p.builtIn ? '' : '<button type="button" class="icon-btn del" data-delplace="' + h(p.id) + '" title="Remove from saved list">' + ICON.del + '</button>') + '</div>';
    }).join('') + '<p class="muted small-note">To add one, choose Custom address\u2026 as the Start or End of a day, type the address, then Save location. Removing a place here does not change days that already use it.</p>';
  }

  /* drag and drop by handle (pointer events: mouse, iPad and phone touch) */
  var drag = null;
  function wireDrag() {
    document.addEventListener('pointerdown', function (e) {
      var g = e.target.closest && e.target.closest('#dayplan .grip'); if (!g || g.classList.contains('locked')) return;
      var stop = g.closest('.stop.item'); if (!stop) return;
      e.preventDefault();
      flushMeetings(); flushBreaks(); flushCharges();
      drag = { id: stop.getAttribute('data-id'), el: stop, startY: e.clientY, moved: false, before: null };
      stop.classList.add('dragging');
      try { g.setPointerCapture(e.pointerId); } catch (err) {}
    });
    document.addEventListener('pointermove', function (e) {
      if (!drag) return;
      if (!drag.moved && Math.abs(e.clientY - drag.startY) < 4) return;
      var y = e.clientY; drag.moved = true; noteEdit();
      var main = $('#main');
      if (main) { var r = main.getBoundingClientRect(); if (y < r.top + 40) main.scrollTop -= 12; else if (y > r.bottom - 40) main.scrollTop += 12; }
      var best = null, bd = Infinity;
      $$('#dayplan .leg').forEach(function (lg) { var rc = lg.getBoundingClientRect(), c = rc.top + rc.height / 2, dist = Math.abs(y - c); if (dist < bd) { bd = dist; best = lg; } });
      $$('#dayplan .leg').forEach(function (l) { l.classList.remove('drop-here'); });
      drag.before = null;
      if (!best) return;
      best.classList.add('drop-here');
      drag.before = best.getAttribute('data-next');
    });
    function finishDrag(cancel) {
      if (!drag) return;
      var d = drag; drag = null;
      d.el.classList.remove('dragging');
      $$('#dayplan .leg').forEach(function (l) { l.classList.remove('drop-here'); });
      if (cancel || !d.moved || !d.before || d.before === d.id) return;
      if (moveItem(d.id, d.before)) toast('Order changed. Times updated.');
    }
    document.addEventListener('pointerup', function () { finishDrag(false); });
    document.addEventListener('pointercancel', function () { finishDrag(true); });
    document.addEventListener('keydown', function (e) {
      var c = e.target.closest && e.target.closest('#dayplan .entry.compact'); if (!c) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); collapsed[c.getAttribute('data-open')] = false; renderDayPlan(); }
    });
  }
  var calcTimer = null;
  var itinId = null, itinPlan = null, showPastItin = false, itinCalcToken = 0, itinPlanCache = {};
  function upcomingDayIds() {
    var today = ctToday();
    return Object.keys((S && S.days) || {}).sort().filter(function (id) { return id >= today; });
  }
  function pastDayIds() {
    var today = ctToday();
    return Object.keys((S && S.days) || {}).sort().filter(function (id) { return id < today; });
  }
  function isPastDay(id) { return !!id && id < ctToday(); }
  function defaultItinId() {
    var up = upcomingDayIds();
    if (up.length) return up[0];
    var past = pastDayIds();
    return past.length ? past[past.length - 1] : null;
  }
  function ensureItinId() {
    if (itinId && S.days[itinId]) {
      if (isPastDay(itinId) && !showPastItin && upcomingDayIds().length) {
        itinId = defaultItinId();
      }
      return itinId;
    }
    itinId = defaultItinId();
    if (itinId && isPastDay(itinId)) showPastItin = true;
    return itinId;
  }
  function isItinOpen() {
    var panel = document.querySelector('[data-section-panel="itin"]');
    return !!(panel && !panel.hidden);
  }
  function viewDay() {
    if (isItinOpen() && itinId && S.days[itinId]) return S.days[itinId];
    return cur();
  }
  function viewPlan() {
    if (isItinOpen()) {
      if (itinPlan) return itinPlan;
      if (cur() && itinId === cur().id) return plan;
      return null;
    }
    return plan;
  }
  function buildPlanFor(d) {
    if (!d) return Promise.resolve(null);
    var nf = nodesFor(d), nodes = nf.nodes, o = settings();
    var legs = [], chain = Promise.resolve();
    for (var i = 1; i < nodes.length; i++) (function (i) {
      chain = chain.then(function () {
        return legRoute([nodes[i - 1].lat, nodes[i - 1].lon], [nodes[i].lat, nodes[i].lon]).then(function (l) { legs.push(l); });
      });
    })(i);
    return chain.then(function () {
      var opts = {}; Object.keys(E.DEFAULTS).forEach(function (k) { opts[k] = o[k]; });
      if (d.startPct != null && d.startPct !== '') opts.startPct = +d.startPct;
      var p = E.buildPlan(nodes, legs, null, autoTesla(d) ? 'tesla' : 'gas', CH, opts);
      p.skipped = nf.skipped; p.nodes = nodes;
      (nf.warns || []).forEach(function (w) { p.warnings.unshift({ level: 'red', text: w }); });
      return p;
    });
  }
  function loadItinPlan(id) {
    var d = id && S.days[id];
    if (!d) { itinPlan = null; renderItin(); return Promise.resolve(null); }
    var cached = itinPlanCache[id];
    if (cached && cached.updatedAt === d.updatedAt) {
      itinPlan = cached.plan;
      renderItin();
      scheduleMapFit();
      return Promise.resolve(itinPlan);
    }
    if (cur() && cur().id === id && plan && plan.timeline) {
      itinPlan = plan;
      itinPlanCache[id] = { updatedAt: d.updatedAt, plan: plan };
      renderItin();
      scheduleMapFit();
      return Promise.resolve(plan);
    }
    itinPlan = null;
    renderItin();
    var tok = ++itinCalcToken;
    return buildPlanFor(d).then(function (p) {
      if (tok !== itinCalcToken || itinId !== id) return null;
      itinPlan = p;
      itinPlanCache[id] = { updatedAt: d.updatedAt, plan: p };
      renderItin();
      scheduleMapFit();
      return p;
    }, function () {
      if (tok !== itinCalcToken || itinId !== id) return null;
      var rest = document.getElementById('itin-rest');
      if (rest) rest.innerHTML = '<div class="empty"><strong>Could not build this route</strong>Check the meeting addresses and try again.</div>';
    });
  }
  function selectItinDay(id) {
    if (!id || !S.days[id]) return;
    itinId = id;
    if (isPastDay(id)) showPastItin = true;
    loadItinPlan(id);
  }
  function renderItinPicker() {
    var box = $('#itin-picker'); if (!box) return;
    var up = upcomingDayIds(), past = pastDayIds();
    if (itinId && isPastDay(itinId)) showPastItin = true;
    var ids = showPastItin ? past.concat(up) : up;
    var head = '<div class="itin-picker-head"><p class="muted small-note">' +
      (showPastItin ? 'Upcoming and past days' : 'Upcoming days') +
      '</p><button type="button" class="ghost" id="btn-itin-past" aria-pressed="' + (showPastItin ? 'true' : 'false') + '">' +
      (showPastItin ? 'Hide past days' : 'Past days') + '</button></div>';
    if (!Object.keys((S && S.days) || {}).length) {
      box.innerHTML = head + '<p class="muted small-note" id="itin-picker-empty">No saved days yet. Add a day on the Plan day tab.</p>';
      return;
    }
    if (!ids.length) {
      box.innerHTML = head + '<p class="muted small-note" id="itin-picker-empty">No upcoming saved days. Turn on Past days to see earlier itineraries.</p>';
      return;
    }
    var chips = ids.map(function (id) {
      var d = S.days[id], on = id === itinId;
      var tag = d.finalized ? '<span class="badge ok">Finalized</span>' : '<span class="badge off">Draft</span>';
      return '<button type="button" class="chip' + (on ? ' is-active' : '') + '" data-itin-day="' + id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        h(shortDate(id)) + tag + '</button>';
    }).join('');
    box.innerHTML = head + '<div class="chips" role="listbox" aria-label="Saved days">' + chips + '</div>';
  }
  function recalc(now) { clearTimeout(calcTimer); calcTimer = setTimeout(doCalc, now ? 0 : 350); }
  function doCalc() {
    flushMeetings(); flushBreaks(); flushCharges();
    var my = ++calcToken, d = cur(); if (!d) return;
    var sum = $('#sum-state'); if (sum) sum.textContent = 'Calculating…';
    buildPlanFor(d).then(function (p) {
      if (my !== calcToken) return;
      plan = p;
      routeMode = plan.estimate ? 'estimate' : 'live';
      if (itinId === d.id) {
        itinPlan = plan;
        itinPlanCache[d.id] = { updatedAt: d.updatedAt, plan: plan };
      }
      renderSummary(); renderEditorFinalize(); updateDayPlanTimes();
      if (isItinOpen() && itinId === d.id) renderItin();
    });
  }

  /* ---------- plan form ---------- */
  function locChips(kind, val) {
    return '<div class="chips" role="group" aria-label="' + kind + ' location">' + ['home', 'pr'].map(function (k) { return '<button type="button" class="chip' + (val === k ? ' is-active' : '') + '" data-pick="' + kind + '" data-v="' + k + '">' + h(LOCS[k].label) + '</button>'; }).join('') + '</div><p class="muted small-note loc-addr">' + h(LOCS[val].addr) + '</p>';
  }
  function renderPlan() {
    var d = cur(), o = settings(); if (!d) return;
    $('#f-date').value = d.date; $('#f-title').value = d.title || ''; $('#f-prep').value = o.preparedBy;
    var sub = $('#edit-sub') || $('#plan-sub');
    if (sub) sub.textContent = longDate(d.date) + (d.title ? ' · ' + d.title : '') + (d.finalized ? ' · Finalized' : '');
    renderDayPlan();
    renderEditorFinalize();
    renderWhos(d);   // v12
  }
  function renderMeetings() { renderDayPlan(); }
  function findM(el) { var e = el.closest('.meeting[data-mid]'); return e ? cur().meetings.find(function (m) { return m.id === e.getAttribute('data-mid'); }) : null; }
  function setGeoBadge(m, state, title) {
    var row = document.querySelector('.meeting[data-mid="' + m.id + '"] .e-titlerow') || document.querySelector('.brk[data-bid="' + m.id + '"] .e-titlerow') || document.querySelector('.chg[data-cid="' + m.id + '"] .e-titlerow'); if (!row) return;
    var badge = row.querySelector('.geo-status');
    if (state === 'empty') { if (badge) badge.remove(); return; }
    if (!badge) { badge = document.createElement('span'); badge.className = 'badge geo-status'; row.appendChild(badge); }
    badge.hidden = false;
    badge.className = 'badge geo-status ' + (state === 'ok' ? 'ok' : state === 'bad' ? 'bad' : state === 'approx' ? 'ovr' : 'off');
    badge.textContent = state === 'locating' ? 'Locating\u2026' : state === 'ok' ? 'Located' : state === 'approx' ? 'Approximate, check address' : 'Couldn\u2019t find, check address';
    if (state === 'approx') badge.setAttribute('data-relocate', m.id); else badge.removeAttribute('data-relocate');
    badge.title = title || '';
  }
  function flushMeetings() {
    if (!cur()) return;
    $$('.meeting[data-mid]').forEach(function (el) {
      var m = cur().meetings.find(function (x) { return x.id === el.getAttribute('data-mid'); }); if (!m) return;
      $$('[data-f]', el).forEach(function (t) { writeField(m, t); });
    });
  }
  function flushBreaks() {
    if (!cur()) return;
    ensureBreaks(cur());
    $$('.brk[data-bid]').forEach(function (el) {
      var b = cur().breaks.find(function (x) { return x.id === el.getAttribute('data-bid'); }); if (!b) return;
      $$('[data-bf]', el).forEach(function (t) { writeBreakField(b, t); });
    });
  }
  function writeBreakField(b, t) {
    var f = t.getAttribute('data-bf'); if (!b || !f) return;
    var val = t.value;
    if (f === 'dur') val = val === '' ? '' : +val;
    if (f === 'time' && val) val = String(val).slice(0, 5);
    if (f === 'time') { var shown = b.startMode === 'time' ? (b.time || '') : ''; if (val !== shown) { b.time = val; b.startMode = val ? 'time' : 'after'; } return; }
    b[f] = val;
  }
  function renderBreaks() { renderDayPlan(); }
  function writeField(m, t) {
    var f = t.getAttribute('data-f'); if (!m || !f) return;
    var val = t.value;
    if (f === 'dur') val = val === '' ? '' : +val;
    if (f === 'time' && val) val = String(val).slice(0, 5);
    m[f] = val;
  }
  function hasItem(d, x) { return d.meetings.indexOf(x) >= 0 || (d.breaks || []).indexOf(x) >= 0 || (d.charges || []).indexOf(x) >= 0; }
  var locateTimers = {};
  function scheduleLocate(m, immediate) {
    clearTimeout(locateTimers[m.id]);
    locateTimers[m.id] = setTimeout(function () { locate(m); }, immediate ? 0 : 700);
  }
  function locate(m, force) {
    var q = (m.addr || '').trim();
    if (!q) { m.lat = m.lon = null; m.geoAddr = ''; m.geoNote = ''; setGeoBadge(m, 'empty'); recalc(); return; }
    if (m.geoAddr === q && m.lat != null && !force) { setGeoBadge(m, isApprox(m) ? 'approx' : 'ok', m.geoNote); return; }
    m.geoSeq = (m.geoSeq || 0) + 1; var seq = m.geoSeq;
    setGeoBadge(m, 'locating');
    geocode(q).then(function (r) {
      if (seq !== m.geoSeq || !cur() || !hasItem(cur(), m)) return;
      if (r) {
        m.lat = r.lat; m.lon = r.lon; m.geoAddr = q;
        m.geoNote = geoNoteOf(r); m.geoApprox = !!(r.approx || r.partial);
        setGeoBadge(m, m.geoApprox ? 'approx' : 'ok', m.geoNote);
        if (slIsKind('charger', m)) slRemember('charger', m); else if (slIsKind('meet', m)) slRemember('meet', m);   // v9 SavedLists
      } else {
        m.lat = m.lon = null; m.geoAddr = q; m.geoNote = 'Couldn\u2019t find, check address';
        setGeoBadge(m, 'bad', m.geoNote);
        if (slIsKind('charger', m)) slRemember('charger', m); else if (slIsKind('meet', m)) slRemember('meet', m);   // v9: saved to its list without coordinates (Not located)
      }
      touch(); recalc(true);
    }, function () {
      if (seq !== m.geoSeq || !cur() || !hasItem(cur(), m)) return;
      m.geoNote = 'Couldn\u2019t find, check address'; setGeoBadge(m, 'bad', 'Address lookup failed');
      touch(); recalc(true);
    });
  }

  /* ---------- summary ---------- */
  function renderSummary() {
    var d = cur(), p = plan, o = settings(), el = $('#summary'); if (!p) return;
    var warn = p.warnings.map(function (w) { return '<p class="red-note">' + h(w.text) + '</p>'; }).join('');
    if (p.skipped && p.skipped.length) warn += '<p class="red-note">Not in the route yet (needs an address that can be located and an arrive-by time): ' + h(p.skipped.join(', ')) + '</p>';
    var hasMeet = p.timeline.some(function (x) { return x.type === 'meeting'; });
    var rows = [
      ['Leave ' + locOf(d, 'start').label, hasMeet ? E.fmtT(p.leaveAt) : '—'],
      ['Arrive at ' + locOf(d, 'end').label, p.arriveEnd != null && hasMeet ? E.fmtT(p.arriveEnd) : '—'],
      ['Drive time', E.fmtDur(p.totals.drive)], ['Driving distance', Math.round(p.totals.miles) + ' mi']];
    if (p.tesla) { rows.push(['Charging added', p.totals.stops ? E.fmtDur(p.totals.charge) + ' (' + p.totals.stops + ' stop' + (p.totals.stops > 1 ? 's' : '') + ')' : 'None needed']); rows.push(['Battery at end', p.endPct != null ? Math.max(0, Math.round(p.endPct)) + '%' : '—']); }
    var breakMin = 0, chMin = 0, chN = 0; p.timeline.forEach(function (t) { if (isChargeT(t)) { chMin += t.dur || 0; chN++; } else if (t.type === 'break') breakMin += t.dur || 0; });
    if (chN) rows.push(['Charging stops', E.fmtDur(chMin) + ' (' + chN + ' stop' + (chN > 1 ? 's' : '') + ')']);
    if (breakMin) rows.push(['Lunch / breaks', E.fmtDur(breakMin)]);
    rows.push(['Total travel time', E.fmtDur(p.totals.drive + p.totals.charge + chMin)]);
    el.innerHTML = '<div class="card-head"><h2>Day summary</h2><span class="badge ' + (p.estimate ? 'ovr' : 'ok') + '" id="sum-state">' + (p.estimate ? 'Estimate (offline)' : 'Live routing (OSRM)') + '</span></div>' +
      '<dl class="kv">' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + h(r[1]) + '</dd>'; }).join('') + '</dl>' + warn +
      (p.assumptions.length ? '<div class="assume"><strong>Assumptions</strong><ul>' + p.assumptions.map(function (a) { return '<li>' + h(a) + '</li>'; }).join('') + '</ul></div>' : '') +
      '<p class="muted small-note">Drive times = router time × ' + o.driveFactor + ' (traffic and winter). Arrive ' + o.earlyBuffer + ' min before each arrive-by time.</p>' +
      '<div class="row-actions"><button class="primary" data-go="itin">View itinerary</button></div>';
  }

  /* ---------- itinerary ---------- */
  var itinMap = null, itinLayers = null, itinBounds = null;
  function scheduleMapFit() {
    requestAnimationFrame(function () {
      if (!itinMap) return;
      itinMap.invalidateSize();
      if (itinBounds && itinBounds.isValid()) itinMap.fitBounds(itinBounds, { padding: [32, 32], maxZoom: 13 });
    });
  }
  function addMapPin(lat, lon, lab, kind) {
    if (!itinLayers || typeof L === 'undefined') return;
    var icon = L.divIcon({
      className: 'ddp-pin ddp-pin-' + kind,
      html: '<span>' + lab + '</span>',
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    });
    L.marker([lat, lon], { icon: icon, keyboard: false }).addTo(itinLayers);
  }
  function renderRouteMap(p) {
    var card = $('#itin-map-card'), host = $('#itin-map');
    if (!card || !host) return;
    if (!p || !p.path || !p.path.pts.length) { card.hidden = true; return; }
    card.hidden = false;
    if (typeof L === 'undefined') return;
    if (!itinMap) {
      itinMap = L.map(host, { zoomControl: false, attributionControl: true, scrollWheelZoom: true });
      L.control.zoom({ position: 'topright' }).addTo(itinMap);
      if (typeof L.maplibreGL === 'function') {
        L.maplibreGL({
          style: 'https://tiles.openfreemap.org/styles/liberty',
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, &copy; <a href="https://openfreemap.org/">OpenFreeMap</a>'
        }).addTo(itinMap);
      }
      itinLayers = L.layerGroup().addTo(itinMap);
    }
    itinLayers.clearLayers();
    var latlngs = p.path.pts.map(function (q) { return [q[0], q[1]]; });
    L.polyline(latlngs, { color: '#ffffff', weight: 8, opacity: 0.95, lineJoin: 'round', lineCap: 'round' }).addTo(itinLayers);
    L.polyline(latlngs, { color: '#007AFF', weight: 4, opacity: 1, lineJoin: 'round', lineCap: 'round' }).addTo(itinLayers);
    var n = 0;
    var bounds = L.latLngBounds(latlngs);
    p.nodes.forEach(function (nd) {
      if (nd.kind === 'break' && nd.ref && nd.ref.type === 'charge') { if (nd.ref.b && nd.ref.b.lat != null) { addMapPin(nd.lat, nd.lon, '\u26A1', 'charge'); bounds.extend([nd.lat, nd.lon]); } return; }
      var lab = nd.kind === 'meeting' ? String(++n) : nd.kind === 'start' ? 'S' : nd.kind === 'break' ? ((nd.ref && nd.ref.type === 'lunch') ? 'L' : 'B') : 'E';
      var kind = nd.kind === 'meeting' ? 'meet' : nd.kind;
      addMapPin(nd.lat, nd.lon, lab, kind);
      bounds.extend([nd.lat, nd.lon]);
    });
    ((p.charge && p.charge.stops) || []).forEach(function (s) {
      addMapPin(s.st.la, s.st.lo, '\u26A1', 'charge');
      bounds.extend([s.st.la, s.st.lo]);
    });
    itinBounds = bounds;
    scheduleMapFit();
  }
  function mapLinks(p) {
    var seq = [];
    p.timeline.forEach(function (t) {
      if (t.type === 'start' || t.type === 'meeting' || t.type === 'end') seq.push(t.node.lat.toFixed(5) + ',' + t.node.lon.toFixed(5));
      else if (t.type === 'break' && t.node && t.br && t.br.addr && t.br.lat != null) {
        var ll = t.node.lat.toFixed(5) + ',' + t.node.lon.toFixed(5);
        if (!seq.length || seq[seq.length - 1] !== ll) seq.push(ll);
      }
      else if (t.type === 'charge') seq.push(t.stop.st.la.toFixed(5) + ',' + t.stop.st.lo.toFixed(5));
    });
    var a = 'https://maps.apple.com/?dirflg=d&saddr=' + seq[0] + '&daddr=' + seq.slice(1).join('+to:');
    return { a: a };
  }
  function finalizeState(d) {
    return { ok: true, natural: true, from: d && d.date };
  }
  function renderItin() {
    ensureItinId();
    renderItinPicker();
    renderLive(null);   // v12: clear Live progress first (filled again below for a finalized day)
    var d = (itinId && S.days[itinId]) || null, p = viewPlan();
    var actions = $('#itin-actions'), rest = $('#itin-rest'), card = $('#itin-map-card');
    if (!d) {
      if (actions) actions.innerHTML = '';
      if (rest) rest.innerHTML = '<div class="empty"><strong>No itinerary yet</strong>Add a day on the Plan day tab, then come back here to see the route.</div>';
      if (card) card.hidden = true;
      $('#itin-sub').textContent = '';
      return;
    }
    if (!p) {
      if (actions) actions.innerHTML = '';
      if (rest) rest.innerHTML = '<div class="empty"><strong>Calculating the route…</strong>The map and timeline will show up in a moment.</div>';
      if (card) card.hidden = true;
      $('#itin-sub').textContent = longDate(d.date) + (d.title ? ' \u00b7 ' + d.title : '');
      return;
    }
    if (!p.timeline.some(function (x) { return x.type === 'meeting'; })) {
      if (actions) actions.innerHTML = '';
      if (rest) rest.innerHTML = '<div class="empty"><strong>No itinerary yet</strong>Add at least one meeting with an address and arrive-by time on the Plan day tab.</div>';
      if (card) card.hidden = true;
      $('#itin-sub').textContent = longDate(d.date);
      return;
    }
    $('#itin-sub').textContent = longDate(d.date) + (d.title ? ' \u00b7 ' + d.title : '');
    var o = settings(), tesla = p.tesla, fin = finalizeState(d), ml = mapLinks(p), html = '';
    var warn = p.warnings.map(function (w) { return '<p class="red-note">' + h(w.text) + '</p>'; }).join('');
    var act = '<div class="itin-actions card"><div class="row-actions" style="margin:0">' +
      '<button class="primary" id="btn-fin"' + (fin.ok ? '' : ' disabled') + '>' + (d.finalized ? 'Finalize again' : 'Finalize District Day') + '</button>' +
      '<button class="ghost" id="btn-pdf">Download clerk PDF</button><button class="ghost" id="btn-staff-pdf">Download staff sheet PDF</button><button class="ghost" id="btn-print-clerk">Print clerk sheet</button><button class="ghost" id="btn-print-full">Print full itinerary</button>' +
      '<a class="ghost linkbtn" target="_blank" rel="noopener" href="' + h(ml.a) + '">Apple Maps route</a></div>' +
      '<p class="muted small-note">Finalize is available any time. One click publishes the day for staff phones (when Google storage is connected). The clerk PDF and the staff itinerary PDF are not made automatically: use the Download clerk PDF and Download staff sheet PDF buttons when you want them. Meetings, drives and stops go to the office\u2019s subscribed calendar on their own; there is no calendar file to download.</p>' +
      (d.finalized ? '<p class="signed-note">Finalized ' + new Date(d.finalized.at).toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }) + ' CT \u00b7 Calendar check: ' + h(d.finalized.check) + '</p>' +
        '<div class="fin-panel" id="fin-panel"><p class="muted small-note" style="margin:0 0 8px">Download the clerk PDF or the staff sheet PDF when you want them.</p><div class="row-actions" style="margin:0"><button class="primary" id="dl-clerk">Download clerk PDF</button><button class="primary" id="dl-staff">Download staff sheet PDF</button></div></div>' : '') + '<div id="itin-status"></div></div>';
    if (actions) actions.innerHTML = act;
    html += warn + '<div class="tl card">';
    p.timeline.forEach(function (t) {
      var pct = tesla && t.pct != null ? '<span class="soc">' + Math.max(0, Math.round(t.pct)) + '% battery</span>' : '';
      if (t.type === 'start') html += tlRow('start', E.fmtT(t.at), 'Leave ' + t.node.label, t.node.addr, pct);
      else if (t.type === 'drive') html += tlRow('drive', E.fmtT(t.at) + ' \u2192 ' + E.fmtT(t.end), 'Drive to ' + (t.sub === t.subN - 1 ? t.to.label : 'charger stop'), Math.round(t.miles) + ' mi \u00b7 ' + E.fmtDur(t.end - t.at), pct);
      else if (t.type === 'charge') html += tlRow('charge', E.fmtT(t.at) + ' \u2192 ' + E.fmtT(t.end), 'DC fast charge: ' + t.stop.st.n, t.stop.st.a + ', ' + t.stop.st.c + ' \u00b7 ' + t.stop.st.net + ' \u00b7 up to ' + t.stop.kw + ' kW \u00b7 ' + t.stop.st.p + ' ports' + (t.stop.adapter ? ' \u00b7 CCS (needs adapter)' : ' \u00b7 Tesla/NACS connector') + ' \u00b7 ' + Math.round(t.stop.off) + ' mi off route<br>' + Math.round(t.pctIn) + '% \u2192 ' + Math.round(t.pctOut) + '% \u00b7 adds ' + E.fmtDur(t.end - t.at) + ' (incl. ' + o.stopOverhead + ' min stop overhead)', '');
      else if (t.type === 'meeting') {
        var m = t.meeting, mm = m.m || {};
        html += tlRow(t.late ? 'late' : 'meet', 'Arrive by ' + E.fmtT(t.arriveBy), (m.title || 'Meeting'), (mm.addr ? h(mm.addr) + (isApprox(mm) ? ' <span class="badge ovr" title="' + h(mm.geoNote || '') + '">Approximate location</span>' : '') + '<br>' : '') + (mm.desc ? h(mm.desc) + '<br>' : '') + (mm.wear ? 'Wear: ' + h(mm.wear) + '<br>' : '') + (mm.notes ? 'Notes: ' + h(mm.notes) + '<br>' : '') +
          (t.late ? 'Earliest arrival ' + E.fmtT(t.at) : 'Planned arrival ' + E.fmtT(t.at) + ' \u00b7 ' + E.fmtDur(Math.max(0, t.slack)) + ' to spare') + ' \u00b7 Length ' + E.fmtDur(t.dur) + (t.assumed ? ' <span class="badge ovr">assumed</span>' : '') + ' \u00b7 Leave ' + E.fmtT(t.departAt) +
          (t.near && t.stay >= 90 ? '<br><span class="muted">Idle ' + E.fmtDur(t.stay) + ' here; ' + h(t.near.st.n) + ' is ' + t.near.d.toFixed(1) + ' mi away if you want to top up while parked.</span>' : '') +
          (d.finalized ? '<div class="np-panel" data-np-mid="' + h(m.id || '') + '" data-np-title="' + h(m.title || '') + '" hidden></div>' : ''), pct, true);
      } else if (isChargeT(t)) {
        var cb = t.br || {}, cloc = (t.node && t.node.addr) ? h(t.node.addr) : 'At the previous stop';
        html += tlRow('charge', E.fmtT(t.at) + ' \u2013 ' + E.fmtT(t.end), 'Charging stop', cloc + '<br>Length ' + E.fmtDur(t.dur) + (cb.notes ? '<br>Note: ' + h(cb.notes) : ''), pct);
      } else if (t.type === 'break') {
        var br = t.br || {}, loc = (t.node && t.node.addr) ? h(t.node.addr) : 'Stays at the previous stop';
        html += tlRow('break', E.fmtT(t.at) + ' \u2013 ' + E.fmtT(t.end), t.node.label || (br.type === 'lunch' ? 'Lunch' : 'Break'), loc + '<br>Length ' + E.fmtDur(t.dur) + (t.assumed ? ' <span class="badge ovr">assumed</span>' : '') + (br.notes ? '<br>Note: ' + h(br.notes) : ''), pct);
      } else if (t.type === 'end') html += tlRow('end', E.fmtT(t.at), 'Arrive ' + t.node.label, t.node.addr, pct);
    });
    html += '</div>';
    if (tesla) {
      html += '<div class="card"><h2>DC fast chargers along each leg</h2><p class="muted small-note">Only DC fast chargers are used (Level 1/2 excluded). Showing chargers within ' + o.maxOffRoute + ' mi of the route. Picked stops are marked.</p>';
      p.legs.forEach(function (lg, i) {
        var n1 = p.nodes[i].label, n2 = p.nodes[i + 1].label, picked = lg.stops.map(function (s) { return s.st.id; });
        html += '<details class="legdet"><summary><strong>' + h(n1) + ' \u2192 ' + h(n2) + '</strong> \u00b7 ' + Math.round(lg.miles) + ' mi \u00b7 ' + E.fmtDur(lg.minutes) + ' drive' + (lg.chargeMin ? ' + <span class="badge">' + E.fmtDur(lg.chargeMin) + ' charging</span>' : ' \u00b7 no charging') + ' \u00b7 ' + lg.cands.length + ' DC fast chargers nearby</summary>';
        html += lg.cands.length ? '<table class="chtab"><thead><tr><th>Mile</th><th>Charger</th><th>Network</th><th>kW</th><th>Ports</th><th>Connector</th><th>Last confirmed</th></tr></thead><tbody>' + lg.cands.map(function (c) {
          return '<tr class="' + (picked.indexOf(c.st.id) >= 0 ? 'picked' : '') + '"><td>' + Math.round(c.s - lg.s0) + '</td><td>' + h(c.st.n) + '<br><span class="muted">' + h(c.st.a) + ', ' + h(c.st.c) + '</span></td><td>' + h(c.st.net) + '</td><td>' + (c.st.kw || '?') + '</td><td>' + c.st.p + '</td><td>' + (c.st.nat ? 'Tesla/NACS' : 'CCS') + '</td><td>' + h(c.st.cf || '?') + (picked.indexOf(c.st.id) >= 0 ? ' <span class="badge ok">picked</span>' : '') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">No DC fast chargers within range of this leg.</p>';
        html += '</details>';
      });
      html += '</div>';
    }
    if (rest) rest.innerHTML = html;
    renderRouteMap(p);
    if (d.finalized) { plannerMe().then(function () { if (itinId === d.id) { var c12 = STAFF[d.id]; if (c12 && c12.data && !npBusy()) renderStaff(d, c12.data); } }); loadRoster(false); fillStaff(d); } else { var stx = $('#itin-status'); if (stx) stx.innerHTML = ''; }
    renderLive(d);   // v12
  }
  function tlRow(kind, time, title, body, extra, big) {
    return '<div class="tl-row k-' + kind + '"><div class="tl-time">' + h(time) + '</div><div class="tl-dot"></div><div class="tl-main"><div class="tl-title">' + (kind === 'charge' ? '<span class="badge ok">⚡ Charge</span> ' : kind === 'late' ? '<span class="badge bad">Late</span> ' : kind === 'break' ? '<span class="badge">Break</span> ' : '') + h(title).replace('DC fast charge: ', '') + ' ' + (extra || '') + '</div>' + (body ? '<div class="tl-body">' + (big ? body : body.replace(/&(?!amp;)/g, '&amp;')) + '</div>' : '') + '</div></div>';
  }

  /* ---------- exports ---------- */
  function icsEvents(d, p) {
    var ev = [], n = 0, o = settings();
    p.timeline.forEach(function (t, i) {
      if (t.type === 'drive') ev.push({ uid: d.id + '-d' + i, title: 'Drive: ' + t.from.label + ' → ' + (t.sub === t.subN - 1 ? t.to.label : 'charger stop') + ' (' + Math.round(t.miles) + ' mi)', desc: E.fmtDur(t.end - t.at) + ' drive, ' + Math.round(t.miles) + ' miles.' + (p.estimate ? ' Estimated times.' : ''), loc: t.from.addr, start: t.at, end: t.end, alarm: i === 1 ? 30 : null, cat: 'Drive' });
      else if (t.type === 'charge') ev.push({ uid: d.id + '-c' + i, title: 'DC fast charge: ' + t.stop.st.n, desc: 'About ' + Math.round(t.end - t.at) + ' min. ' + Math.round(t.pctIn) + '% to ' + Math.round(t.pctOut) + '%. ' + t.stop.st.net + ', up to ' + t.stop.kw + ' kW.', loc: t.stop.st.n + ', ' + t.stop.st.a + ', ' + t.stop.st.c + ', WI', start: t.at, end: t.end, cat: 'Charging' });
      else if (t.type === 'meeting') { var m = t.meeting.m, endAt = t.arriveBy + t.dur; ev.push({ uid: d.id + '-m' + (++n), title: m.title || 'Meeting', desc: [m.desc, m.wear ? 'What to wear: ' + m.wear : '', m.notes ? 'Notes: ' + m.notes : '', 'Arrive by ' + E.fmtT(t.arriveBy), t.assumed ? 'Length not entered; ' + t.dur + ' min assumed.' : ''].filter(Boolean).join('\n'), loc: m.addr, start: t.arriveBy, end: endAt, alarm: 15, cat: 'Meeting' }); }
      else if (isChargeT(t)) {
        ev.push({ uid: d.id + '-c' + i, title: 'Charging stop', desc: ['About ' + Math.round(t.dur) + ' min.', t.br.notes ? 'Note: ' + t.br.notes : ''].filter(Boolean).join('\n'), loc: (t.node && t.node.addr) || '', start: t.at, end: t.end, cat: 'Charging' });
      }
      else if (t.type === 'break') {
        var br = t.br || {}, lab = (t.node && t.node.label) || (br.type === 'lunch' ? 'Lunch' : 'Break');
        ev.push({ uid: d.id + '-b' + i, title: lab, desc: [br.type === 'lunch' ? 'Lunch break' : 'Break', t.assumed ? 'Length not entered; ' + t.dur + ' min assumed.' : ('Length: ' + t.dur + ' min'), br.notes ? 'Note: ' + br.notes : ''].filter(Boolean).join('\n'), loc: (t.node && t.node.addr) || '', start: t.at, end: t.end, cat: br.type === 'lunch' ? 'Lunch' : 'Break' });
      }
    });
    return ev;
  }
  function download(name, mime, data) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: mime }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function makeIcs() { var d = viewDay(), p = viewPlan(); return window.DDPIcs.build(d, icsEvents(d, p)); }
  function publishSummary(d, p) {   // v7b PlaceNames: additive fields so the phone can show a saved place by name and pin Start/End correctly
    var s = summaryOut(d, p), st = locOf(d, 'start'), en = locOf(d, 'end');
    s.startLabel = st.label; s.endLabel = en.label; s.startAddr = st.addr; s.endAddr = en.addr;
    s.startLat = st.unresolved ? null : st.lat; s.startLon = st.unresolved ? null : st.lon;
    s.endLat = en.unresolved ? null : en.lat; s.endLon = en.unresolved ? null : en.lon;
    s.startCustom = !LOCS[d.start]; s.endCustom = !LOCS[d.end];
    var st12 = dayStaff(d); if (st12.length) s.staff = st12.map(function (p) { return { id: p.id, name: p.name }; });   // v12: Who's coming (the DD script reads the live list too)
    return s;
  }
  function summaryOut(d, p) { // compact finalized output the phone app reads (no keys, no tokens)
    var items = [];
    p.timeline.forEach(function (t) {
      if (t.type === 'meeting') items.push({ k: 'meeting', id: t.meeting.id, title: t.meeting.title, addr: t.meeting.m.addr, wear: t.meeting.m.wear, desc: t.meeting.m.desc, notes: t.meeting.m.notes, lat: t.node.lat, lon: t.node.lon, by: t.arriveBy, plannedArrive: t.at, departAt: t.departAt });
      else if (t.type === 'charge') items.push({ k: 'charge', title: t.stop.st.n, addr: t.stop.st.a + ', ' + t.stop.st.c, lat: t.stop.st.la, lon: t.stop.st.lo, at: t.at, mins: Math.round(t.end - t.at) });
      else if (t.type === 'drive') items.push({ k: 'drive', to: t.to.label, at: t.at, end: t.end, miles: Math.round(t.miles) });
      else if (isChargeT(t)) items.push({ k: 'charge', id: t.br && t.br.id, title: 'Charging stop', addr: (t.node && t.node.addr) || '', lat: t.node && t.node.lat, lon: t.node && t.node.lon, at: t.at, mins: Math.round(t.dur), notes: (t.br && t.br.notes) || '' });
      else if (t.type === 'break') items.push({ k: 'break', id: t.br && t.br.id, type: (t.br && t.br.type) || 'break', title: (t.node && t.node.label) || 'Break', addr: (t.node && t.node.addr) || '', notes: (t.br && t.br.notes) || '', at: t.at, end: t.end, dur: t.dur });
    });
    return { date: d.date, start: locOf(d, 'start').label, end: locOf(d, 'end').label, leaveAt: p.leaveAt, arriveEnd: p.arriveEnd, vehicle: d.vehicle, items: items };
  }
  function staffOpts(d, p) {
    var info = clerkInfo(), o = settings();
    var rows = [];
    (p.timeline || []).forEach(function (t) {
      if (t.type === 'start') rows.push({ kind: 'start', time: E.fmtT(t.at), title: 'Leave ' + t.node.label, lines: [['', t.node.addr]] });
      else if (t.type === 'drive') rows.push({ kind: 'drive', time: E.fmtT(t.at) + ' \u2013 ' + E.fmtT(t.end), title: 'Drive to ' + (t.sub === t.subN - 1 ? t.to.label : 'charger stop'), lines: [['', Math.round(t.miles) + ' mi \u00b7 ' + E.fmtDur(t.end - t.at) + (p.estimate ? ' (estimate)' : '')]] });
      else if (t.type === 'charge') rows.push({ kind: 'charge', time: E.fmtT(t.at) + ' \u2013 ' + E.fmtT(t.end), title: 'DC fast charge: ' + t.stop.st.n, lines: [['Location', t.stop.st.a + ', ' + t.stop.st.c], ['Network', t.stop.st.net + ' \u00b7 up to ' + t.stop.kw + ' kW \u00b7 ' + t.stop.st.p + ' ports' + (t.stop.adapter ? ' \u00b7 CCS (needs adapter)' : ' \u00b7 Tesla/NACS connector')], ['Charge', Math.round(t.pctIn) + '% to ' + Math.round(t.pctOut) + '% \u00b7 adds ' + E.fmtDur(t.end - t.at)]] });
      else if (t.type === 'meeting') {
        var m = t.meeting.m || {};
        rows.push({ kind: 'meeting', time: 'Arrive by ' + E.fmtT(t.arriveBy), title: m.title || 'Meeting', lines: [
          ['Location', m.addr], ['', m.desc], ['Wear', m.wear], ['Duration', E.fmtDur(t.dur) + (t.assumed ? ' (assumed; length was not entered)' : '')],
          ['Arrival', t.late ? 'Earliest arrival ' + E.fmtT(t.at) + ' (late)' : 'Planned arrival ' + E.fmtT(t.at) + ' \u00b7 leave ' + E.fmtT(t.departAt)],
          ['Notes', m.notes]
        ] });
      } else if (isChargeT(t)) {
        rows.push({ kind: 'charge', time: E.fmtT(t.at) + ' – ' + E.fmtT(t.end), title: 'Charging stop', lines: [
          ['Location', (t.node && t.node.addr) || 'At the previous stop'],
          ['Duration', E.fmtDur(t.dur)],
          ['Note', t.br.notes]
        ] });
      } else if (t.type === 'break') {
        var br = t.br || {};
        rows.push({ kind: 'break', time: E.fmtT(t.at) + ' – ' + E.fmtT(t.end), title: (t.node && t.node.label) || (br.type === 'lunch' ? 'Lunch' : 'Break'), lines: [
          ['Location', (t.node && t.node.addr) || 'Stays at the previous stop'],
          ['Duration', E.fmtDur(t.dur) + (t.assumed ? ' (assumed; length was not entered)' : '')],
          ['Note', br.notes]
        ] });
      } else if (t.type === 'end') rows.push({ kind: 'end', time: E.fmtT(t.at), title: 'Arrive ' + t.node.label, lines: [['', t.node.addr]] });
    });
    var totals = E.fmtDur(p.totals.drive) + ' driving \u00b7 ' + Math.round(p.totals.miles) + ' mi';
    if (p.tesla) totals += ' \u00b7 charging ' + (p.totals.stops ? E.fmtDur(p.totals.charge) + ' (' + p.totals.stops + ' stop' + (p.totals.stops > 1 ? 's' : '') + ')' : 'none needed');
    var breakMin = 0, chMin = 0, chN = 0; (p.timeline || []).forEach(function (t) { if (isChargeT(t)) { chMin += t.dur || 0; chN++; } else if (t.type === 'break') breakMin += t.dur || 0; });
    if (chN) totals += ' \u00b7 charging stops ' + E.fmtDur(chMin);
    if (breakMin) totals += ' \u00b7 lunch/breaks ' + E.fmtDur(breakMin);
    return Object.assign({}, info, {
      vehicle: '',
      startLabel: locOf(d, 'start').label, startAddr: locOf(d, 'start').addr,
      endLabel: locOf(d, 'end').label, endAddr: locOf(d, 'end').addr,
      leaveAt: E.fmtT(p.leaveAt), arriveEnd: E.fmtT(p.arriveEnd), totals: totals, rows: rows
    });
  }
  /* v6 ClerkFormat: rows for the clerk agenda (the format the office sent the Chief Clerk before): time range
     (arrive-by time to the end of the meeting when a length was entered), title, address, description; lunch and
     breaks as "Break for Lunch" / "Break". Still no drives, charging stops, attire or notes. */
  function clerkRows() {
    var d = viewDay(), p = viewPlan(), rows = [];
    d.meetings.forEach(function (m) {
      var t = E.parseHM(m.time); if (t == null) return;
      var dur = (m.dur === '' || m.dur == null || isNaN(+m.dur) || +m.dur <= 0) ? null : +m.dur;
      rows.push({ at: t, time: E.fmtT(t), endTime: dur ? E.fmtT(t + dur) : '', title: m.title || 'Meeting', desc: m.desc, addr: m.addr });
    });
    ((p && p.timeline) || []).forEach(function (t) {
      if (t.type !== 'break' || t.at == null || isChargeT(t)) return;
      var lunch = (t.br && t.br.type) === 'lunch';
      rows.push({ at: t.at, kind: 'break', breakType: lunch ? 'lunch' : 'break', sep: 'dash', time: E.fmtT(t.at), endTime: t.end != null ? E.fmtT(t.end) : '', title: lunch ? 'Break for Lunch' : 'Break' });
    });
    return rows.sort(function (a, b) { return a.at - b.at; });
  }
  function csTime(t) { return String(t || '').replace(/\s*([AP])M\b/i, function (_, a) { return a.toLowerCase() + 'm'; }).trim(); }
  function csOrd(dateLong) {   // "Friday, April 10, 2026" -> "Friday, April 10<sup>th</sup>, 2026"
    var m = /^(.*?\b)(\d{1,2})(,\s*\d{4})\s*$/.exec(String(dateLong || '')); if (!m) return h(dateLong);
    var n = +m[2], v = n % 100, o = (v >= 11 && v <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
    return h(m[1] + m[2]) + '<sup>' + o + '</sup>' + h(m[3]);
  }
  function clerkInfo() { var d = viewDay(), o = settings(); return { dateLong: longDate(d.date), dateShort: shortDate(d.date), preparedBy: o.preparedBy, prepared: longDate(ctToday()), seal: window.DDP_SEAL, staffAlong: staffAlongText(d) }; }   // v12: + staffAlong
  function clerkPdf() { return window.DDPPdf.build(viewDay(), clerkRows(), clerkInfo()); }
  function staffPdf() { return window.DDPPdf.buildStaff(viewDay(), viewPlan(), staffOpts(viewDay(), viewPlan())); }
  function filePack() {
    var d = viewDay(), ics = makeIcs();
    return {
      clerk: { name: 'Callahan-AD35-District-Meetings-' + d.date + '.pdf', mime: 'application/pdf', data: clerkPdf().output('blob') },
      staff: { name: 'Callahan-AD35-District-Day-Staff-' + d.date + '.pdf', mime: 'application/pdf', data: staffPdf().output('blob') },
      ics: { name: 'District-Day-' + d.date + '.ics', mime: 'text/calendar;charset=utf-8', data: ics, text: ics }
    };
  }
  var lastPack = null;
  function offerPack(pack, auto) {
    lastPack = pack;
    if (!auto) return;
    // Stagger the three downloads. Safari often allows only the first from one click; the results panel always has all three buttons.
    var order = [pack.clerk, pack.staff];   // v8: no calendar file download (the subscribed calendar gets the events)
    order.forEach(function (f, i) { setTimeout(function () { download(f.name, f.mime, f.data); }, i * 550); });
  }
  function renderEditorFinalize() {
    var box = $('#plan-fin'); if (!box) return;
    var d = cur(); if (!d) { box.innerHTML = ''; var b0 = $('#btn-fin-plan'); if (b0) b0.disabled = true; return; }
    var fin = finalizeState(d);
    var hasMeet = plan && plan.timeline && plan.timeline.some(function (x) { return x.type === 'meeting'; });
    var btn = $('#btn-fin-plan'); if (btn) btn.disabled = !(fin.ok && hasMeet);
    var html = '';
    if (!hasMeet) html += '<p class="muted small-note">Add at least one meeting with an address and arrive-by time before you finalize.</p>';
    else html += '<p class="muted small-note">Finalize is available any time. One click publishes the day for staff phones (when Google storage is connected). The clerk PDF and the staff itinerary PDF are not made automatically: use the Download clerk PDF and Download staff sheet PDF buttons when you want them. Meetings, drives and stops go to the office\u2019s subscribed calendar on their own; there is no calendar file to download.</p>';
    if (d.finalized) html += '<p class="signed-note">Finalized ' + new Date(d.finalized.at).toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }) + ' CT · Calendar check: ' + h(d.finalized.check) + '</p>' +
      '<div class="fin-panel"><p class="muted small-note" style="margin:0 0 8px">Download the clerk PDF or the staff sheet PDF when you want them.</p><div class="row-actions" style="margin:0"><button class="primary" id="dl-clerk">Download clerk PDF</button><button class="primary" id="dl-staff">Download staff sheet PDF</button></div></div>';
    box.innerHTML = html;
  }
  function finalize() {
    var d = viewDay(), p = viewPlan(), fin = finalizeState(d); if (!fin.ok || !p) return;
    var icsText = makeIcs(), v = window.DDPIcs.validate(icsText);   // v11 PdfOnClick: finalize no longer builds the PDFs
    if (!v.ok) { alert('Calendar file failed its check: ' + v.errors.join('; ')); return; }
    var summary = publishSummary(d, p);
    if (!d.uid) d.uid = dayUid();   // v10: this finalized copy carries the day's own id
    d.finalized = { at: Date.now(), check: v.events + ' events OK', summary: summary }; touch(d);
    if (itinPlanCache[d.id]) delete itinPlanCache[d.id];
    renderItin(); renderPlan(); renderEditorFinalize(); renderDaysList();
    publishFinalized(d, p, null, summary);   // v11: no PDF files sent (no Drive save)
    toast('Finalized. The day is published for staff phones and the calendar. Download the PDFs with the buttons when you want them.');
    return true;
  }
  function renderClerkSheet() {   // v6 ClerkFormat: same layout as the clerk PDF
    var info = clerkInfo(), rows = clerkRows(), A6 = window.DDPClerkAssets;
    $('#clerk-sheet').innerHTML = '<div class="cs-header">Around the 35<sup>th</sup> District Day Agenda</div>' +
      (A6 && A6.logo ? '<img class="cs-logo" src="' + A6.logo + '" alt="Around the 35th District Days">' : '') +
      '<h1 class="cs-title">Representative Calvin Callahan District Day Agenda</h1><div class="cs-date">' + csOrd(info.dateLong) + '</div>' + (info.staffAlong ? '<div class="cs-date cs-along">Staff along: ' + h(info.staffAlong) + '</div>' : '') +   // v12
      (rows.length ? rows.map(function (r) {
        var tr = csTime(r.time) + (r.endTime ? ' \u2013 ' + csTime(r.endTime) : ''), body = h(r.title) + (r.addr ? ' - ' + h(r.addr) : '');
        var bl = r.desc ? String(r.desc).split(/\n+/).filter(Boolean) : [];
        return '<div class="cs-entry"><p class="cs-line"><b' + (r.sep === 'dash' ? '' : ' class="cs-t"') + '>' + h(tr) + (r.sep === 'dash' ? ' \u2013 ' : '') + '</b>' + body + '</p>' +
          (bl.length ? '<ul class="cs-bul">' + bl.map(function (b) { return '<li>' + h(b) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
      }).join('') : '<p class="cs-line">No meetings entered.</p>') +
      '<div class="cs-footer">#Aroundthe35th</div>';
  }
  function printMode(mode) { if (mode === 'clerk') renderClerkSheet(); document.body.classList.add('print-' + mode); setTimeout(function () { window.print(); setTimeout(function () { document.body.classList.remove('print-' + mode); }, 300); }, 80); }

  /* ---------- saved days ---------- */
  function renderDaysList() {
    var box = $('#days-list'); if (!box) return; var ids = Object.keys(S.days).sort();
    if (!ids.length) { box.innerHTML = '<div class="empty"><strong>No saved days yet</strong>Start a new day, then Save when you are done editing.</div>'; return; }
    box.innerHTML = ids.map(function (id) {
      var d = S.days[id], nB = (d.breaks || []).length;
      return '<div class="entry" data-did="' + id + '"><div class="entry-top"><div class="e-main"><div class="e-titlerow"><span class="e-title">' + h(longDate(id)) + '</span>' + (d.finalized ? '<span class="badge ok">Finalized</span>' : '<span class="badge off">Draft</span>') + (d.sample ? '<span class="badge ovr">Sample</span>' : '') + '</div>' +
        '<div class="e-meta">' + d.meetings.length + ' meeting' + (d.meetings.length === 1 ? '' : 's') + (nB ? ' · ' + nB + ' break' + (nB === 1 ? '' : 's') : '') + ((d.charges || []).length ? ' · ' + d.charges.length + ' charging stop' + (d.charges.length === 1 ? '' : 's') : '') + ' · ' + h(locOf(d, 'start').label) + ' → ' + h(locOf(d, 'end').label) + (d.title ? ' · ' + h(d.title) : '') + '</div></div>' +
        '<div class="e-btns"><button class="primary" data-day="open">Open / Edit</button><button class="ghost" data-day="dup">Duplicate to another date</button><button class="ghost" data-day="del">Delete</button></div></div></div>';
    }).join('');
  }
  function confirmDlg(msg, yes, yesLabel) {
    var o = document.createElement('div'); o.className = 'overlay'; o.innerHTML = '<div class="dialog small" role="dialog"><h2>Are you sure?</h2><p class="muted">' + h(msg) + '</p><div class="dialog-actions"><button class="ghost" data-x="no">Cancel</button><button class="danger" data-x="yes">' + h(yesLabel || 'Delete') + '</button></div></div>';
    o.addEventListener('click', function (e) { var x = e.target.getAttribute && e.target.getAttribute('data-x'); if (x === 'yes') yes(); if (x || e.target === o) o.remove(); }); document.body.appendChild(o);
  }

  /* ---------- settings ---------- */
  var SET_FIELDS = [
    ['driveFactor', 'Drive time multiplier', 'Router time × this for traffic and winter. 1.00 = router time.'], ['earlyBuffer', 'Arrive this many minutes early', ''], ['defaultDur', 'Meeting length if left blank (min)', 'Shown as an assumption wherever it is used.']];
  function renderSettings() {
    var o = settings();
    $('#set-fields').innerHTML = SET_FIELDS.map(function (f) { return '<div class="field"><label>' + f[1] + '</label><input type="number" step="any" data-set="' + f[0] + '" value="' + o[f[0]] + '">' + (f[2] ? '<p class="muted small-note" style="margin:0">' + f[2] + '</p>' : '') + '</div>'; }).join('');
    renderPlaces();
    renderScriptSettings();
    renderLeaveAlert();   // v12
  }

  /* ---------- wiring ---------- */
  function renderAll() { renderPlan(); renderDaysList(); renderSettings(); }
  var wired = false;
  function wire() {
    if (wired) return;
    wired = true;
    document.addEventListener('click', function (e) {
      var t = e.target.closest('button, a'); if (!t) return;
      if (t.dataset.section) { if (t.dataset.section === 'plan') showPlanList(); else show(t.dataset.section); }
      else if (t.dataset.go) show(t.dataset.go);
      else if (t.dataset.pick) { var d = cur(); if (!d) return; d[t.dataset.pick] = t.dataset.v; touch(); renderPlan(); recalc(true); }
      else if (t.dataset.veh) { var d2 = cur(); if (!d2) return; d2.vehicle = t.dataset.veh; touch(); renderPlan(); recalc(true); }
      else if (t.dataset.act === 'del' || t.dataset.chg === 'del') { var st0 = t.closest('.stop.item'); if (st0) removeItem(st0.getAttribute('data-id')); }
      else if (t.dataset.toggle) { flushMeetings(); flushBreaks(); flushCharges(); collapsed[t.dataset.toggle] = !collapsed[t.dataset.toggle]; renderDayPlan(); }
      else if (t.dataset.fold) { flushMeetings(); flushBreaks(); flushCharges(); collapsed[t.dataset.fold] = true; if (cur()) touch(); renderDayPlan(); recalc(true); }
      else if (t.id === 'btn-col-all' || t.id === 'btn-exp-all') { if (!cur()) return; flushMeetings(); flushBreaks(); flushCharges(); dayItems(cur()).forEach(function (it) { collapsed[it.id] = t.id === 'btn-col-all'; }); renderDayPlan(); }
      else if (t.id === 'btn-add') addItem('meeting');
      else if (t.id === 'btn-add-charge') addItem('charge');
      else if (t.id === 'btn-manual-charge') { var dm = cur(); if (!dm) return; ensureCharges(dm); touch(); renderDayPlan(); recalc(true); }
      else if (t.dataset.saveloc) saveLocation(t.dataset.saveloc);
      else if (t.dataset.slAdd) slAdd(t.dataset.slAdd);
      else if (t.dataset.slEdit) { slEdit = { kind: t.dataset.slEdit, id: t.dataset.id }; slRenderPage(t.dataset.slEdit); }
      else if (t.dataset.slCancel) { var ek = slEdit && slEdit.kind; slEdit = null; if (ek) slRenderPage(ek); }
      else if (t.dataset.slSave) slSaveEdit(t.dataset.slSave, t.dataset.id);
      else if (t.dataset.slRemove) slRemove(t.dataset.slRemove, t.dataset.id);
      else if (t.dataset.delplace) { var pid = t.dataset.delplace, pl = findPlace(pid); if (!pl) return; confirmDlg('Remove \u201c' + pl.label + '\u201d from the saved list? Days that already use it keep the address.', function () { S.settings.places = placesList().filter(function (x) { return x.id !== pid; }); touch(); renderSettings(); if (cur()) renderDayPlan(); }, 'Remove'); }
      else if (t.id === 'btn-new') { newDay(); touch(); renderAll(); openEditor(S.current); }
      else if (t.id === 'btn-save-day') saveAndReturn();
      else if (t.id === 'btn-fin' || t.id === 'btn-fin-plan') finalize();
      else if (t.id === 'btn-add-lunch' || t.id === 'btn-add-break') addItem(t.id === 'btn-add-lunch' ? 'lunch' : 'break');
      else if (t.dataset.brk === 'del') { var st1 = t.closest('.stop.item'); if (st1) removeItem(st1.getAttribute('data-id')); }
      else if (t.id === 'btn-pdf' || t.id === 'dl-clerk') { lastPack = filePack(); download(lastPack.clerk.name, lastPack.clerk.mime, lastPack.clerk.data); }   // v11: built fresh on click
      else if (t.id === 'btn-staff-pdf' || t.id === 'dl-staff') { lastPack = filePack(); download(lastPack.staff.name, lastPack.staff.mime, lastPack.staff.data); }
      else if (t.dataset && t.dataset.relocate) relocateItem(t.dataset.relocate);
      else if (t.id === 'btn-reopen') reopenDay();
      else if (t.dataset && t.dataset.npPhoto) viewStaffPhoto(t.dataset.npPhoto, t.dataset.npCap || '');
      else if (t.id === 'dl-ics') { lastPack = lastPack || filePack(); download(lastPack.ics.name, lastPack.ics.mime, lastPack.ics.data); }
      else if (t.id === 'btn-print-clerk') printMode('clerk'); else if (t.id === 'btn-print-full') printMode('full');
      else if (t.id === 'btn-ics' ) download('District-Day-' + viewDay().date + '.ics', 'text/calendar', makeIcs());
      else if (t.id === 'btn-itin-past') {
        showPastItin = !showPastItin;
        if (!showPastItin && itinId && isPastDay(itinId)) {
          itinId = defaultItinId();
          if (itinId) loadItinPlan(itinId); else { itinPlan = null; renderItin(); }
        } else {
          renderItinPicker();
        }
      }
      else if (t.getAttribute('data-itin-day')) { selectItinDay(t.getAttribute('data-itin-day')); }
      else if (t.id === 'btn-connect') connectScript();
      else if (t.id === 'btn-change-connection') {
        confirmDlg('Changing this can break saving for the whole office. Continue?', function () {
          scriptUnlocked = true; renderScriptSettings();
        }, 'Continue');
      }
      else if (t.dataset.day) { var id = t.closest('[data-did]').getAttribute('data-did'), act = t.dataset.day;
        if (act === 'open') { openEditor(id); }
        else if (act === 'del') confirmDlg('Delete the day ' + longDate(id) + '?', function () { markDeleted(S.days[id]); delete S.days[id]; if (S.current === id) S.current = Object.keys(S.days)[0] || null; touch(); renderAll(); showPlanList(); });
        else if (act === 'dup') { var nd = JSON.parse(JSON.stringify(S.days[id])), nid = addDays(id, 7); while (S.days[nid]) nid = addDays(nid, 1); nd.id = nd.date = nid; nd.uid = dayUid(); nd.finalized = null; nd.sample = false; nd.updatedAt = Date.now(); if (!nd.breaks) nd.breaks = []; S.days[nid] = nd; touch(); renderAll(); showPlanList(); toast('Duplicated to ' + longDate(nid) + '.'); } }
    });
    function onField(t, ev) {
      var m = findM(t); if (!m) return;
      writeField(m, t); touch();
      if (t.getAttribute('data-f') === 'addr') scheduleLocate(m, ev === 'blur');
      else recalc();
    }
    document.addEventListener('input', function (e) {
      var t = e.target, d = cur();
      if (t.dataset && t.dataset.f) onField(t, 'input');
      else if (t.dataset && t.dataset.bf) {
        var bEl = t.closest('.brk'), b = bEl && cur() && cur().breaks.find(function (x) { return x.id === bEl.getAttribute('data-bid'); });
        if (b) { writeBreakField(b, t); touch(); if (t.getAttribute('data-bf') === 'addr') scheduleLocate(b, false); else if (t.getAttribute('data-bf') === 'startMode' || t.getAttribute('data-bf') === 'type') renderBreaks(); else recalc(); }
      }
      else if (t.id === 'f-title') { if (!d) return; d.title = t.value; touch(); }
      else if (t.id === 'f-prep') { S.settings.preparedBy = t.value; touch(); }
      else if (t.id === 'f-soc') { if (!d) return; d.startPct = t.value === '' ? null : +t.value; touch(); recalc(); }
      else if (t.dataset && t.dataset.set) { S.settings[t.dataset.set] = +t.value; touch(); cacheLegs = {}; recalc(); }
      else if (t.dataset && t.dataset.cf) { var c = findC(t); if (c) { writeChargeField(c, t); touch(); if (t.getAttribute('data-cf') === 'addr') scheduleLocate(c, false); else recalc(); } }
      else if (t.dataset && t.dataset.endaddr) { if (!d) return; var w = t.dataset.endaddr, cc = d[w + 'Custom'] || (d[w + 'Custom'] = { addr: '', lat: null, lon: null }); if (cc.addr !== t.value) { cc.addr = t.value; cc.lat = cc.lon = null; cc.geoNote = ''; delete cc.placeId; delete cc.label; } touch(); locateEnd(w, false); }
    });
    document.addEventListener('change', function (e) {
      var t = e.target, d = cur();
      if (t.dataset && t.dataset.f) onField(t, 'change');
      else if (t.dataset && t.dataset.bf) {
        var bEl2 = t.closest('.brk'), b2 = bEl2 && cur() && cur().breaks.find(function (x) { return x.id === bEl2.getAttribute('data-bid'); });
        if (b2) { writeBreakField(b2, t); touch(); if (t.getAttribute('data-bf') === 'addr') scheduleLocate(b2, true); else if (t.getAttribute('data-bf') === 'startMode' || t.getAttribute('data-bf') === 'type') renderBreaks(); else recalc(true); }
      }
      else if (t.id === 'f-date') { if (!d || !t.value) return; var old = d.id; if (S.days[t.value] && t.value !== old) { toast('A day is already saved for that date. Opening it.'); S.current = t.value; } else { markDeleted(d); delete S.days[old]; d.id = d.date = t.value; S.days[t.value] = d; S.current = t.value; d.finalized = null; } touch(); renderAll(); recalc(true); }
      else if (t.dataset && t.dataset.end) setEnd(t.dataset.end, t.value);
      else if (t.dataset && t.dataset.slpick) slPick(t);   // v9 SavedLists
      else if (t.dataset && t.dataset.cf) { var c2 = findC(t); if (c2) { writeChargeField(c2, t); touch(); if (t.getAttribute('data-cf') === 'addr') scheduleLocate(c2, true); else recalc(true); } }
    });
    document.addEventListener('focusout', function (e) {
      var t = e.target;
      if (t.dataset && t.dataset.f) onField(t, 'blur');
      else if (t.dataset && t.dataset.endaddr) locateEnd(t.dataset.endaddr, true);
      else if (t.dataset && t.dataset.bf === 'addr') {
        var bEl3 = t.closest('.brk'), b3 = bEl3 && cur() && cur().breaks.find(function (x) { return x.id === bEl3.getAttribute('data-bid'); });
        if (b3) { writeBreakField(b3, t); touch(); scheduleLocate(b3, true); }
      }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f === 'addr') e.target.blur(); });
    document.addEventListener('click', function (e) {   // tap a folded line to reopen it
      if (!e.target.closest || e.target.closest('button, a, .grip')) return;
      var c = e.target.closest('#dayplan .entry.compact'); if (!c) return;
      collapsed[c.getAttribute('data-open')] = false; renderDayPlan();
      var el = document.querySelector('.stop.item[data-id="' + c.getAttribute('data-open') + '"]'); if (el) el.scrollIntoView({ block: 'nearest' });
    });
    wireDrag();
  }
  function simulateOther() { // demo of rev conflict + merge: writes a new day straight into the simulated backend
    var b = Store.backend(); b.get().then(function (r) { var st = r.has ? JSON.parse(r.body) : { v: 1, settings: {}, days: {} }; var id = addDays(ctToday(), 3); st.days[id] = { id: id, date: id, title: 'Added from another device', start: 'pr', end: 'pr', vehicle: 'gas', meetings: [{ id: uid(), title: 'Added on another device', desc: '', wear: '', addr: 'Madison, WI', lat: 43.0731, lon: -89.4012, time: '10:00', dur: 30 }], breaks: [], finalized: null, updatedAt: Date.now() }; return b.put(JSON.stringify(st), r.rev); }).then(function () { touch(); });
  }

  /* ---------- boot ---------- */
  function trelloCtx() { return window.DDPGoogle ? DDPGoogle.trelloIframe() : null; }
  var scriptUnlocked = false;
  function renderScriptSettings() {
    var el = $('#script-status'), input = $('#script-url');
    var locked = $('#script-locked'), edit = $('#script-edit'), note = $('#script-edit-note');
    var G = window.DDPGoogle;
    if (!G) { if (el) el.textContent = 'Google storage is not loaded.'; return; }
    G.getConfig(trelloCtx()).then(function (cfg) {
      var connected = !!(cfg && cfg.on && cfg.u);
      if (connected && !scriptUnlocked) {
        if (edit) edit.hidden = true;
        if (locked) locked.hidden = false;
        if (input) input.value = '';
        if (el) el.textContent = '';
        return;
      }
      if (edit) edit.hidden = false;
      if (locked) locked.hidden = true;
      if (input) input.value = '';
      if (note) note.hidden = !connected;
      if (!el) return;
      if (connected) el.textContent = 'The current connection stays until a new URL is saved successfully.';
      else if (cfg && cfg.u) el.textContent = 'A URL is saved but not yet connected.';
      else el.textContent = 'Not connected yet. Paste the Web App URL and click Save and connect.';
    });
  }
  function connectScript() {
    var G = window.DDPGoogle, url = ($('#script-url') && $('#script-url').value) || '';
    if (!G) return;
    var st = $('#script-status'); if (st) st.textContent = 'Connecting…';
    G.connect(trelloCtx(), url).then(function () {
      return G.attach(trelloCtx());
    }).then(function () {
      scriptUnlocked = false;
      toast('Connected to Google storage.');
      renderScriptSettings();
      return Store.load().then(function (stt) {
        S = stt;
        if (!S.days) S.days = {};
        Object.keys(S.days).forEach(function (id) { if (!S.days[id].breaks) S.days[id].breaks = []; });
        renderAll(); showPlanList(); setSync('saved');
      });
    }, function (err) {
      var msg = {
        BAD_URL: 'That does not look like an Apps Script Web App URL (it should end in /exec).',
        NETWORK: 'Could not reach the script. Check the URL and the deployment.',
        TIMEOUT: 'The script did not answer in time.',
        BAD_SECRET: 'This board’s access key was refused.',
        CONFIG_SAVE: 'Could not save the setting.',
        BAD_RESPONSE: 'The script answered in an unexpected way.'
      };
      if (st) st.textContent = msg[err && err.code] || ('Could not connect (' + ((err && err.code) || 'error') + ').');
      toast('Could not connect to Google storage.');
    });
  }
  /* Office Hub-style loader: only for the first open, never for silent auto-refresh. */
  var LOAD_TIMEOUT_MS = 20000;
  function hideLoader() {
    var loader = $('#app-loader');
    if (!loader || loader.classList.contains('is-done')) return;
    loader.classList.add('is-done');
    setTimeout(function () { if (loader.parentNode) loader.parentNode.removeChild(loader); }, 400);
  }
  function showLoaderError(msg) {
    var loader = $('#app-loader');
    if (!loader || loader.classList.contains('is-done')) return;
    var text = loader.querySelector('.loader-text');
    if (text) text.textContent = msg || 'Could not load District Day. Close and reopen this window.';
    if (!loader.querySelector('[data-loader="retry"]')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'primary';
      btn.setAttribute('data-loader', 'retry');
      btn.textContent = 'Try again';
      btn.addEventListener('click', function () {
        if (text) text.textContent = 'Loading District Day\u2026';
        btn.remove();
        firstLoad();
      });
      loader.appendChild(btn);
    }
  }
  function applyPulledState() {
    if (!S.days) S.days = {};
    Object.keys(S.days).forEach(function (id) { if (!S.days[id].breaks) S.days[id].breaks = []; });
    if (!S.current || !S.days[S.current]) S.current = Object.keys(S.days).sort()[0] || null;
    renderAll();
    var itin = document.querySelector('[data-section-panel="itin"]');
    if (itin && !itin.hidden) { ensureItinId(); if (itinId) loadItinPlan(itinId); else renderItin(); }
    var ed = $('#plan-editor');
    if (ed && !ed.hidden && cur()) { renderPlan(); renderEditorFinalize(); }
  }
  var pulling = false, refreshTimer = 0, REFRESH_MS = 60000;
  function isMidEdit() {
    if (pulling) return true;
    var pill = $('#sync-pill');
    if (pill && /Saving/.test(pill.textContent || '')) return true;
    if (Date.now() - lastEditAt < 2000) return true;
    var ae = document.activeElement, ed = $('#plan-editor');
    if (ae && ed && !ed.hidden && ed.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return true;
    return false;
  }
  function refreshFromGoogle(opts) {
    opts = opts || {};
    if (!opts.force && isMidEdit()) return Promise.resolve({ skipped: true, reason: 'mid-edit' });
    if (!opts.force && typeof document !== 'undefined' && document.hidden) return Promise.resolve({ skipped: true, reason: 'hidden' });
    if (typeof Store.pull !== 'function') return Promise.resolve({ skipped: true, reason: 'no-pull' });
    pulling = true;
    return Store.pull().then(function (r) {
      pulling = false;
      if (r && r.pulled) applyPulledState();
      return r;
    }, function (err) { pulling = false; throw err; });
  }
  function startAutoRefresh() {
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refreshFromGoogle();
    });
    window.addEventListener('focus', function () { refreshFromGoogle(); });
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(function () {
      if (!document.hidden && !isMidEdit()) refreshFromGoogle();
    }, REFRESH_MS);
  }

  function blobToB64(blob) {
    return new Promise(function (resolve) {
      var r = new FileReader();
      r.onload = function () {
        var s = String(r.result || ''), i = s.indexOf(',');
        resolve(i >= 0 ? s.slice(i + 1) : s);
      };
      r.readAsDataURL(blob);
    });
  }
  function publishFinalized(d, p, pack, summary) {
    var backend = Store.backend();
    if (!backend || typeof backend.finalize !== 'function') return Promise.resolve();
    summary = Object.assign({}, summary, {
      dayUid: d.uid || '',   // v10: lets the District Day script tell this day from a new day on the same date
      finAt: (d.finalized && d.finalized.at) || null,
      startAddr: locOf(d, 'start').addr,
      endAddr: locOf(d, 'end').addr,
      startLabel: locOf(d, 'start').label,
      endLabel: locOf(d, 'end').label,
      preparedBy: settings().preparedBy,
      leaveAt: p.leaveAt,
      arriveEnd: p.arriveEnd,
      totals: (function () {
        var t = E.fmtDur(p.totals.drive) + ' driving · ' + Math.round(p.totals.miles) + ' mi';
        if (p.tesla) t += ' · charging ' + (p.totals.stops ? E.fmtDur(p.totals.charge) : 'none needed');
        var cm = 0; p.timeline.forEach(function (x) { if (isChargeT(x)) cm += x.dur || 0; }); if (cm) t += ' · charging stops ' + E.fmtDur(cm);
        return t;
      })(),
      legs: (p.legs || []).map(function (lg, i) {
        return { fromLabel: p.nodes[i] && p.nodes[i].label, toLabel: p.nodes[i + 1] && p.nodes[i + 1].label, miles: lg.miles, minutes: lg.minutes, chargeMin: lg.chargeMin, estimate: !!lg.estimate };
      }),
      chargeStops: ((p.charge && p.charge.stops) || []).map(function (s, i) {
        var st = s.st || {};
        return { name: st.n, addr: st.a, city: st.c, network: st.net, kw: s.kw || st.kw, ports: st.p, connector: st.nat ? 'Tesla/NACS' : 'CCS', arrivePct: s.pctIn, departPct: s.pctOut, minutes: s.minutes, offRouteMi: s.off, lat: st.la, lon: st.lo, legSort: i };
      }).concat(p.timeline.filter(isChargeT).map(function (x, i) {
        return { name: 'Charging stop', addr: (x.node && x.node.addr) || '', city: '', network: '', kw: '', ports: '', connector: '', arrivePct: '', departPct: '', minutes: Math.round(x.dur), offRouteMi: '', lat: x.node && x.node.lat, lon: x.node && x.node.lon, legSort: 100 + i, manual: true, notes: (x.br && x.br.notes) || '' };
      }))
    });
    return Promise.resolve().then(function () {   // v11 PdfOnClick: no clerk/staff PDF is built or sent to Google Drive
      return backend.finalize({
        day: { id: d.id, date: d.date, title: d.title, start: d.start, end: d.end, vehicle: d.vehicle, startPct: d.startPct, meetings: d.meetings, breaks: d.breaks, charges: d.charges, order: d.order, startCustom: d.startCustom, endCustom: d.endCustom, updatedAt: d.updatedAt, uid: d.uid || '', preparedBy: settings().preparedBy },
        summary: summary,
        files: {}   // v11: no files (District Day script v7 saves nothing to Drive)
      });
    }).then(function () { toast('Finalized day saved to the District Day sheet.'); },
      function (err) { toast('Finalized here, but Google publish failed (' + ((err && err.code) || 'error') + '). Check the Web App URL in Settings.'); });
  }
  /* ---------- v8 NotesPhotos: staff notes and photos under each meeting (read-only; added in the Office Hub phone app) ---------- */
  var STAFF = {}, STAFF_TTL = 60000;
  function npNorm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function npWhen(iso) { var t = Date.parse(iso || ''); return isFinite(t) ? new Date(t).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT' : ''; }
  function fillStaff(d, force) {
    var backend = Store.backend && Store.backend();
    if (!backend || typeof backend.staff !== 'function') { renderStaff(d, null); return; }
    var c = STAFF[d.id];
    if (c && c.data) renderStaff(d, c.data);
    if (c && !force && (c.busy || Date.now() - c.at < STAFF_TTL)) return;
    STAFF[d.id] = { at: Date.now(), data: c && c.data, busy: true };
    backend.staff(d.id).then(function (j) {
      STAFF[d.id] = { at: Date.now(), data: j };
      if (itinId === d.id && !npBusy()) renderStaff(d, j);   // v12: not while a note is being edited
    }, function () { STAFF[d.id] = { at: Date.now(), data: c && c.data }; });
  }
  function renderStaff11(d, j) {   // v11 read-only panel, kept for reference (v12 renderStaff is in the v12 block)
    var st = $('#itin-status');
    if (st) {
      var cp = j && j.completed;
      st.innerHTML = cp ? '<div class="np-status"><span class="badge ok">Completed</span> <span class="signed-note" style="margin:0">Completed by ' + h(cp.by || 'staff') + (cp.at ? ' \u00b7 ' + h(npWhen(cp.at)) : '') + '. Notes and photos are locked.</span> <button class="ghost" id="btn-reopen">Reopen day</button></div>' : '';
    }
    var mids = {}; $$('.np-panel[data-np-mid]').forEach(function (el) { var x = el.getAttribute('data-np-mid'); if (x) mids[x] = 1; });
    $$('.np-panel[data-np-mid]').forEach(function (el) {
      if (!j) { el.hidden = true; return; }
      var mid = el.getAttribute('data-np-mid'), title = npNorm(el.getAttribute('data-np-title'));
      var hit = function (x) { return (!!mid && x.meetingId === mid) || (!mids[x.meetingId] && !!title && npNorm(x.meetingTitle) === title); };   // by id; older notes by title
      var notes = (j.notes || []).filter(hit).sort(function (a, b) { return String(a.savedAt) < String(b.savedAt) ? -1 : 1; });
      var photos = (j.photos || []).filter(hit).sort(function (a, b) { return String(a.addedAt) < String(b.addedAt) ? -1 : 1; });
      var head = '<div class="np-panel-head"><span class="np-h">Staff notes &amp; photos</span><span class="np-meta">' + (notes.length + photos.length ? notes.length + ' note' + (notes.length === 1 ? '' : 's') + ' \u00b7 ' + photos.length + ' photo' + (photos.length === 1 ? '' : 's') : '') + (j.completed ? ' <span class="badge off">Locked</span>' : '') + '</span></div>';
      var body = notes.map(function (n) { return '<div class="np-other-note"><div class="np-other-head"><b>' + h(n.staffName || n.name || 'Staff') + '</b><span>' + h(npWhen(n.savedAt)) + '</span></div><div class="np-other-text">' + h(n.text) + '</div></div>'; }).join('');
      if (photos.length) body += '<div class="np-thumbs">' + photos.map(function (p) {
        var cap = (p.staffName || p.name || 'Staff') + ' \u00b7 ' + npWhen(p.addedAt);
        return '<button type="button" class="np-thumb" data-np-photo="' + h(p.photoId) + '" data-np-cap="' + h(cap) + '" title="' + h(cap) + '">' + (p.thumb ? '<img src="data:image/jpeg;base64,' + h(p.thumb) + '" alt="Staff photo">' : '<span class="np-none">Photo</span>') + '<span class="np-by">' + h(cap) + '</span></button>';
      }).join('') + '</div>';
      if (!notes.length && !photos.length) body = '<div class="np-none">No staff notes or photos yet. Staff add them in the Office Hub phone app.</div>';
      el.innerHTML = head + body; el.hidden = false;
    });
  }
  function viewStaffPhoto(id, cap) {
    var backend = Store.backend && Store.backend(); if (!backend || !backend.photo) return;
    var v = document.createElement('div'); v.className = 'np-viewer';
    v.innerHTML = '<button type="button" class="np-vclose" aria-label="Close">\u2715</button><div class="np-vcap">Loading photo\u2026</div>';
    v.addEventListener('click', function () { v.remove(); }); document.body.appendChild(v);
    backend.photo(id).then(function (j) { v.innerHTML = '<button type="button" class="np-vclose" aria-label="Close">\u2715</button><img src="data:' + h(j.mime || 'image/jpeg') + ';base64,' + h(j.data) + '" alt="Staff photo"><div class="np-vcap">' + h(cap) + '</div>'; },
      function () { v.innerHTML = '<div class="np-vcap">Couldn\u2019t load this photo. Try again.</div>'; });
  }
  function plannerUserName() {
    var t = trelloCtx();
    var fallback = settings().preparedBy || 'District Day planner';
    if (!t || typeof t.member !== 'function') return Promise.resolve(fallback);
    return Promise.resolve().then(function () { return t.member('fullName'); }).then(function (m) { return (m && m.fullName) || fallback; }, function () { return fallback; });
  }
  function reopenDay() {
    var d = S.days[itinId], backend = Store.backend && Store.backend(); if (!d || !backend || !backend.reopen) return;
    confirmDlg('Reopen this District Day? Staff can add and change notes and photos again, and the day returns to the phone list. The reopen is logged.', function () {
      plannerUserName().then(function (who) { return backend.reopen({ dayId: d.id, staffName: who }); }).then(function () {
        toast('Day reopened. It is back on staff phones.'); fillStaff(d, true);
      }, function (e) { toast('Couldn\u2019t reopen (' + ((e && e.code) || 'error') + ').'); });
    }, 'Reopen day');
  }
  document.addEventListener('click', function (e) {   // v8: click an "Approximate" badge to look the address up again
    var r = e.target && e.target.closest && e.target.closest('[data-relocate]'); if (!r) return;
    e.preventDefault(); e.stopPropagation(); relocateItem(r.getAttribute('data-relocate'));
  }, true);
  function relocateItem(id) {
    var d = cur(); if (!d) return;
    var m = (d.meetings || []).concat(d.breaks || [], d.charges || []).filter(function (x) { return x && x.id === id; })[0];
    if (m) { m.geoAddr = ''; locate(m, true); }
  }
  /* ===================== v12 StaffAlerts (adds only; nothing stored is changed, moved or deleted) =====================
     - Who's coming (Plan day): optional day.staff = [{id, name}] from the office staff list (District Day script v8 'staff.list',
       sent there by the Office Hub phone add-on v23), with a red warning when a checked person has approved time off that day.
     - Settings: Time to leave alert (settings.leaveAlertMin = 5/10/15, default 10). The phone add-on sends the alert.
     - Itinerary: live progress for a finalized day (read-only 'progress', every 60 s while the page is open and visible),
       staff notes/photos editable from the computer (anyone adds; own items only, admins any; every change is a new row + a log row
       in the District Day script), and Complete day (same 'day.complete' as the phone, source planner). */
  var ROSTER = { at: 0, data: null, busy: false, err: false }, ROSTER_TTL = 5 * 60000;
  var ME = null, MEP = null;
  function plannerMe() {   // the Trello member (id = the office staff id used by the Office Hub)
    if (ME) return Promise.resolve(ME);
    if (MEP) return MEP;
    var t = trelloCtx();
    if (!t || typeof t.member !== 'function') return Promise.resolve(null);
    MEP = Promise.resolve().then(function () { return t.member('id', 'fullName'); }).then(function (m) {
      ME = m && m.id ? { id: String(m.id), name: String(m.fullName || '') } : null; MEP = null; return ME;
    }, function () { MEP = null; return null; });
    return MEP;
  }
  function backendHas(fn) { var b = Store.backend && Store.backend(); return !!(b && typeof b[fn] === 'function'); }
  function loadRoster(force) {
    var b = Store.backend && Store.backend();
    if (!b || typeof b.staffList !== 'function') return;
    if (ROSTER.busy || (!force && ROSTER.data && Date.now() - ROSTER.at < ROSTER_TTL)) return;
    ROSTER.busy = true;
    b.staffList().then(function (j) { ROSTER = { at: Date.now(), data: j, busy: false, err: false }; rosterChanged(); },
      function () { ROSTER = { at: Date.now(), data: ROSTER.data, busy: false, err: true }; rosterChanged(); });
  }
  function rosterChanged() {
    var d = cur(); if (d && $('#whos-list')) renderWhos(d);
    var v = S.days[itinId]; if (v && v.finalized && isItinOpen()) { var c = STAFF[v.id]; if (c && c.data && !npBusy()) renderStaff(v, c.data); }
  }
  function rosterAdmin(id) { var r = ROSTER.data; return !!(id && r && r.has && (r.staff || []).some(function (p) { return p && p.id === id && p.admin; })); }
  function dayStaff(d) { return (d && Array.isArray(d.staff)) ? d.staff.filter(function (p) { return p && p.id; }) : []; }
  function staffAlongText(d) { return dayStaff(d).map(function (p) { return p.name; }).filter(Boolean).join(', '); }
  var DW3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MO3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dayShort3(ds) { var p = ds.split('-').map(Number), x = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)); return DW3[x.getUTCDay()] + ' ' + MO3[x.getUTCMonth()] + ' ' + x.getUTCDate(); }
  function hm12(t) { var m = /^(\d\d):(\d\d)$/.exec(t || ''); if (!m) return ''; var hh = +m[1]; return (hh % 12 || 12) + ':' + m[2] + ' ' + (hh < 12 ? 'AM' : 'PM'); }
  function timeOffOn(id, date) {   // approved time off covering that date (from the staff list), or null
    var r = ROSTER.data; if (!r || !r.has) return null;
    return (r.off || []).filter(function (o) { return o && o.id === id && o.s <= date && o.e >= date; })[0] || null;
  }
  function renderWhos(d) {
    var box = $('#whos-list'), warn = $('#whos-warn'); if (!box || !d) return;
    var R = ROSTER.data, picked = dayStaff(d), ids = {};
    var list = (R && R.has ? (R.staff || []) : []).filter(function (p) { return p && p.id && !p.owner; }).map(function (p) { return { id: p.id, name: p.name }; });
    list.forEach(function (p) { ids[p.id] = 1; });
    picked.forEach(function (p) { if (!ids[p.id]) list.push({ id: p.id, name: p.name }); });   // someone checked earlier who left the list: still shown
    var on = {}; picked.forEach(function (p) { on[p.id] = 1; });
    var msg = '';
    if (!list.length) {
      if (!backendHas('staffList')) msg = 'Connect Google storage in Settings to load the office staff list.';
      else if (!R && (ROSTER.busy || !ROSTER.at)) msg = 'Loading the office staff list\u2026';
      else if (ROSTER.err && !R) msg = 'Couldn\u2019t load the office staff list. It will try again in a few minutes.';
      else msg = 'The office staff list isn\u2019t here yet. The Office Hub sends it within a few minutes.';
    }
    box.innerHTML = msg ? '<p class="muted small-note" style="margin:0">' + h(msg) + '</p>' : list.map(function (p) {
      return '<label class="check"><input type="checkbox" data-whos="' + h(p.id) + '" data-whos-name="' + h(p.name || '') + '"' + (on[p.id] ? ' checked' : '') + '> <span>' + h(p.name || 'Staff member') + '</span></label>';
    }).join('');
    if (warn) warn.innerHTML = picked.map(function (p) {
      var o = timeOffOn(p.id, d.date); if (!o) return '';
      var hrs = o.m === 'custom' && o.f && o.t ? ' (' + hm12(o.f) + ' \u2013 ' + hm12(o.t) + ')' : (o.et && o.e === d.date ? ' (until ' + hm12(o.et) + ')' : '');
      return '<p class="red-note">' + h((p.name || 'This person') + ' has time off on ' + dayShort3(d.date) + hrs + '.') + '</p>';
    }).join('');
    loadRoster(false);
  }
  function saveWhos() {
    var d = cur(); if (!d) return;
    d.staff = $$('#whos-list input[data-whos]').filter(function (x) { return x.checked; }).map(function (x) { return { id: x.getAttribute('data-whos'), name: x.getAttribute('data-whos-name') || '' }; });
    touch(d); renderWhos(d);
  }
  /* ---------- Settings: Time to leave alert ---------- */
  function leaveAlertMin() { var v = Number(((S && S.settings) || {}).leaveAlertMin); return v === 5 || v === 10 || v === 15 ? v : 10; }
  function renderLeaveAlert() {
    var box = $('#leave-opts'); if (!box) return;
    var cur10 = leaveAlertMin();
    box.innerHTML = [5, 10, 15].map(function (n) {
      return '<label' + (n === cur10 ? ' class="is-on"' : '') + '><input type="radio" name="leave-alert" value="' + n + '"' + (n === cur10 ? ' checked' : '') + '> <span>' + n + ' minutes before</span>' + (n === 10 ? ' <span class="sa-def">Default</span>' : '') + '</label>';
    }).join('');
  }
  document.addEventListener('change', function (e) {
    var t = e.target; if (!t) return;
    if (t.getAttribute && t.getAttribute('data-whos') != null) saveWhos();
    else if (t.name === 'leave-alert') { S.settings.leaveAlertMin = Number(t.value) || 10; slSaveOnly(); renderLeaveAlert(); toast('Time to leave alert: ' + leaveAlertMin() + ' minutes before.'); }
  });
  /* ---------- Itinerary: live progress (read-only) ---------- */
  var LIVE = {}, LIVE_MS = 60000, liveTimer = null;
  function liveWhen(iso) { var t = Date.parse(iso || ''); return isFinite(t) ? new Date(t).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' }) : ''; }
  function liveMeetings(d) {   // planner order; key m<n> = the n-th meeting of the FINALIZED day (same numbering as the phone check-in)
    var p = viewPlan(), tl = ((p && p.timeline) || []).filter(function (t) { return t.type === 'meeting'; });
    var fin = ((d.finalized && d.finalized.summary && d.finalized.summary.items) || []).filter(function (x) { return x && x.k === 'meeting'; }), byId = {};
    fin.forEach(function (x, i) { if (x.id) byId[x.id] = 'm' + (i + 1); });
    return tl.map(function (t, i) { var id = t.meeting && t.meeting.id; return { key: (id && byId[id]) || 'm' + (i + 1), id: id, title: (t.meeting && t.meeting.title) || 'Meeting', by: t.arriveBy }; });
  }
  function renderLive(d) {
    var box = $('#itin-live'); if (!box) return;
    if (!d || !d.finalized || !backendHas('progress')) { box.innerHTML = ''; return; }
    var c = LIVE[d.id];
    drawLive(d, c);
    if (!c || (!c.busy && Date.now() - c.at >= LIVE_MS - 2000)) loadLive(d);
    scheduleLive();
  }
  function loadLive(d) {
    var b = Store.backend(), c = LIVE[d.id] || {};
    LIVE[d.id] = { at: Date.now(), data: c.data, got: c.got, busy: true };
    b.progress(d.id).then(function (j) {
      LIVE[d.id] = { at: Date.now(), data: j, got: Date.now() };
      if (itinId === d.id && isItinOpen()) drawLive(d, LIVE[d.id]);
    }, function () { LIVE[d.id] = { at: Date.now(), data: c.data, got: c.got, err: true }; if (itinId === d.id && isItinOpen()) drawLive(d, LIVE[d.id]); });
  }
  function scheduleLive() { clearTimeout(liveTimer); liveTimer = setTimeout(liveTick, LIVE_MS); }
  function liveTick() {
    var d = S.days[itinId];
    if (!document.hidden && isItinOpen() && d && d.finalized && d.date === ctToday() && backendHas('progress')) { loadLive(d); if (!npBusy()) fillStaff(d); }   // only today's day changes; others load when opened. Staff notes/photos refresh too (not while editing)
    scheduleLive();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { var d = S.days[itinId]; if (d && d.finalized && isItinOpen() && d.date === ctToday() && backendHas('progress')) { var c = LIVE[d.id]; if (!c || Date.now() - c.at > 20000) loadLive(d); } } });
  function drawLive(d, c) {
    var box = $('#itin-live'); if (!box) return;
    var j = c && c.data, arr = {};
    ((j && j.arrivals) || []).forEach(function (a) { if (a && a.key && !arr[a.key]) arr[a.key] = a; });
    var ms = liveMeetings(d), rows = $$('#itin-rest .tl-row.k-meet, #itin-rest .tl-row.k-late'), done = 0, next = null;
    rows.forEach(function (r) { $$('.lp-arr, .lp-next', r).forEach(function (x) { x.remove(); }); });
    ms.forEach(function (m, i) {
      var a = arr[m.key], r = rows[i];
      if (a) {
        done++;
        if (r) { var main = $('.tl-main', r), el = document.createElement('span'); el.className = 'lp-arr'; el.innerHTML = '<span class="lp-check">&#10003;</span>Arrived ' + h(liveWhen(a.at)) + (a.by ? ' &middot; ' + h(a.by) : ''); var np = $('.np-panel', main); if (np && np.parentNode) np.parentNode.insertBefore(el, np); else main.appendChild(el); }
      } else if (!next) {
        next = m;
        if (r) { var tt = $('.tl-title', r); if (tt) { var b = document.createElement('span'); b.className = 'lp-next'; b.textContent = 'Next stop'; tt.appendChild(b); } }
      }
    });
    var total = ms.length, comp = j && j.completed;
    var line = '<b>' + done + ' of ' + total + ' stop' + (total === 1 ? '' : 's') + '</b>' + (comp ? ' &nbsp;&middot;&nbsp; Day completed' : next ? ' &nbsp;&middot;&nbsp; Next: <b>' + h(next.title) + '</b> (arrive by ' + h(E.fmtT(next.by)) + ')' : ' &nbsp;&middot;&nbsp; All stops checked in');
    var upd = c && c.got ? 'Last updated ' + liveWhen(new Date(c.got).toISOString()) + ' CT' : (c && c.err ? 'Couldn\u2019t check yet' : 'Checking\u2026');
    if (c && c.err && c.got) upd += ' \u00b7 couldn\u2019t refresh';
    box.innerHTML = '<div class="card lp-card" id="lp-card"><div class="lp-main"><div class="lp-title">Live progress</div><div class="lp-line">' + line + '</div></div>' +
      '<div class="lp-side"><span class="lp-ro">Read-only</span><br>' + h(upd) + '<br>' + (d.date === ctToday() ? 'Refreshes every minute' : 'Check-ins from the Office Hub phone app') + '</div></div>';
    var pk = $('#itin-picker'), note = pk && $('.lp-chipnote', pk);
    if (pk) { if (!note) { note = document.createElement('div'); note.className = 'lp-chipnote'; pk.appendChild(note); } note.innerHTML = 'Live: <b style="color:var(--navy)">' + done + ' of ' + total + ' stops</b> checked in for the selected day.'; }
  }
  /* ---------- Itinerary: staff notes & photos from the computer + Complete day ---------- */
  var NPE = null, NPR = null, NPA = null, NPB = 0;   // editing note, photo being removed, meeting getting a photo, busy count
  function npBusy() { return !!NPE || !!NPR || NPB > 0; }
  function npCanWrite() { return backendHas('note') && backendHas('photoAdd') && backendHas('photoRemove'); }
  function npErrText(e, what) {
    var c = (e && e.code) || 'error';
    if (c === 'NOT_YOURS') return 'Only the person who added it, or an admin, can change ' + what + '.';
    if (c === 'DAY_COMPLETED') return 'This day is completed. Reopen it first.';
    if (c === 'NO_PERSON') return 'Open the planner in Trello to add or change notes and photos.';
    if (c === 'TOO_BIG') return 'That photo is too large.';
    return 'Couldn\u2019t save ' + what + ' (' + c + ').';
  }
  function renderStaff(d, j) {   // v12: v11's read-only panel plus editing from the computer (same look)
    var st = $('#itin-status'), me = ME, lock = !!(j && j.completed), edit = !!(j && !lock && me && me.id && npCanWrite()), admin = !!(me && rosterAdmin(me.id));
    if (st) {
      var cp = j && j.completed;
      st.innerHTML = cp ? '<div class="np-status"><span class="badge ok">Completed</span> <span class="signed-note" style="margin:0">Completed by ' + h(cp.by || 'staff') + (cp.at ? ' \u00b7 ' + h(npWhen(cp.at)) : '') + '. Notes and photos are locked.</span> <button class="ghost" id="btn-reopen">Reopen day</button></div>'
        : (j && backendHas('complete') ? '<div class="np-status"><button type="button" class="primary" id="btn-complete">Complete day</button><span class="signed-note" style="margin:0;background:none;color:var(--muted);padding:0">Marks the day completed, locks notes and photos, and hides the day on staff phones. An admin can reopen it.</span></div>' : '');
    }
    var mids = {}; $$('.np-panel[data-np-mid]').forEach(function (el) { var x = el.getAttribute('data-np-mid'); if (x) mids[x] = 1; });
    $$('.np-panel[data-np-mid]').forEach(function (el) {
      if (!j) { el.hidden = true; return; }
      var mid = el.getAttribute('data-np-mid'), rawTitle = el.getAttribute('data-np-title') || '', title = npNorm(rawTitle);
      var hit = function (x) { return (!!mid && x.meetingId === mid) || (!mids[x.meetingId] && !!title && npNorm(x.meetingTitle) === title); };   // by id; older notes by title
      var notes = (j.notes || []).filter(hit).sort(function (a, b) { return String(a.savedAt) < String(b.savedAt) ? -1 : 1; });
      var photos = (j.photos || []).filter(hit).sort(function (a, b) { return String(a.addedAt) < String(b.addedAt) ? -1 : 1; });
      var head = '<div class="np-panel-head"><span class="np-h">Staff notes &amp; photos</span><span class="np-meta">' + (notes.length + photos.length ? notes.length + ' note' + (notes.length === 1 ? '' : 's') + ' \u00b7 ' + photos.length + ' photo' + (photos.length === 1 ? '' : 's') : '') + (j.completed ? ' <span class="badge ok">Locked</span>' : '') + '</span></div>';
      var body = '';
      var rm = NPR && NPR.dayId === d.id && photos.filter(function (p) { return p.photoId === NPR.photoId; })[0];
      if (rm && edit) body += '<div class="np-confirm" role="alertdialog" aria-label="Remove photo"><div class="np-confirm-row">' + (rm.thumb ? '<img src="data:image/jpeg;base64,' + h(rm.thumb) + '" alt="">' : '') + '<div><b>Remove this photo?</b><span>It will be removed from this meeting for everyone. The photo is kept in Drive (Staff photos \u203a Removed), and the removal is logged.</span></div></div>' +
        '<div class="np-confirm-acts"><button type="button" class="ghost sm-btn" data-np12="rm-no">Cancel</button><button type="button" class="ghost sm-btn sa-warn-btn" data-np12="rm-yes"' + (NPB ? ' disabled' : '') + '>Remove photo</button></div></div>';
      body += notes.map(function (n) {
        var canEdit = edit && (n.staffId === me.id || admin), editing = edit && NPE && NPE.dayId === d.id && NPE.mid === n.meetingId && NPE.owner === n.staffId && !NPE.isNew;
        var edited = n.editedBy && n.editedById && n.editedById !== n.staffId ? '<div class="sa-edited">Edited from the computer by ' + h(n.editedBy) + ' \u00b7 ' + h(npWhen(n.savedAt)) + '</div>' : '';
        return '<div class="np-other-note"><div class="np-other-head"><b>' + h(n.staffName || n.name || 'Staff') + '</b><span>' + h(npWhen(n.savedAt)) + (canEdit && !editing ? '<button type="button" class="sa-edit" data-np12="edit" data-mid="' + h(n.meetingId) + '" data-owner="' + h(n.staffId) + '">Edit</button>' : '') + '</span></div>' +
          (editing ? npEditorHtml() : '<div class="np-other-text">' + h(n.text) + '</div>') + edited + '</div>';
      }).join('');
      if (edit && NPE && NPE.isNew && NPE.dayId === d.id && NPE.mid === mid) body += '<div class="np-other-note"><div class="np-other-head"><b>' + h(me.name || 'You') + '</b><span>New note</span></div>' + npEditorHtml() + '</div>';
      if (photos.length) body += '<div class="np-thumbs">' + photos.map(function (p) {
        var cap = (p.staffName || p.name || 'Staff') + ' \u00b7 ' + npWhen(p.addedAt), canRm = edit && (p.staffId === me.id || admin);
        return '<div class="sa-thumbwrap"><button type="button" class="np-thumb" data-np-photo="' + h(p.photoId) + '" data-np-cap="' + h(cap) + '" title="' + h(cap) + '">' + (p.thumb ? '<img src="data:image/jpeg;base64,' + h(p.thumb) + '" alt="Staff photo">' : '<span class="np-none">Photo</span>') + '<span class="np-by">' + h(cap) + '</span></button>' +
          (canRm ? '<button type="button" class="sa-remove" data-np12="rm" data-photo="' + h(p.photoId) + '">Remove</button>' : '') + '</div>';
      }).join('') + '</div>';
      if (!notes.length && !photos.length && !(NPE && NPE.isNew && NPE.mid === mid)) body += '<div class="np-none">No staff notes or photos yet.' + (edit ? '' : ' Staff add them in the Office Hub phone app.') + '</div>';
      if (edit) body += '<div class="sa-note-acts"><button type="button" class="ghost sm-btn" data-np12="add-note" data-mid="' + h(mid) + '" data-title="' + h(rawTitle) + '"' + (NPE ? ' disabled' : '') + '>+ Add note</button><button type="button" class="ghost sm-btn" data-np12="add-photo" data-mid="' + h(mid) + '" data-title="' + h(rawTitle) + '"' + (NPB ? ' disabled' : '') + '>' + (NPB && NPA && NPA.mid === mid ? 'Adding photo\u2026' : 'Add photo') + '</button></div>';
      else if (!lock && npCanWrite() && !me) body += '<p class="sa-own">Open the planner in Trello to add or change notes and photos.</p>';
      el.innerHTML = head + body; el.hidden = false;
    });
    var ta = $('.np-panel .sa-ta'); if (ta && NPE && NPE.focus) { NPE.focus = false; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }
  function npEditorHtml() {
    return '<textarea class="sa-ta" data-np12-text maxlength="20000" aria-label="Note">' + h(NPE.text || '') + '</textarea><div class="sa-edit-acts"><button type="button" class="ghost sm-btn" data-np12="cancel">Cancel</button><button type="button" class="primary sm-btn" data-np12="save"' + (NPB ? ' disabled' : '') + '>Save note</button></div>';
  }
  function npData(d) { var c = STAFF[d.id]; return c && c.data; }
  function npRerender(d) { var j = npData(d); if (j) renderStaff(d, j); }
  document.addEventListener('input', function (e) { if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-np12-text') && NPE) NPE.text = e.target.value; });
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest && e.target.closest('[data-np12], #btn-complete'); if (!t) return;
    var d = S.days[itinId]; if (!d) return;
    if (t.id === 'btn-complete') { completeDay(); return; }
    var act = t.getAttribute('data-np12'), j = npData(d), me = ME, b = Store.backend();
    if (act === 'edit') {
      var n = ((j && j.notes) || []).filter(function (x) { return x.meetingId === t.getAttribute('data-mid') && x.staffId === t.getAttribute('data-owner'); })[0];
      if (n) { NPE = { dayId: d.id, mid: n.meetingId, title: n.meetingTitle || '', owner: n.staffId, ownerName: n.staffName || '', text: n.text || '', focus: true }; npRerender(d); }
    } else if (act === 'add-note') {
      if (!me) return;
      var mid = t.getAttribute('data-mid'), mine = ((j && j.notes) || []).filter(function (x) { return x.meetingId === mid && x.staffId === me.id; })[0];
      NPE = mine ? { dayId: d.id, mid: mid, title: t.getAttribute('data-title') || '', owner: me.id, ownerName: me.name, text: mine.text || '', focus: true }
        : { dayId: d.id, mid: mid, title: t.getAttribute('data-title') || '', owner: me.id, ownerName: me.name, text: '', isNew: true, focus: true };
      npRerender(d);
    } else if (act === 'cancel') { NPE = null; npRerender(d); }
    else if (act === 'save') {
      if (!NPE || !me || NPB) return;
      var ta = $('.np-panel .sa-ta'), x = NPE; if (ta) x.text = ta.value;
      NPB++; npRerender(d);
      b.note({ dayId: d.id, meetingId: x.mid, meetingTitle: x.title, text: x.text, staffId: x.owner, staffName: x.ownerName, byId: me.id, byName: me.name }).then(function () {
        NPB--; NPE = null; toast('Note saved.'); fillStaff(d, true);
      }, function (er) { NPB--; npRerender(d); toast(npErrText(er, 'this note')); });
    } else if (act === 'add-photo') {
      if (!me || NPB) return;
      NPA = { dayId: d.id, mid: t.getAttribute('data-mid'), title: t.getAttribute('data-title') || '' };
      var inp = $('#np12-file'); if (!inp) { inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.id = 'np12-file'; inp.hidden = true; document.body.appendChild(inp); inp.addEventListener('change', function () { var f = inp.files; if (f && f.length) npAddPhotos(f); inp.value = ''; }); }
      inp.click();
    } else if (act === 'rm') { NPR = { dayId: d.id, photoId: t.getAttribute('data-photo') }; npRerender(d); var cf = $('.np-confirm'); if (cf && cf.scrollIntoView) cf.scrollIntoView({ block: 'nearest' }); }
    else if (act === 'rm-no') { NPR = null; npRerender(d); }
    else if (act === 'rm-yes') {
      if (!NPR || !me || NPB) return;
      var pid = NPR.photoId; NPB++; npRerender(d);
      b.photoRemove({ photoId: pid, byId: me.id, byName: me.name }).then(function () { NPB--; NPR = null; toast('Photo removed. It is kept in Drive (Staff photos \u203a Removed).'); fillStaff(d, true); },
        function (er) { NPB--; NPR = null; npRerender(d); toast(npErrText(er, 'this photo')); });
    }
  });
  function npResize(file, max, q) {   // same as the phone app: JPEG, longest side max px
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        var du = c.toDataURL('image/jpeg', q); res({ data: du.slice(du.indexOf(',') + 1), w: c.width, h: c.height });
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('img')); };
      img.src = url;
    });
  }
  function npAddPhotos(files) {
    var a = NPA, d = a && S.days[a.dayId], me = ME, b = Store.backend(); if (!a || !d || !me) return;
    Array.prototype.slice.call(files || [], 0, 6).reduce(function (p, f) {
      return p.then(function () {
        NPB++; npRerender(d);
        return Promise.all([npResize(f, 1600, 0.82), npResize(f, 360, 0.7)]).then(function (r) {
          return b.photoAdd({ dayId: d.id, meetingId: a.mid, meetingTitle: a.title, data: r[0].data, thumb: r[1].data, w: r[0].w, h: r[0].h, byId: me.id, byName: me.name });
        }).then(function () { NPB--; toast('Photo added.'); fillStaff(d, true); }, function (er) { NPB--; npRerender(d); toast(npErrText(er, 'the photo')); });
      });
    }, Promise.resolve());
  }
  function confirmBox(title, msg, yesLabel, yes, yesClass) {   // v12: like confirmDlg, with its own title and button style
    var o = document.createElement('div'); o.className = 'overlay'; o.innerHTML = '<div class="dialog small" role="dialog"><h2>' + h(title) + '</h2><p class="muted">' + h(msg) + '</p><div class="dialog-actions"><button class="ghost" data-x="no">Cancel</button><button class="' + (yesClass || 'primary') + '" data-x="yes">' + h(yesLabel) + '</button></div></div>';
    o.addEventListener('click', function (e) { var x = e.target.getAttribute && e.target.getAttribute('data-x'); if (x === 'yes') yes(); if (x || e.target === o) o.remove(); }); document.body.appendChild(o);
  }
  function completeDay() {
    var d = S.days[itinId], b = Store.backend && Store.backend(); if (!d || !b || !b.complete) return;
    confirmBox('Complete this day?', 'Notes and photos will be locked for everyone, and the day leaves the phone list. Nothing is deleted. An admin can reopen it.', 'Complete day', function () {
      Promise.all([plannerMe(), plannerUserName()]).then(function (w) {
        return b.complete({ dayId: d.id, staffId: (w[0] && w[0].id) || '', staffName: (w[0] && w[0].name) || w[1] });
      }).then(function () { NPE = null; NPR = null; toast('Day completed. Notes and photos are locked, and the day is off staff phones.'); fillStaff(d, true); delete LIVE[d.id]; renderLive(d); },
        function (e) { toast('Couldn\u2019t complete the day (' + ((e && e.code) || 'error') + ').'); });
    });
  }
  function exposeApi() {
    window.DDP = {
      state: function () { return S; }, plan: function () { return plan; }, sampleDay: sampleDay, show: show, recalc: recalc,
      ready: function () { return !!plan && !plan.pending; }, makeIcs: makeIcs, clerkPdf: clerkPdf, staffPdf: staffPdf,
      clerkRows: clerkRows, filePack: filePack, finalize: finalize, cur: cur, LOCS: LOCS, vehLabel: vehLabel,
      staffOpts: function () { return staffOpts(viewDay(), viewPlan()); }, icsEvents: function () { return icsEvents(viewDay(), viewPlan()); }, summaryOut: function () { return summaryOut(viewDay(), viewPlan()); },
      locOf: locOf, dayItems: dayItems, moveItem: moveItem, addItem: addItem, collapsed: function () { return collapsed; }, version: 'v12-StaffAlerts', staffAlong: function () { return staffAlongText(viewDay()); }, roster: function () { return ROSTER; }, loadRoster: loadRoster, live: function () { return LIVE; }, liveTick: liveTick, me: function () { return ME; }, leaveAlertMin: leaveAlertMin, savedList: function (kind) { return slList(kind); }, staffCache: function () { return STAFF; }, fillStaff: function () { var d = S.days[itinId]; if (d) fillStaff(d, true); }, geocode: geocode, isApprox: isApprox,
      connectScript: connectScript, refreshFromGoogle: refreshFromGoogle, isMidEdit: isMidEdit,
      setRefreshMs: function (ms) { REFRESH_MS = ms; startAutoRefresh(); },
      itinId: function () { return itinId; }, selectItinDay: selectItinDay,
      showPastItin: function (on) { if (arguments.length) showPastItin = !!on; return showPastItin; },
      upcomingDayIds: upcomingDayIds, pastDayIds: pastDayIds, ctToday: ctToday, shortDate: shortDate
    };
  }
  var firstLoadStarted = false;
  function firstLoad() {
    firstLoadStarted = true;
    var timedOut = false;
    var timer = setTimeout(function () {
      timedOut = true;
      showLoaderError('Could not load District Day. Close and reopen this window.');
    }, LOAD_TIMEOUT_MS);
    var t = trelloCtx();
    var ready = (window.DDPGoogle ? DDPGoogle.attach(t) : Promise.resolve(null)).then(function () { return Store.load(); }, function () { return Store.load(); });
    ready.then(function (st) {
      clearTimeout(timer);
      S = st; if (!S.settings) S.settings = {};
      if (!S.days) S.days = {};
      Object.keys(S.days).forEach(function (id) { if (!S.days[id].breaks) S.days[id].breaks = []; });
      if (!S.current || !S.days[S.current]) S.current = Object.keys(S.days).sort()[0] || null;
      wire(); renderAll(); showPlanList(); setSync('saved');
      if (S.current) recalc(true);
      exposeApi();
      startAutoRefresh();
      document.documentElement.setAttribute('data-ddp-ready', '1');
      hideLoader();
    }, function () {
      if (timedOut) return;
      clearTimeout(timer);
      exposeApi();
      showLoaderError('Could not load District Day. Close and reopen this window.');
    });
  }
  function boot() { firstLoad(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
