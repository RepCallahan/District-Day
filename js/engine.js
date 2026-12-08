/* District Day Planner: routing + charging engine (pure logic, no DOM). Works in browsers and Node. */
(function (root) {
  'use strict';
  var R_MI = 3958.8;
  function rad(d) { return d * Math.PI / 180; }
  function hav(a, b) { // miles
    var dLa = rad(b[0] - a[0]), dLo = rad(b[1] - a[1]);
    var x = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R_MI * Math.asin(Math.min(1, Math.sqrt(x)));
  }
  var DEFAULTS = {
    range: 265,        // usable winter highway range at 100% (mi). Model Y Dual Motor rated ~320 mi; cold + 70 mph + heater -> ~265
    startPct: 90,      // battery % when leaving the start
    buffer: 10,        // never plan to arrive at the END below this %
    stopBuffer: 18,    // arrive at any charging stop with at least this % (more margin than the end)
    chargeTo: 80,      // normal DC fast target %
    batteryKwh: 75,    // usable pack size used for charge-time math
    stopOverhead: 6,   // minutes per stop: exit, park, plug in, leave
    maxOffRoute: 4,    // miles a charger may sit from the route
    allowCcs: true,    // allow CCS-only stations (Tesla needs a CCS1 adapter)
    driveFactor: 1.00, // router times x this (traffic / winter). v8: default 1.00 (was 1.08); a value saved in Settings is kept
    earlyBuffer: 10,   // minutes to arrive before the arrive-by time
    defaultDur: 60,    // meeting length if blank (assumption, shown in app)
    fallbackMph: 52,   // straight-line estimate speed
    fallbackFactor: 1.3// straight-line -> road miles
  };

  /* Charging curve of a cold-ish Model Y (kW the CAR will take at a given %). Station kW caps it. */
  var CURVE = [[0, 150], [10, 170], [30, 160], [50, 125], [65, 95], [80, 65], [90, 40], [100, 20]];
  function carKw(pct) {
    for (var i = 1; i < CURVE.length; i++) if (pct <= CURVE[i][0]) {
      var a = CURVE[i - 1], b = CURVE[i];
      return a[1] + (b[1] - a[1]) * (pct - a[0]) / (b[0] - a[0]);
    }
    return CURVE[CURVE.length - 1][1];
  }
  function stationKw(st) {
    if (st.kw) return Math.min(st.kw, 350);
    return st.net === 'Tesla Supercharger' ? 150 : 50; // unlisted: assume V2-V3 Tesla / 50 kW others (conservative)
  }
  function chargeMinutes(from, to, st, o) {
    var cap = stationKw(st) * 0.92, mins = 0, perPct = o.batteryKwh / 100;
    for (var p = from; p < to; p += 1) {
      var kw = Math.max(15, Math.min(carKw(p + 0.5), cap));
      mins += perPct * Math.min(1, to - p) / kw * 60;
    }
    return mins;
  }

  /* ---- geometry ---- */
  function decimate(pts, minMi) {
    if (!pts.length) return [];
    var out = [pts[0]], last = pts[0];
    for (var i = 1; i < pts.length - 1; i++) if (hav(last, pts[i]) >= minMi) { out.push(pts[i]); last = pts[i]; }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function straightLeg(a, b, o) {
    var d = hav(a, b) * o.fallbackFactor, n = Math.max(2, Math.ceil(d / 5)), pts = [];
    for (var i = 0; i <= n; i++) pts.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
    return { miles: d, minutes: d / o.fallbackMph * 60, pts: pts, estimate: true };
  }
  function osrmLeg(a, b, fetchFn, o) { // a,b = [lat,lon]
    var url = 'https://router.project-osrm.org/route/v1/driving/' + a[1] + ',' + a[0] + ';' + b[1] + ',' + b[0] + '?overview=full&geometries=geojson';
    return fetchFn(url).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.code !== 'Ok' || !j.routes || !j.routes[0]) throw new Error('no route');
      var rt = j.routes[0];
      return { miles: rt.distance / 1609.344, minutes: rt.duration / 60, pts: decimate(rt.geometry.coordinates.map(function (c) { return [c[1], c[0]]; }), 0.4), estimate: false };
    });
  }
  /* distance from point p to polyline pts (miles), plus the mile mark along the polyline of the nearest point */
  function project(p, pts, cum) {
    var best = { d: 1e9, s: 0 }, k = Math.cos(rad(p[0]));
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i];
      var ax = (a[1] - p[1]) * k, ay = a[0] - p[0], bx = (b[1] - p[1]) * k, by = b[0] - p[0];
      var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      var qx = ax + t * dx, qy = ay + t * dy, d = Math.sqrt(qx * qx + qy * qy) * 69.05; // deg -> miles
      if (d < best.d) best = { d: d, s: cum[i - 1] + t * (cum[i] - cum[i - 1]) };
    }
    return best;
  }

  /* ---- charger candidates along the whole path (all legs joined) ---- */
  function candidatesAlong(path, chargers, o) {
    var out = [];
    var minLa = 90, maxLa = -90, minLo = 180, maxLo = -180;
    path.pts.forEach(function (p) { minLa = Math.min(minLa, p[0]); maxLa = Math.max(maxLa, p[0]); minLo = Math.min(minLo, p[1]); maxLo = Math.max(maxLo, p[1]); });
    var pad = 0.12;
    chargers.forEach(function (c) {
      if (!c.nat && !(c.ccs && o.allowCcs)) return;           // DC fast only; CCS needs adapter, CHAdeMO-only excluded
      if (c.la < minLa - pad || c.la > maxLa + pad || c.lo < minLo - pad || c.lo > maxLo + pad) return;
      var pr = project([c.la, c.lo], path.pts, path.cum);
      if (pr.d <= o.maxOffRoute) out.push({ st: c, s: pr.s, off: pr.d });
    });
    out.sort(function (a, b) { return a.s - b.s; });
    return out;
  }
  function joinPath(legs) {
    var pts = [], cum = [], run = 0, legStart = [], legEnd = [];
    legs.forEach(function (lg, li) {
      legStart.push(run);
      lg.pts.forEach(function (p, i) {
        if (pts.length) { run += hav(pts[pts.length - 1], p); }
        pts.push(p); cum.push(run);
      });
      // rescale so cumulative miles per leg match the leg's road miles exactly
      var ls = legStart[li], span = run - ls, f = span > 0 ? lg.miles / span : 1;
      if (f !== 1) {
        var base = cum.length - lg.pts.length;
        for (var i = base; i < cum.length; i++) cum[i] = ls + (cum[i] - ls) * f;
        run = ls + span * f;
      }
      legEnd.push(run);
    });
    return { pts: pts, cum: cum, legStart: legStart, legEnd: legEnd, total: run };
  }

  /* ---- Tesla charging plan over the whole day ---- */
  function planCharging(path, cands, o) {
    var ppm = 100 / o.range, soc = o.startPct, pos = 0, D = path.total, stops = [], warn = [], guard = 0;
    while (guard++ < 12) {
      var need = (D - pos) * ppm + o.buffer;
      if (soc >= need) break;
      var reach = (soc - o.stopBuffer) / ppm;
      function inReach(rch) { return cands.filter(function (c) { return c.s > pos + 0.5 && (c.s - pos) + 2 * c.off * 1.25 <= rch; }); }
      var pool = inReach(reach);
      if (!pool.length) pool = inReach((soc - o.buffer) / ppm); // tight: allow down to the end buffer
      if (!pool.length) { warn.push('No DC fast charger within reach after mile ' + Math.round(pos) + ' with ' + Math.round(soc) + '% battery. Raise start % or add a stop.'); break; }
      var best = null, bestScore = -1e9;
      pool.forEach(function (c) {
        var kw = stationKw(c.st);
        var sc = c.s + (c.st.nat ? 45 : 0) + (kw >= 150 ? 12 : kw >= 100 ? 6 : 0) + Math.min(c.st.p, 8) * 0.5 - c.off * 2;
        if (sc > bestScore) { bestScore = sc; best = c; }
      });
      var det = 2 * best.off * 1.25, arrive = soc - ((best.s - pos) + det) * ppm;
      var needHere = (D - best.s) * ppm + o.buffer;
      var target = Math.min(o.chargeTo, Math.max(needHere, arrive + 8));
      if (needHere > o.chargeTo) target = o.chargeTo;
      target = Math.min(100, Math.max(target, arrive + 5));
      var mins = chargeMinutes(arrive, target, best.st, o) + o.stopOverhead + det / 45 * 60;
      stops.push({ st: best.st, s: best.s, off: best.off, detMi: det, arrivePct: arrive, leavePct: target, minutes: mins, kw: stationKw(best.st), adapter: !best.st.nat });
      soc = target; pos = best.s;
    }
    var endPct = soc - (D - pos) * ppm;
    if (endPct < o.buffer - 0.01 && !warn.length) warn.push('Arrives at the end below the battery buffer.');
    return { stops: stops, endPct: endPct, warn: warn };
  }

  /* ---- build the full timeline ---- */
  // day: {vehicle, meetings:[{title,time(min),dur|null,...}]}  nodes: [{kind:'start'|'meeting'|'end', label, addr, lat, lon, ref}]
  function buildPlan(nodes, legsIn, meetings, vehicle, chargers, optsIn) {
    var o = {}; Object.keys(DEFAULTS).forEach(function (k) { o[k] = (optsIn && optsIn[k] != null) ? optsIn[k] : DEFAULTS[k]; });
    var legs = legsIn.map(function (l) { return { miles: l.miles, minutes: l.minutes * o.driveFactor, rawMinutes: l.minutes, pts: l.pts, estimate: l.estimate }; });
    var path = joinPath(legs), warnings = [], assumptions = [];
    var tesla = vehicle === 'tesla', charge = { stops: [], endPct: null, warn: [] }, cands = [];
    if (tesla && legs.length) {
      cands = candidatesAlong(path, chargers, o);
      charge = planCharging(path, cands, o);
      charge.warn.forEach(function (w) { warnings.push({ level: 'red', text: w }); });
    }
    // distribute stops over legs
    legs.forEach(function (lg, i) {
      lg.stops = charge.stops.filter(function (s) { return s.s >= path.legStart[i] - 1e-6 && (s.s < path.legEnd[i] || (i === legs.length - 1 && s.s <= path.legEnd[i] + 1e-6)); });
      lg.chargeMin = lg.stops.reduce(function (a, s) { return a + s.minutes; }, 0);
      lg.totalMin = lg.minutes + lg.chargeMin;
      lg.cands = cands.filter(function (c) { return c.s >= path.legStart[i] - 1e-6 && c.s <= path.legEnd[i] + 1e-6; });
      lg.s0 = path.legStart[i];
    });
    function breakDur(nd) {
      var br = nd.ref || {}, d = br.dur;
      if (d != null && d !== '') return +d;
      return br.type === 'lunch' ? 60 : 30;
    }
    var nm = nodes.length, mIdx = []; nodes.forEach(function (n, i) { if (n.kind === 'meeting') mIdx.push(i); });
    var firstM = mIdx[0];
    var t = 0, tl = [], soc = tesla ? o.startPct : null, ppm = 100 / o.range;
    // Leave time: work back from meeting 1 arrive-by minus the early buffer,
    // including drive (and charging) plus any lunch/break holds before that meeting.
    var leave = null;
    if (firstM != null) {
      var toFirst = 0;
      for (var i = 0; i < firstM; i++) {
        toFirst += legs[i].totalMin;
        if (i + 1 < firstM && nodes[i + 1].kind === 'break') toFirst += breakDur(nodes[i + 1]);
      }
      leave = nodes[firstM].ref.time - o.earlyBuffer - toFirst; t = leave;
    } else if (legs.length) { t = 8 * 60; leave = t; }
    var totals = { drive: 0, charge: 0, miles: 0, stops: charge.stops.length };
    nodes.forEach(function (nd, i) {
      var late = null;
      if (i === 0) tl.push({ type: 'start', node: nd, at: t, pct: soc });
      else {
        var lg = legs[i - 1], cur = t, miles0 = 0;
        var segs = [], prevS = lg.s0, driveMinPerMi = lg.miles ? lg.minutes / lg.miles : 0;
        lg.stops.forEach(function (st) {
          segs.push({ mi: Math.max(0, st.s - prevS), st: st }); prevS = st.s;
        });
        segs.push({ mi: Math.max(0, lg.s0 + lg.miles - prevS), st: null });
        segs.forEach(function (sg, si) {
          var dm = sg.mi * driveMinPerMi, startAt = cur;
          cur += dm; if (tesla) soc -= sg.mi * ppm;
          tl.push({ type: 'drive', from: nodes[i - 1], to: nd, leg: i - 1, at: startAt, end: cur, miles: sg.mi, pct: soc, sub: si, subN: segs.length });
          if (sg.st) {
            var st = sg.st; soc -= st.detMi * ppm; var pa = soc; soc = st.leavePct;
            tl.push({ type: 'charge', stop: st, leg: i - 1, at: cur, end: cur + st.minutes, pctIn: pa, pctOut: soc, pct: soc });
            cur += st.minutes;
          }
        });
        totals.drive += lg.minutes; totals.charge += lg.chargeMin; totals.miles += lg.miles;
        t = cur;
        if (nd.kind === 'meeting') {
          var m = nd.ref, want = m.time, over = t - want;
          late = over; var ok = over <= 0, tight = over > -o.earlyBuffer && over <= 0;
          tl.push({ type: 'meeting', node: nd, meeting: m, at: t, arriveBy: want, slack: -over, late: over > 0, pct: soc });
          if (over > 0) warnings.push({ level: 'red', text: 'Cannot reach "' + (m.title || 'Meeting') + '" by ' + fmtT(want) + ': earliest arrival ' + fmtT(t) + ' (' + Math.round(over) + ' min late).' });
          // wait / depart
          var dur = m.dur != null && m.dur !== '' ? +m.dur : o.defaultDur, assumed = !(m.dur != null && m.dur !== '');
          var beginMeeting = Math.max(t, want);
          if (assumed) assumptions.push('"' + (m.title || 'Meeting') + '" length not entered; assuming ' + o.defaultDur + ' min.');
          tl[tl.length - 1].dur = dur; tl[tl.length - 1].assumed = assumed; tl[tl.length - 1].departAt = beginMeeting + dur;
          t = beginMeeting + dur;
          // overlap check vs next meeting
          var nxt = mIdx[mIdx.indexOf(i) + 1];
          if (nxt != null && nodes[nxt].ref.time < t) warnings.push({ level: 'red', text: '"' + (nodes[nxt].ref.title || 'Meeting') + '" starts at ' + fmtT(nodes[nxt].ref.time) + ' before "' + (m.title || 'Meeting') + '" ends (' + fmtT(t) + ').' });
        } else if (nd.kind === 'break') {
          var br = nd.ref || {};
          var durB = breakDur(nd), assumedB = !(br.dur != null && br.dur !== '');
          var wantB = br.time != null ? br.time : null;
          var beginB = wantB != null ? Math.max(t, wantB) : t;
          var labelB = br.type === 'lunch' ? 'Lunch' : 'Break';
          if (assumedB) assumptions.push(labelB + ' length not entered; assuming ' + durB + ' min.');
          if (wantB != null && t > wantB + 1) warnings.push({ level: 'red', text: labelB + ' was set for ' + fmtT(wantB) + ' but cannot start until ' + fmtT(t) + '.' });
          tl.push({ type: 'break', node: nd, br: br, at: beginB, end: beginB + durB, dur: durB, assumed: assumedB, wait: beginB - t, pct: soc });
          t = beginB + durB;
        } else { tl.push({ type: 'end', node: nd, at: t, pct: soc }); }
      }
    });
    if (tesla) tl.forEach(function (it) {
      if (it.type !== 'meeting') return;
      var idle = it.departAt - it.at - it.dur; var best = null;
      chargers.forEach(function (c) { if (!c.nat) return; var d = hav([it.node.lat, it.node.lon], [c.la, c.lo]); if (d <= 6 && (!best || d < best.d)) best = { st: c, d: d }; });
      it.near = best; it.stay = it.departAt - it.at;
    });
    var endNode = tl[tl.length - 1];
    var plan = {
      options: o, legs: legs, path: path, timeline: tl, charge: charge, candidates: cands, warnings: warnings, assumptions: assumptions,
      leaveAt: leave, arriveEnd: legs.length && endNode.type === 'end' ? endNode.at : null, endPct: tesla ? soc : null,
      totals: totals, estimate: legs.some(function (l) { return l.estimate; }), tesla: tesla
    };
    return plan;
  }

  /* ---- time helpers (minutes since midnight of the day; may exceed 1440) ---- */
  function fmtT(m) {
    if (m == null || isNaN(m)) return '';
    var d = Math.floor(m / 1440), x = Math.round(m - d * 1440), h = Math.floor(x / 60) % 24, mm = x % 60;
    var ap = h >= 12 ? 'PM' : 'AM', h12 = h % 12 || 12;
    return h12 + ':' + (mm < 10 ? '0' : '') + mm + ' ' + ap + (d > 0 ? ' (+' + d + 'd)' : d < 0 ? ' (' + d + 'd)' : '');
  }
  function fmtDur(min) {
    min = Math.round(min); var h = Math.floor(min / 60), m = min % 60;
    return h ? h + ' hr' + (m ? ' ' + m + ' min' : '') : m + ' min';
  }
  function parseHM(s) { var m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; }

  root.DDPEngine = { DEFAULTS: DEFAULTS, hav: hav, straightLeg: straightLeg, osrmLeg: osrmLeg, buildPlan: buildPlan, fmtT: fmtT, fmtDur: fmtDur, parseHM: parseHM, chargeMinutes: chargeMinutes, stationKw: stationKw, carKw: carKw, candidatesAlong: candidatesAlong, joinPath: joinPath };
  if (typeof module !== 'undefined') module.exports = root.DDPEngine;
})(typeof window !== 'undefined' ? window : globalThis);
