/* Office Hub phone app settings. No keys, tokens, or passwords belong in this file.
   v8: OFFICE_URL is the office's Apps Script web app link (Deploy > Manage deployments > Web app URL, ends in /exec).
   It is not a password: every request still needs a pairing code, a PIN or Face ID. With it filled in, staff type
   only their pairing code. A phone that was already set up keeps the link it saved. */
window.OHP_CONFIG = {
  VERSION: '15.0.0',
  OFFICE_URL: 'https://script.google.com/macros/s/AKfycbxSthFvNWw1clV3AuNNsz5hanqLs92ramgXwQsG9tfKDBylUPdqLhPX2wz-TiEJ0hmWbw/exec',
  STORE: 'officehub.phone.',
  MAP_STYLE: 'https://tiles.openfreemap.org/styles/liberty',
  ROUTER: 'https://router.project-osrm.org/route/v1/driving/',
  REFRESH_MS: 45000,      // older office script (no "changed since" stamp)
  POLL_MS: 15000          // v6: quick "anything new?" check while the app is on screen
};
