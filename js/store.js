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
    name: 'Google storage (simulated in this browser)',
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

  function empty() { return { v: 1, settings: {}, days: {}, current: null }; }
  var state = empty(), rev = 0, backend = SimGoogle, listeners = [];
  function emit(s) { listeners.forEach(function (f) { try { f(s); } catch (e) {} }); }

  function load() {
    return backend.get().then(function (r) {
      rev = r.rev;
      if (r.has) { try { state = JSON.parse(r.body); } catch (e) { state = empty(); } }
      if (!state.days) state.days = {};
      if (!state.settings) state.settings = {};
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
  root.DDPStore = {
    use: function (b) { backend = b; }, backend: function () { return backend; },
    load: load, save: save, state: function () { return state; }, rev: function () { return rev; },
    onChange: function (f) { listeners.push(f); },
    reset: function () { try { root.localStorage.removeItem(LS_BODY); root.localStorage.removeItem(LS_REV); } catch (e) {} mem = {}; state = empty(); rev = 0; },
    SimGoogle: SimGoogle
  };
})(window);
