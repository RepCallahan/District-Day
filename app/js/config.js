/* Office Hub phone app settings. No keys, tokens, or passwords belong in this file.
   OFFICE_URL may stay empty: the first pairing link from the office fills it in on each phone. */
window.OHP_CONFIG = {
  VERSION: '6.0.0',
  OFFICE_URL: '',
  STORE: 'officehub.phone.',
  MAP_STYLE: 'https://tiles.openfreemap.org/styles/liberty',
  ROUTER: 'https://router.project-osrm.org/route/v1/driving/',
  REFRESH_MS: 45000,      // older office script (no "changed since" stamp)
  POLL_MS: 15000          // v6: quick "anything new?" check while the app is on screen
};
