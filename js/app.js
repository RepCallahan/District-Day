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
  var ICON = {
    up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
    down: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    del: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>'
  };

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
    var d = { id: id, date: id, title: '', start: 'home', end: 'home', vehicle: 'gas', startPct: null, meetings: [], breaks: [], finalized: null, updatedAt: Date.now() };
    S.days[id] = d; S.current = id; return d;
  }
  function sampleDay(kind) {
    var date = addDays(ctToday(), 7), d = S.days[date];
    if (d && d.meetings.length && !confirm('Replace the day planned for ' + shortDate(date) + ' with the sample?')) return;
    var M = function (title, desc, wear, addr, lat, lon, time, dur, notes) { return { id: uid(), title: title, desc: desc, wear: wear, addr: addr, lat: lat, lon: lon, geoAddr: addr, geoNote: 'Sample coordinates (town center)', time: time, dur: dur, notes: notes || '' }; };
    d = { id: date, date: date, title: kind === 'madison' ? 'SAMPLE: Madison session day' : 'SAMPLE: AD35 district day', start: 'home', end: 'home', vehicle: 'tesla', startPct: null, finalized: null, updatedAt: Date.now(), sample: true, meetings: kind === 'madison' ? [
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
    var list = $('#plan-list'), ed = $('#plan-editor');
    if (list) list.hidden = true; if (ed) ed.hidden = false;
    $$('[data-section-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-section-panel') !== 'plan'; });
    $$('.nav-btn[data-section]').forEach(function (b) { var on = b.getAttribute('data-section') === 'plan'; b.classList.toggle('is-active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    renderPlan(); renderEditorFinalize(); recalc(true);
    var m = $('#main'); if (m) m.scrollTop = 0;
  }
  function saveAndReturn() {
    flushMeetings(); flushBreaks();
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
  function parseNominatim(j) { return j && j[0] ? { lat: +j[0].lat, lon: +j[0].lon, name: j[0].display_name, country: j[0].display_name, src: 'Nominatim' } : null; }
  function parsePhoton(j) {
    var f = j && j.features && j.features[0]; if (!f || !f.geometry || !f.geometry.coordinates) return null;
    var c = f.geometry.coordinates, p = f.properties || {};
    var name = [p.name, [p.housenumber, p.street].filter(Boolean).join(' '), p.city, p.state, p.postcode].filter(Boolean).join(', ');
    return { lat: +c[1], lon: +c[0], name: name || 'Match', country: p.countrycode || p.country, src: 'Photon' };
  }
  function parseCensus(j) {
    var m = j && j.result && j.result.addressMatches && j.result.addressMatches[0];
    if (!m || !m.coordinates) return null;
    return { lat: +m.coordinates.y, lon: +m.coordinates.x, name: m.matchedAddress, src: 'US Census' };
  }
  function geocodeOne(q) {
    var nom = function () {
      var wait = Math.max(0, 1100 - (Date.now() - lastGeoAt)); lastGeoAt = Date.now() + wait;
      return new Promise(function (r) { setTimeout(r, wait); }).then(function () {
        return fetchJson('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=' + encodeURIComponent(q)).then(parseNominatim);
      }).catch(function () { return null; });
    };
    return nom().then(function (r) { return plausible(q, r); }).then(function (r) {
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
        chain = chain.then(function (res) { if (res) return res; return geocodeOne(t).then(function (r) { if (r && i > 0) r.partial = true; return r; }); });
      });
      return chain;
    };
    geoQueue = geoQueue.then(run, run); return geoQueue;
  }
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
    var st = LOCS[d.start], en = LOCS[d.end], nodes = [{ kind: 'start', label: st.label, addr: st.addr, lat: st.lat, lon: st.lon }], skipped = [];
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
    return { nodes: nodes, skipped: skipped };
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
      var p = E.buildPlan(nodes, legs, null, d.vehicle, CH, opts);
      p.skipped = nf.skipped; p.nodes = nodes;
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
    flushMeetings(); flushBreaks();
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
      renderSummary(); renderEditorFinalize();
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
    $('#start-pick').innerHTML = locChips('start', d.start); $('#end-pick').innerHTML = locChips('end', d.end);
    $$('[data-veh]').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-veh') === d.vehicle); });
    $('#tesla-opts').hidden = d.vehicle !== 'tesla'; $('#f-soc').value = d.startPct != null && d.startPct !== '' ? d.startPct : o.startPct;
    $('#veh-note').textContent = d.vehicle === 'tesla' ? '2026 Tesla Model Y Dual Motor (Juniper). DC fast charging stops are added when the battery needs them.' : 'Gas car: no charging time is added.';
    var sub = $('#edit-sub') || $('#plan-sub');
    if (sub) sub.textContent = longDate(d.date) + (d.title ? ' · ' + d.title : '') + (d.finalized ? ' · Finalized' : '');
    renderMeetings();
    renderBreaks();
    renderEditorFinalize();
  }
  function renderMeetings() {
    flushMeetings();
    var d = cur(), box = $('#meetings');
    if (!d.meetings.length) { box.innerHTML = '<div class="empty"><strong>No meetings yet</strong>Add the first meeting, or load a sample day.</div>'; return; }
    box.innerHTML = d.meetings.map(function (m, i) {
      var geo = !m.addr ? '' : (m.lat != null ? '<span class="badge ok geo-status" title="' + h(m.geoNote || '') + '">Located</span>' : (m.geoNote ? '<span class="badge bad geo-status" title="' + h(m.geoNote) + '">Couldn\u2019t find, check address</span>' : ''));
      return '<div class="entry meeting" data-mid="' + m.id + '">' +
        '<div class="entry-top"><div class="e-titlerow"><span class="badge">Meeting ' + (i + 1) + '</span>' + geo + '</div><div class="icon-row">' +
        '<button class="icon-btn" data-act="up" title="Move up" ' + (i ? '' : 'disabled') + '>' + ICON.up + '</button><button class="icon-btn" data-act="down" title="Move down" ' + (i < d.meetings.length - 1 ? '' : 'disabled') + '>' + ICON.down + '</button>' +
        '<button class="icon-btn del" data-act="del" title="Remove">' + ICON.del + '</button></div></div>' +
        '<div class="grid2"><div class="field"><label>Meeting title</label><input type="text" data-f="title" value="' + h(m.title) + '" placeholder="e.g. Chamber lunch"></div>' +
        '<div class="field"><label>Meeting address</label><input type="text" data-f="addr" value="' + h(m.addr) + '" placeholder="Street, city, WI"></div></div>' +
        '<div class="field"><label>Description</label><textarea class="sm" data-f="desc" placeholder="What is the meeting about?">' + h(m.desc) + '</textarea></div>' +
        '<div class="field"><label>Notes <span class="opt">staff only — on the staff sheet, not the clerk PDF</span></label><textarea class="sm" data-f="notes" placeholder="What staff should remember for this stop">' + h(m.notes) + '</textarea></div>' +
        '<div class="grid3"><div class="field"><label>What to wear</label><input type="text" data-f="wear" value="' + h(m.wear) + '" placeholder="e.g. Business casual"></div>' +
        '<div class="field"><label>Arrive by</label><input type="time" data-f="time" value="' + h(m.time) + '"></div>' +
        '<div class="field"><label>Length (min) <span class="opt">optional</span></label><input type="number" min="5" step="5" data-f="dur" value="' + h(m.dur) + '" placeholder="' + settings().defaultDur + ' assumed"></div></div></div>';
    }).join('');
  }
  function findM(el) { var e = el.closest('.meeting'); return e ? cur().meetings.find(function (m) { return m.id === e.getAttribute('data-mid'); }) : null; }
  function setGeoBadge(m, state, title) {
    var row = document.querySelector('.meeting[data-mid="' + m.id + '"] .e-titlerow') || document.querySelector('.brk[data-bid="' + m.id + '"] .e-titlerow'); if (!row) return;
    var badge = row.querySelector('.geo-status');
    if (state === 'empty') { if (badge) badge.remove(); return; }
    if (!badge) { badge = document.createElement('span'); badge.className = 'badge geo-status'; row.appendChild(badge); }
    badge.hidden = false;
    badge.className = 'badge geo-status ' + (state === 'ok' ? 'ok' : state === 'bad' ? 'bad' : 'off');
    badge.textContent = state === 'locating' ? 'Locating\u2026' : state === 'ok' ? 'Located' : 'Couldn\u2019t find, check address';
    badge.title = title || '';
  }
  function flushMeetings() {
    if (!cur()) return;
    $$('.meeting').forEach(function (el) {
      var m = cur().meetings.find(function (x) { return x.id === el.getAttribute('data-mid'); }); if (!m) return;
      $$('[data-f]', el).forEach(function (t) { writeField(m, t); });
    });
  }
  function flushBreaks() {
    if (!cur()) return;
    ensureBreaks(cur());
    $$('.brk').forEach(function (el) {
      var b = cur().breaks.find(function (x) { return x.id === el.getAttribute('data-bid'); }); if (!b) return;
      $$('[data-bf]', el).forEach(function (t) { writeBreakField(b, t); });
    });
  }
  function writeBreakField(b, t) {
    var f = t.getAttribute('data-bf'); if (!b || !f) return;
    var val = t.value;
    if (f === 'dur') val = val === '' ? '' : +val;
    if (f === 'time' && val) val = String(val).slice(0, 5);
    b[f] = val;
  }
  function renderBreaks() {
    flushBreaks();
    var d = cur(), box = $('#breaks'); if (!box || !d) return;
    ensureBreaks(d);
    if (!d.breaks.length) { box.innerHTML = '<div class="empty"><strong>No lunch or breaks</strong>Add a lunch or a short break between meetings.</div>'; return; }
    box.innerHTML = d.breaks.map(function (b, i) {
      var geo = !b.addr ? '' : (b.lat != null ? '<span class="badge ok geo-status" title="' + h(b.geoNote || '') + '">Located</span>' : (b.geoNote ? '<span class="badge bad geo-status" title="' + h(b.geoNote) + '">Couldn\u2019t find, check address</span>' : ''));
      var afterOpts = '<option value="">Select a meeting</option>' + d.meetings.map(function (m, mi) {
        return '<option value="' + h(m.id) + '"' + (b.afterId === m.id ? ' selected' : '') + '>After meeting ' + (mi + 1) + (m.title ? ' — ' + h(m.title) : '') + '</option>';
      }).join('');
      return '<div class="entry brk" data-bid="' + b.id + '">' +
        '<div class="entry-top"><div class="e-titlerow"><span class="badge">' + h(breakLabel(b)) + '</span>' + geo + '</div>' +
        '<div class="icon-row"><button class="icon-btn del" data-brk="del" title="Remove">' + ICON.del + '</button></div></div>' +
        '<div class="grid3"><div class="field"><label>Type</label><select data-bf="type"><option value="lunch"' + (b.type === 'lunch' ? ' selected' : '') + '>Lunch</option><option value="break"' + (b.type !== 'lunch' ? ' selected' : '') + '>Break</option></select></div>' +
        '<div class="field"><label>When</label><select data-bf="startMode"><option value="after"' + (b.startMode === 'after' ? ' selected' : '') + '>After a meeting</option><option value="time"' + (b.startMode !== 'after' ? ' selected' : '') + '>At a start time</option></select></div>' +
        '<div class="field"><label>Length (min)</label><input type="number" min="5" step="5" data-bf="dur" value="' + h(b.dur) + '" placeholder="' + (b.type === 'lunch' ? '60' : '30') + '"></div></div>' +
        (b.startMode === 'after'
          ? '<div class="field"><label>After which meeting</label><select data-bf="afterId">' + afterOpts + '</select></div>'
          : '<div class="field"><label>Start time</label><input type="time" data-bf="time" value="' + h(b.time) + '"></div>') +
        '<div class="field"><label>Location <span class="opt">optional — routed if it can be found</span></label><input type="text" data-bf="addr" value="' + h(b.addr) + '" placeholder="Leave blank to stay at the previous stop"></div>' +
        '<div class="field"><label>Note <span class="opt">optional — staff sheet and calendar only</span></label><input type="text" data-bf="notes" value="' + h(b.notes) + '" placeholder="e.g. Reservation under Callahan"></div></div>';
    }).join('');
  }
  function writeField(m, t) {
    var f = t.getAttribute('data-f'); if (!m || !f) return;
    var val = t.value;
    if (f === 'dur') val = val === '' ? '' : +val;
    if (f === 'time' && val) val = String(val).slice(0, 5);
    m[f] = val;
  }
  var locateTimers = {};
  function scheduleLocate(m, immediate) {
    clearTimeout(locateTimers[m.id]);
    locateTimers[m.id] = setTimeout(function () { locate(m); }, immediate ? 0 : 700);
  }
  function locate(m) {
    var q = (m.addr || '').trim();
    if (!q) { m.lat = m.lon = null; m.geoAddr = ''; m.geoNote = ''; setGeoBadge(m, 'empty'); recalc(); return; }
    if (m.geoAddr === q && m.lat != null) { setGeoBadge(m, 'ok', m.geoNote); return; }
    m.geoSeq = (m.geoSeq || 0) + 1; var seq = m.geoSeq;
    setGeoBadge(m, 'locating');
    geocode(q).then(function (r) {
      if (seq !== m.geoSeq || !cur() || cur().meetings.indexOf(m) < 0) return;
      if (r) {
        m.lat = r.lat; m.lon = r.lon; m.geoAddr = q;
        m.geoNote = (r.partial ? 'Approximate: ' : 'Match: ') + r.name + (r.src ? ' (' + r.src + ')' : '');
        setGeoBadge(m, 'ok', m.geoNote);
      } else {
        m.lat = m.lon = null; m.geoAddr = q; m.geoNote = 'Couldn\u2019t find, check address';
        setGeoBadge(m, 'bad', m.geoNote);
      }
      touch(); recalc(true);
    }, function () {
      if (seq !== m.geoSeq || !cur() || cur().meetings.indexOf(m) < 0) return;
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
      ['Leave ' + LOCS[d.start].label, hasMeet ? E.fmtT(p.leaveAt) : '—'],
      ['Arrive at ' + LOCS[d.end].label, p.arriveEnd != null && hasMeet ? E.fmtT(p.arriveEnd) : '—'],
      ['Drive time', E.fmtDur(p.totals.drive)], ['Driving distance', Math.round(p.totals.miles) + ' mi']];
    if (p.tesla) { rows.push(['Charging added', p.totals.stops ? E.fmtDur(p.totals.charge) + ' (' + p.totals.stops + ' stop' + (p.totals.stops > 1 ? 's' : '') + ')' : 'None needed']); rows.push(['Battery at end', p.endPct != null ? Math.max(0, Math.round(p.endPct)) + '%' : '—']); }
    var breakMin = 0; p.timeline.forEach(function (t) { if (t.type === 'break') breakMin += t.dur || 0; });
    if (breakMin) rows.push(['Lunch / breaks', E.fmtDur(breakMin)]);
    rows.push(['Total travel time', E.fmtDur(p.totals.drive + p.totals.charge)]);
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
      '<button class="primary" id="btn-fin"' + (fin.ok ? '' : ' disabled') + '>' + (d.finalized ? 'Finalize again and download files' : 'Finalize District Day') + '</button>' +
      '<button class="ghost" id="btn-pdf">Download clerk PDF</button><button class="ghost" id="btn-staff-pdf">Download staff sheet PDF</button><button class="ghost" id="btn-print-clerk">Print clerk sheet</button><button class="ghost" id="btn-print-full">Print full itinerary</button>' +
      '<a class="ghost linkbtn" target="_blank" rel="noopener" href="' + h(ml.a) + '">Apple Maps route</a></div>' +
      '<p class="muted small-note">Finalize is available any time. One click publishes the day for staff phones (when Google storage is connected) and builds three files: the clerk PDF (meetings only), the staff itinerary PDF (including lunch and breaks), and a calendar file (Central Time).</p>' +
      (d.finalized ? '<p class="signed-note">Finalized ' + new Date(d.finalized.at).toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }) + ' CT \u00b7 ICS check: ' + h(d.finalized.check) + '</p>' +
        '<div class="fin-panel" id="fin-panel"><p class="muted small-note" style="margin:0 0 8px">Three files are ready. If your browser (especially Safari) blocked more than one download, use the buttons below.</p><div class="row-actions" style="margin:0"><button class="primary" id="dl-clerk">Download clerk PDF</button><button class="primary" id="dl-staff">Download staff sheet PDF</button><button class="primary" id="dl-ics">Download calendar file (.ics)</button></div></div>' : '') + '</div>';
    if (actions) actions.innerHTML = act;
    html += warn + '<div class="tl card">';
    p.timeline.forEach(function (t) {
      var pct = tesla && t.pct != null ? '<span class="soc">' + Math.max(0, Math.round(t.pct)) + '% battery</span>' : '';
      if (t.type === 'start') html += tlRow('start', E.fmtT(t.at), 'Leave ' + t.node.label, t.node.addr, pct);
      else if (t.type === 'drive') html += tlRow('drive', E.fmtT(t.at) + ' \u2192 ' + E.fmtT(t.end), 'Drive to ' + (t.sub === t.subN - 1 ? t.to.label : 'charger stop'), Math.round(t.miles) + ' mi \u00b7 ' + E.fmtDur(t.end - t.at), pct);
      else if (t.type === 'charge') html += tlRow('charge', E.fmtT(t.at) + ' \u2192 ' + E.fmtT(t.end), 'DC fast charge: ' + t.stop.st.n, t.stop.st.a + ', ' + t.stop.st.c + ' \u00b7 ' + t.stop.st.net + ' \u00b7 up to ' + t.stop.kw + ' kW \u00b7 ' + t.stop.st.p + ' ports' + (t.stop.adapter ? ' \u00b7 CCS (needs adapter)' : ' \u00b7 Tesla/NACS connector') + ' \u00b7 ' + Math.round(t.stop.off) + ' mi off route<br>' + Math.round(t.pctIn) + '% \u2192 ' + Math.round(t.pctOut) + '% \u00b7 adds ' + E.fmtDur(t.end - t.at) + ' (incl. ' + o.stopOverhead + ' min stop overhead)', '');
      else if (t.type === 'meeting') {
        var m = t.meeting, mm = m.m || {};
        html += tlRow(t.late ? 'late' : 'meet', 'Arrive by ' + E.fmtT(t.arriveBy), (m.title || 'Meeting'), (mm.addr ? h(mm.addr) + '<br>' : '') + (mm.desc ? h(mm.desc) + '<br>' : '') + (mm.wear ? 'Wear: ' + h(mm.wear) + '<br>' : '') + (mm.notes ? 'Notes: ' + h(mm.notes) + '<br>' : '') +
          (t.late ? 'Earliest arrival ' + E.fmtT(t.at) : 'Planned arrival ' + E.fmtT(t.at) + ' \u00b7 ' + E.fmtDur(Math.max(0, t.slack)) + ' to spare') + ' \u00b7 Length ' + E.fmtDur(t.dur) + (t.assumed ? ' <span class="badge ovr">assumed</span>' : '') + ' \u00b7 Leave ' + E.fmtT(t.departAt) +
          (t.near && t.stay >= 90 ? '<br><span class="muted">Idle ' + E.fmtDur(t.stay) + ' here; ' + h(t.near.st.n) + ' is ' + t.near.d.toFixed(1) + ' mi away if you want to top up while parked.</span>' : ''), pct, true);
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
  function summaryOut(d, p) { // compact finalized output the phone app reads (no keys, no tokens)
    var items = [];
    p.timeline.forEach(function (t) {
      if (t.type === 'meeting') items.push({ k: 'meeting', title: t.meeting.title, addr: t.meeting.m.addr, wear: t.meeting.m.wear, desc: t.meeting.m.desc, notes: t.meeting.m.notes, lat: t.node.lat, lon: t.node.lon, by: t.arriveBy, plannedArrive: t.at, departAt: t.departAt });
      else if (t.type === 'charge') items.push({ k: 'charge', title: t.stop.st.n, addr: t.stop.st.a + ', ' + t.stop.st.c, lat: t.stop.st.la, lon: t.stop.st.lo, at: t.at, mins: Math.round(t.end - t.at) });
      else if (t.type === 'drive') items.push({ k: 'drive', to: t.to.label, at: t.at, end: t.end, miles: Math.round(t.miles) });
      else if (t.type === 'break') items.push({ k: 'break', type: (t.br && t.br.type) || 'break', title: (t.node && t.node.label) || 'Break', addr: (t.node && t.node.addr) || '', notes: (t.br && t.br.notes) || '', at: t.at, end: t.end, dur: t.dur });
    });
    return { date: d.date, start: LOCS[d.start].label, end: LOCS[d.end].label, leaveAt: p.leaveAt, arriveEnd: p.arriveEnd, vehicle: d.vehicle, items: items };
  }
  function staffOpts(d, p) {
    var info = clerkInfo(), o = settings();
    var rows = [];
    (p.timeline || []).forEach(function (t) {
      if (t.type === 'start') rows.push({ kind: 'start', time: E.fmtT(t.at), title: 'Leave ' + t.node.label, lines: [['', t.node.addr], ['Vehicle', vehLabel(d.vehicle, true)]] });
      else if (t.type === 'drive') rows.push({ kind: 'drive', time: E.fmtT(t.at) + ' \u2013 ' + E.fmtT(t.end), title: 'Drive to ' + (t.sub === t.subN - 1 ? t.to.label : 'charger stop'), lines: [['', Math.round(t.miles) + ' mi \u00b7 ' + E.fmtDur(t.end - t.at) + (p.estimate ? ' (estimate)' : '')]] });
      else if (t.type === 'charge') rows.push({ kind: 'charge', time: E.fmtT(t.at) + ' \u2013 ' + E.fmtT(t.end), title: 'DC fast charge: ' + t.stop.st.n, lines: [['Location', t.stop.st.a + ', ' + t.stop.st.c], ['Network', t.stop.st.net + ' \u00b7 up to ' + t.stop.kw + ' kW \u00b7 ' + t.stop.st.p + ' ports' + (t.stop.adapter ? ' \u00b7 CCS (needs adapter)' : ' \u00b7 Tesla/NACS connector')], ['Charge', Math.round(t.pctIn) + '% to ' + Math.round(t.pctOut) + '% \u00b7 adds ' + E.fmtDur(t.end - t.at)]] });
      else if (t.type === 'meeting') {
        var m = t.meeting.m || {};
        rows.push({ kind: 'meeting', time: 'Arrive by ' + E.fmtT(t.arriveBy), title: m.title || 'Meeting', lines: [
          ['Location', m.addr], ['', m.desc], ['Wear', m.wear], ['Duration', E.fmtDur(t.dur) + (t.assumed ? ' (assumed; length was not entered)' : '')],
          ['Arrival', t.late ? 'Earliest arrival ' + E.fmtT(t.at) + ' (late)' : 'Planned arrival ' + E.fmtT(t.at) + ' \u00b7 leave ' + E.fmtT(t.departAt)],
          ['Notes', m.notes]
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
    var breakMin = 0; (p.timeline || []).forEach(function (t) { if (t.type === 'break') breakMin += t.dur || 0; });
    if (breakMin) totals += ' \u00b7 lunch/breaks ' + E.fmtDur(breakMin);
    return Object.assign({}, info, {
      vehicle: vehLabel(d.vehicle, true),
      startLabel: LOCS[d.start].label, startAddr: LOCS[d.start].addr,
      endLabel: LOCS[d.end].label, endAddr: LOCS[d.end].addr,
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
      if (t.type !== 'break' || t.at == null) return;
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
  function clerkInfo() { var d = viewDay(), o = settings(); return { dateLong: longDate(d.date), dateShort: shortDate(d.date), preparedBy: o.preparedBy, prepared: longDate(ctToday()), seal: window.DDP_SEAL }; }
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
    var order = [pack.clerk, pack.staff, pack.ics];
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
    else html += '<p class="muted small-note">Finalize is available any time. One click publishes the day for staff phones (when Google storage is connected) and builds three files: the clerk PDF (meetings only), the staff itinerary PDF (including lunch and breaks), and a calendar file (Central Time).</p>';
    if (d.finalized) html += '<p class="signed-note">Finalized ' + new Date(d.finalized.at).toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }) + ' CT · ICS check: ' + h(d.finalized.check) + '</p>' +
      '<div class="fin-panel"><p class="muted small-note" style="margin:0 0 8px">Three files are ready. If your browser blocked more than one download, use the buttons below.</p><div class="row-actions" style="margin:0"><button class="primary" id="dl-clerk">Download clerk PDF</button><button class="primary" id="dl-staff">Download staff sheet PDF</button><button class="primary" id="dl-ics">Download calendar file (.ics)</button></div></div>';
    box.innerHTML = html;
  }
  function finalize() {
    var d = viewDay(), p = viewPlan(), fin = finalizeState(d); if (!fin.ok || !p) return;
    var pack = filePack(), v = window.DDPIcs.validate(pack.ics.text);
    if (!v.ok) { alert('Calendar file failed its check: ' + v.errors.join('; ')); return; }
    var summary = summaryOut(d, p);
    d.finalized = { at: Date.now(), check: v.events + ' events OK', summary: summary }; touch(d);
    if (itinPlanCache[d.id]) delete itinPlanCache[d.id];
    renderItin(); renderPlan(); renderEditorFinalize(); renderDaysList();
    offerPack(pack, true);
    publishFinalized(d, p, pack, summary);
    toast('Finalized. Three files are ready: clerk PDF, staff sheet, and calendar file.');
    return pack;
  }
  function renderClerkSheet() {   // v6 ClerkFormat: same layout as the clerk PDF
    var info = clerkInfo(), rows = clerkRows(), A6 = window.DDPClerkAssets;
    $('#clerk-sheet').innerHTML = '<div class="cs-header">Around the 35<sup>th</sup> District Day Agenda</div>' +
      (A6 && A6.logo ? '<img class="cs-logo" src="' + A6.logo + '" alt="Around the 35th District Days">' : '') +
      '<h1 class="cs-title">Representative Calvin Callahan District Day Agenda</h1><div class="cs-date">' + csOrd(info.dateLong) + '</div>' +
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
        '<div class="e-meta">' + d.meetings.length + ' meeting' + (d.meetings.length === 1 ? '' : 's') + (nB ? ' · ' + nB + ' break' + (nB === 1 ? '' : 's') : '') + ' · ' + vehLabel(d.vehicle) + ' · ' + h(LOCS[d.start].label) + ' → ' + h(LOCS[d.end].label) + (d.title ? ' · ' + h(d.title) : '') + '</div></div>' +
        '<div class="e-btns"><button class="primary" data-day="open">Open / Edit</button><button class="ghost" data-day="dup">Duplicate to another date</button><button class="ghost" data-day="del">Delete</button></div></div></div>';
    }).join('');
  }
  function confirmDlg(msg, yes, yesLabel) {
    var o = document.createElement('div'); o.className = 'overlay'; o.innerHTML = '<div class="dialog small" role="dialog"><h2>Are you sure?</h2><p class="muted">' + h(msg) + '</p><div class="dialog-actions"><button class="ghost" data-x="no">Cancel</button><button class="danger" data-x="yes">' + h(yesLabel || 'Delete') + '</button></div></div>';
    o.addEventListener('click', function (e) { var x = e.target.getAttribute && e.target.getAttribute('data-x'); if (x === 'yes') yes(); if (x || e.target === o) o.remove(); }); document.body.appendChild(o);
  }

  /* ---------- settings ---------- */
  var SET_FIELDS = [
    ['range', 'Winter usable range at 100% (mi)', 'The Model Y Dual Motor is rated about 320 mi. Cold weather, 70 mph and the heater cut that to roughly 250–280 mi.'],
    ['startPct', 'Battery % when leaving the start', 'Can also be set per day on the Plan day tab.'],
    ['buffer', 'Battery % to keep at the end', ''], ['stopBuffer', 'Battery % to have when arriving at a charger', ''], ['chargeTo', 'Charge up to (%)', 'DC fast charging slows a lot past 80%.'],
    ['stopOverhead', 'Minutes of overhead per charging stop', 'Exit, park, plug in, leave.'], ['maxOffRoute', 'Max miles a charger may be from the route', ''],
    ['driveFactor', 'Drive time multiplier', 'Router time × this for traffic and winter. 1.00 = router time.'], ['earlyBuffer', 'Arrive this many minutes early', ''], ['defaultDur', 'Meeting length if left blank (min)', 'Shown as an assumption wherever it is used.']];
  function renderSettings() {
    var o = settings();
    $('#set-fields').innerHTML = SET_FIELDS.map(function (f) { return '<div class="field"><label>' + f[1] + '</label><input type="number" step="any" data-set="' + f[0] + '" value="' + o[f[0]] + '">' + (f[2] ? '<p class="muted small-note" style="margin:0">' + f[2] + '</p>' : '') + '</div>'; }).join('');
    $('#set-ccs').checked = o.allowCcs;
    renderScriptSettings();
    var meta = window.DDP_CHARGER_META || {};
    $('#set-data').textContent = (meta.count || CH.length) + ' public DC fast stations in Wisconsin · source: ' + (meta.source || '') + ' · snapshot ' + (meta.snapshot || '');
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
      else if (t.dataset.act) { var m = findM(t), dd = cur(), i = dd.meetings.indexOf(m);
        if (t.dataset.act === 'del') dd.meetings.splice(i, 1); else { var j = i + (t.dataset.act === 'up' ? -1 : 1); if (j < 0 || j >= dd.meetings.length) return; dd.meetings.splice(i, 1); dd.meetings.splice(j, 0, m); }
        touch(); renderMeetings(); recalc(true); }
      else if (t.id === 'btn-add') { if (!cur()) return; cur().meetings.push({ id: uid(), title: '', desc: '', notes: '', wear: '', addr: '', lat: null, lon: null, time: '', dur: '' }); touch(); renderMeetings(); var l = $$('.meeting').pop(); if (l) { l.scrollIntoView({ block: 'center' }); $('input', l).focus(); } }
      else if (t.id === 'btn-new') { newDay(); touch(); renderAll(); openEditor(S.current); }
      else if (t.id === 'btn-save-day') saveAndReturn();
      else if (t.id === 'btn-fin' || t.id === 'btn-fin-plan') finalize();
      else if (t.id === 'btn-add-lunch' || t.id === 'btn-add-break') {
        if (!cur()) return;
        ensureBreaks(cur()).push({ id: uid(), type: t.id === 'btn-add-lunch' ? 'lunch' : 'break', startMode: 'after', afterId: (cur().meetings[0] && cur().meetings[0].id) || '', time: '', dur: t.id === 'btn-add-lunch' ? 60 : 30, addr: '', notes: '', lat: null, lon: null });
        touch(); renderBreaks(); recalc(true);
      }
      else if (t.dataset.brk === 'del') {
        var bid = t.closest('[data-bid]') && t.closest('[data-bid]').getAttribute('data-bid');
        cur().breaks = ensureBreaks(cur()).filter(function (b) { return b.id !== bid; });
        touch(); renderBreaks(); recalc(true);
      }
      else if (t.id === 'btn-pdf' || t.id === 'dl-clerk') { var f = (lastPack && lastPack.clerk) || filePack().clerk; if (t.id === 'btn-pdf') lastPack = filePack(); f = lastPack.clerk; download(f.name, f.mime, f.data); }
      else if (t.id === 'btn-staff-pdf' || t.id === 'dl-staff') { lastPack = lastPack || filePack(); if (t.id === 'btn-staff-pdf') lastPack = filePack(); download(lastPack.staff.name, lastPack.staff.mime, lastPack.staff.data); }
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
        else if (act === 'del') confirmDlg('Delete the day ' + longDate(id) + '?', function () { delete S.days[id]; if (S.current === id) S.current = Object.keys(S.days)[0] || null; touch(); renderAll(); showPlanList(); });
        else if (act === 'dup') { var nd = JSON.parse(JSON.stringify(S.days[id])), nid = addDays(id, 7); while (S.days[nid]) nid = addDays(nid, 1); nd.id = nd.date = nid; nd.finalized = null; nd.sample = false; nd.updatedAt = Date.now(); if (!nd.breaks) nd.breaks = []; S.days[nid] = nd; touch(); renderAll(); showPlanList(); toast('Duplicated to ' + longDate(nid) + '.'); } }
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
    });
    document.addEventListener('change', function (e) {
      var t = e.target, d = cur();
      if (t.dataset && t.dataset.f) onField(t, 'change');
      else if (t.dataset && t.dataset.bf) {
        var bEl2 = t.closest('.brk'), b2 = bEl2 && cur() && cur().breaks.find(function (x) { return x.id === bEl2.getAttribute('data-bid'); });
        if (b2) { writeBreakField(b2, t); touch(); if (t.getAttribute('data-bf') === 'addr') scheduleLocate(b2, true); else if (t.getAttribute('data-bf') === 'startMode' || t.getAttribute('data-bf') === 'type') renderBreaks(); else recalc(true); }
      }
      else if (t.id === 'f-date') { if (!d || !t.value) return; var old = d.id; if (S.days[t.value] && t.value !== old) { toast('A day is already saved for that date. Opening it.'); S.current = t.value; } else { delete S.days[old]; d.id = d.date = t.value; S.days[t.value] = d; S.current = t.value; d.finalized = null; } touch(); renderAll(); recalc(true); }
      else if (t.id === 'set-ccs') { S.settings.allowCcs = t.checked; touch(); recalc(true); }
    });
    document.addEventListener('focusout', function (e) {
      var t = e.target;
      if (t.dataset && t.dataset.f) onField(t, 'blur');
      else if (t.dataset && t.dataset.bf === 'addr') {
        var bEl3 = t.closest('.brk'), b3 = bEl3 && cur() && cur().breaks.find(function (x) { return x.id === bEl3.getAttribute('data-bid'); });
        if (b3) { writeBreakField(b3, t); touch(); scheduleLocate(b3, true); }
      }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f === 'addr') e.target.blur(); });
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
      startAddr: LOCS[d.start] && LOCS[d.start].addr,
      endAddr: LOCS[d.end] && LOCS[d.end].addr,
      preparedBy: settings().preparedBy,
      leaveAt: p.leaveAt,
      arriveEnd: p.arriveEnd,
      totals: (function () {
        var t = E.fmtDur(p.totals.drive) + ' driving · ' + Math.round(p.totals.miles) + ' mi';
        if (p.tesla) t += ' · charging ' + (p.totals.stops ? E.fmtDur(p.totals.charge) : 'none needed');
        return t;
      })(),
      legs: (p.legs || []).map(function (lg, i) {
        return { fromLabel: p.nodes[i] && p.nodes[i].label, toLabel: p.nodes[i + 1] && p.nodes[i + 1].label, miles: lg.miles, minutes: lg.minutes, chargeMin: lg.chargeMin, estimate: !!lg.estimate };
      }),
      chargeStops: ((p.charge && p.charge.stops) || []).map(function (s, i) {
        var st = s.st || {};
        return { name: st.n, addr: st.a, city: st.c, network: st.net, kw: s.kw || st.kw, ports: st.p, connector: st.nat ? 'Tesla/NACS' : 'CCS', arrivePct: s.pctIn, departPct: s.pctOut, minutes: s.minutes, offRouteMi: s.off, lat: st.la, lon: st.lo, legSort: i };
      })
    });
    var clerkP = pack.clerk.data instanceof Blob ? blobToB64(pack.clerk.data) : Promise.resolve(pack.clerk.data);
    var staffP = pack.staff.data instanceof Blob ? blobToB64(pack.staff.data) : Promise.resolve(pack.staff.data);
    return Promise.all([clerkP, staffP]).then(function (parts) {
      return backend.finalize({
        day: { id: d.id, date: d.date, title: d.title, start: d.start, end: d.end, vehicle: d.vehicle, startPct: d.startPct, meetings: d.meetings, breaks: d.breaks, updatedAt: d.updatedAt, preparedBy: settings().preparedBy },
        summary: summary,
        files: { clerk: parts[0], staff: parts[1], ics: pack.ics.text }
      });
    }).then(function () { toast('Finalized day saved to Google Drive and the District Day sheet.'); },
      function (err) { toast('Files downloaded, but Google publish failed (' + ((err && err.code) || 'error') + '). Check the Web App URL in Settings.'); });
  }
  function exposeApi() {
    window.DDP = {
      state: function () { return S; }, plan: function () { return plan; }, sampleDay: sampleDay, show: show, recalc: recalc,
      ready: function () { return !!plan && !plan.pending; }, makeIcs: makeIcs, clerkPdf: clerkPdf, staffPdf: staffPdf,
      clerkRows: clerkRows, filePack: filePack, finalize: finalize, cur: cur, LOCS: LOCS, vehLabel: vehLabel,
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
