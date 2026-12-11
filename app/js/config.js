/* Office Hub phone app settings. No keys, tokens, or passwords belong in this file.
   v28 CallahanOffice: every request goes to the Callahan Office server (CF_URL); OFFICE_URL is the same address
   (kept for older code). It is not a password: every request still needs a pairing code, a PIN or Face ID. */
window.OHP_CONFIG = {
  VERSION: '28.0.0',
  OFFICE_URL: 'https://callahan-office.calvin-callahan.workers.dev',   // v28: the Callahan Office server (the only address)
  CF_URL: 'https://callahan-office.calvin-callahan.workers.dev',   // v28: the Callahan Office server
  STORE: 'officehub.phone.',
  MAP_STYLE: 'https://tiles.openfreemap.org/styles/liberty',
  ROUTER: 'https://router.project-osrm.org/route/v1/driving/',
  REFRESH_MS: 45000,      // older office script (no "changed since" stamp)
  POLL_MS: 15000          // v6: quick "anything new?" check while the app is on screen
};
