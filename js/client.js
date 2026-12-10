/* Trello Power-Up connector. Trello loads index.html in a hidden iframe.
   No Trello API key or token is used or requested.
   Board-button icons use the same absolute-URL pattern as Office Hub. */
(function () {
  if (typeof TrelloPowerUp === 'undefined') return;
  var ASSET_VERSION = '13';   // v13 CFRoute
  function baseUrl() {
    if (typeof window === 'undefined' || !window.location) return '';
    var path = (window.location.pathname || '/').split('?')[0].replace(/[^\/]*\.html$/i, '');
    if (path.charAt(path.length - 1) !== '/') path += '/';
    return window.location.origin + path;
  }
  function assetUrl(rel) { return baseUrl() + rel + '?v=' + ASSET_VERSION; }
  function iconUrl() { return { dark: assetUrl('img/icon-dark.svg'), light: assetUrl('img/icon-light.svg') }; }
  TrelloPowerUp.initialize({
    'board-buttons': function (t) {
      return [{
        icon: iconUrl(),
        text: 'District Day',
        condition: 'edit',
        callback: function (t2) {
          return t2.modal({
            url: './planner.html?v=' + ASSET_VERSION,
            fullscreen: true,
            title: 'District Day Planner'
          });
        }
      }];
    },
    'show-settings': function (t) {
      return t.popup({
        title: 'District Day settings',
        url: './settings.html?v=' + ASSET_VERSION,
        height: 280
      });
    }
  });
})();
