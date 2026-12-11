/* Office Hub phone app settings. No keys, tokens, or passwords belong in this file.
   v8: OFFICE_URL is the office's Apps Script web app link (Deploy > Manage deployments > Web app URL, ends in /exec).
   It is not a password: every request still needs a pairing code, a PIN or Face ID. With it filled in, staff type
   only their pairing code. A phone that was already set up keeps the link it saved.
   v24 CFRoute: CF_URL is the Office Hub's new Cloudflare link. The app uses it only after the office's own answers say
   "route: reads/live"; until then (and if it cannot be reached) everything goes to OFFICE_URL exactly as before. */
window.OHP_CONFIG = {
  VERSION: '27.0.0',
  OFFICE_URL: 'https://script.google.com/macros/s/AKfycbxSthFvNWw1clV3AuNNsz5hanqLs92ramgXwQsG9tfKDBylUPdqLhPX2wz-TiEJ0hmWbw/exec',
  CF_URL: 'https://callahan-office.calvin-callahan.workers.dev',   // v26: the Worker's new name (Callahan Office); was https://office-hub-api.calvin-callahan.workers.dev   // v24: the new Cloudflare link (used only when the office says so; not a password)
  STORE: 'officehub.phone.',
  MAP_STYLE: 'https://tiles.openfreemap.org/styles/liberty',
  ROUTER: 'https://router.project-osrm.org/route/v1/driving/',
  REFRESH_MS: 45000,      // older office script (no "changed since" stamp)
  POLL_MS: 15000          // v6: quick "anything new?" check while the app is on screen
};
