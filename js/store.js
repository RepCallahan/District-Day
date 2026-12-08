/* District Day Planner: data layer.
   The app talks only to DDPStore (load / save / subscribe). The backend underneath is swappable:
     - SimGoogle (this demo): localStorage that behaves like Office Hub's Google storage (rev + base conflict check,
       OFFICEDATA1 get/put semantics) so the real adapter is a drop-in.
     - GoogleOfficeData (production, see store-google.example.js): POSTs "OFFICEDATA1:{a:'get'|'put',app:'planner',k:<key>,...}"
       to the Office Budget Email Apps Script web app, key kept in Trello board pluginData 'g' (never shown).
   One JSON blob: { v:1, settings:{...}, days:{ 'YYYY-MM-DD': day }, current:'YYYY-MM-DD' }  (limit 300,000 chars in the script). */
(function (root) {
  'use strict';
  var LS_BODY = 'ddp.sim.google.body', LS_REV = 'ddp.sim.google.rev';
  var mem = {};
  function lsGet(k) { try { return root.localStorage.getItem(k); } catch (e) { return mem[k] == null ? null : mem[k]; } }
  function lsSet(k, v) { try { root.localStorage.setItem(k, v); } catch (e) { mem[k] = v; } }
  function lsOk() { try { root.localStorage.setItem('ddp.t', '1'); root.localStorage.removeItem('ddp.t'); return true; } catch (e) { return false; } }

  var SimGoogle = {
    name: 'This browser only',
    persistent: lsOk(),
    get: function () {
      var body = lsGet(LS_BODY), rev = Number(lsGet(LS_REV)) || 0;
      return Promise.resolve({ has: !!body, rev: rev, body: body || '' });
    },
    put: function (body, base) {
      var rev = Number(lsGet(LS_REV)) || 0;
      if (Number(base) !== rev) { var e = new Error('CONFLICT'); e.code = 'CONFLICT'; e.rev = rev; return Promise.reject(e); }
      if (body.length > 300000) { var e2 = new Error('TOO_BIG'); e2.code = 'TOO_BIG'; return Promise.reject(e2); }
      lsSet(LS_BODY, body); lsSet(LS_REV, String(rev + 1));
      return Promise.resolve({ rev: rev + 1 });
    }
  };

  /* v10 HideDeleted: a small list of deleted days, state.deleted = [{ id, uid, at }], so a day deleted here is not put back by another
     open planner window or device (the merge used to keep any day the other copy still had). A copy is "the deleted day" when it has the
     same date id and the same day uid, or (old days with no uid) it was last edited before the delete. A NEW day on the same date has a new
     uid and is never hit. The list is merged between copies and old entries are dropped after 120 days. */
  var TOMB_KEEP_MS = 120 * 86400000, TOMB_MAX = 300, TOMB_GRACE_MS = 10 * 60 * 1000;
  function tombKey(t) { return String(t.id) + '|' + (t.uid || '') + '|' + (t.at || 0); }
  function mergeTombs(a, b) {
    var seen = {}, out = [], now = Date.now();
    (Array.isArray(a) ? a : []).concat(Array.isArray(b) ? b : []).forEach(function (t) {
      if (!t || t.id == null || !(+t.at > 0) || now - t.at > TOMB_KEEP_MS) return;
      var k = tombKey(t); if (seen[k]) return; seen[k] = 1; out.push({ id: String(t.id), uid: t.uid ? String(t.uid) : '', at: +t.at });
    });
    out.sort(function (x, y) { return x.at - y.at; });
    return out.length > TOMB_MAX ? out.slice(out.length - TOMB_MAX) : out;
  }
  function isDead(d, id, tombs) {
    if (!d || !Array.isArray(tombs)) return false;
    for (var i = 0; i < tombs.length; i++) {
      var t = tombs[i]; if (!t || String(t.id) !== String(id)) continue;
      if (t.uid && d.uid) { if (String(t.uid) === String(d.uid)) return true; continue; }
      if ((+d.updatedAt || 0) <= (+t.at || 0) + TOMB_GRACE_MS) return true;
    }
    return false;
  }
  function dropDead(s) {
    if (!s || !s.days || !Array.isArray(s.deleted) || !s.deleted.length) return;
    Object.keys(s.days).forEach(function (k) { var d = s.days[k]; if (isDead(d, (d && d.id) || k, s.deleted)) delete s.days[k]; });
    if (s.current && !s.days[s.current]) s.current = Object.keys(s.days)[0] || null;
  }
  function tombsNew(mine, theirs) {
    var have = {}; (Array.isArray(theirs) ? theirs : []).forEach(function (t) { if (t) have[tombKey(t)] = 1; });
    return (Array.isArray(mine) ? mine : []).some(function (t) { return t && !have[tombKey(t)]; });
  }
  function empty() { return { v: 1, settings: {}, days: {}, current: null }; }
  var state = empty(), rev = 0, backend = SimGoogle, listeners = [];
  function emit(s) { listeners.forEach(function (f) { try { f(s); } catch (e) {} }); }

  function load() {
    return backend.get().then(function (r) {
      rev = r.rev;
      if (r.has) { try { state = JSON.parse(r.body); } catch (e) { state = empty(); } }
      if (!state.days) state.days = {};
      if (!state.settings) state.settings = {};
      dropDead(state);   // v10: a deleted day that an old window put back is not shown
      return state;
    });
  }
  /* Day-level merge: if another device saved since we loaded, keep the newer updatedAt per day. */
  function merge(theirs, mine) {
    var out = JSON.parse(JSON.stringify(theirs));
    Object.keys(mine.days).forEach(function (k) {
      var a = out.days[k], b = mine.days[k];
      if (!a || (b.updatedAt || 0) >= (a.updatedAt || 0)) out.days[k] = b;
    });
    Object.keys(theirs.days).forEach(function (k) { if (!mine.days[k] && mine._deleted && mine._deleted[k]) delete out.days[k]; });
    out.settings = mine.settings; out.current = mine.current;
    var tb = mergeTombs(theirs.deleted, mine.deleted); if (tb.length) out.deleted = tb; else delete out.deleted;   // v10
    dropDead(out);
    return out;
  }
  var queue = Promise.resolve();
  function save() {
    queue = queue.then(function () {
      var body = JSON.stringify(state);
      return backend.put(body, rev).then(function (r) { rev = r.rev; emit({ saved: true, rev: rev }); },
        function (err) {
          if (err.code !== 'CONFLICT') { emit({ error: err.code || 'ERROR' }); return; }
          var mine = state;
          return backend.get().then(function (r) {
            var theirs = r.has ? JSON.parse(r.body) : empty(); rev = r.rev;
            var merged = merge(theirs, mine); Object.keys(state).forEach(function (k) { delete state[k]; }); Object.keys(merged).forEach(function (k) { state[k] = merged[k]; }); delete state._deleted; // keep the same object so the UI's reference stays valid
            return backend.put(JSON.stringify(state), rev).then(function (w) { rev = w.rev; emit({ saved: true, rev: rev, merged: true }); });
          });
        });
    }).catch(function () { emit({ error: 'ERROR' }); });
    return queue;
  }

  function snapshot(s) {
    return JSON.stringify({ v: s.v, settings: s.settings, days: s.days, current: s.current });
  }
  /* Pull remote state and merge with local (same per-day updatedAt rule as a save conflict).
     Does not replace the in-memory object, so the UI keeps its reference. */
  function pull() {
    queue = queue.then(function () {
      return backend.get().then(function (r) {
        if (!r.has) return { pulled: false, unchanged: true, rev: r.rev };
        if (Number(r.rev) === Number(rev)) return { pulled: false, unchanged: true, rev: rev };
        var theirs;
        try { theirs = JSON.parse(r.body); } catch (e) { return { pulled: false, error: 'BAD_JSON' }; }
        if (!theirs.days) theirs.days = {};
        if (!theirs.settings) theirs.settings = {};
        var mine = state;
        var merged = merge(theirs, mine);
        var changed = snapshot(merged) !== snapshot(state);
        Object.keys(state).forEach(function (k) { delete state[k]; });
        Object.keys(merged).forEach(function (k) { state[k] = merged[k]; });
        delete state._deleted;
        rev = r.rev;
        var mineNewer = false;
        Object.keys(mine.days || {}).forEach(function (k) {
          var a = theirs.days[k], b = mine.days[k];
          if (!a || (b.updatedAt || 0) > (a.updatedAt || 0)) mineNewer = true;
        });
        if (mine._deleted && Object.keys(mine._deleted).length) mineNewer = true;
        if (tombsNew(mine.deleted, theirs.deleted)) mineNewer = true;   // v10: our deleted days must reach the other copy
        Object.keys(theirs.days || {}).forEach(function (k) { if (!state.days[k]) mineNewer = true; });   // v10: a day the other copy still has but we dropped (deleted) is removed there too
        if (mineNewer) {
          return backend.put(JSON.stringify(state), rev).then(function (w) {
            rev = w.rev;
            emit({ saved: true, pulled: true, rev: rev, merged: true });
            return { pulled: true, merged: true, pushed: true, rev: rev };
          }, function (err) {
            if (err && err.code === 'CONFLICT') {
              emit({ pulled: true, rev: rev, merged: true, conflict: true });
              return { pulled: true, merged: true, conflict: true, rev: rev };
            }
            emit({ error: (err && err.code) || 'ERROR' });
            return { pulled: false, error: err && err.code };
          });
        }
        if (changed) emit({ pulled: true, rev: rev, merged: false });
        return { pulled: changed, unchanged: !changed, rev: rev };
      });
    }).catch(function () { emit({ error: 'ERROR' }); });
    return queue;
  }
  root.DDPStore = {
    use: function (b) { backend = b; }, backend: function () { return backend; },
    load: load, save: save, pull: pull, state: function () { return state; }, rev: function () { return rev; },
    onChange: function (f) { listeners.push(f); },
    reset: function () { try { root.localStorage.removeItem(LS_BODY); root.localStorage.removeItem(LS_REV); } catch (e) {} mem = {}; state = empty(); rev = 0; },
    SimGoogle: SimGoogle
  };
})(window);
