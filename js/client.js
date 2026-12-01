/* Trello Power-Up connector. Trello loads index.html in a hidden iframe.
   No Trello API key or token is used or requested. */
(function () {
  if (typeof TrelloPowerUp === 'undefined') return;
  var ICON = {
    light: './img/icon.svg?v=3',
    dark: './img/icon-light.svg?v=3'
  };
  TrelloPowerUp.initialize({
    'board-buttons': function (t) {
      return [{
        icon: ICON,
        text: 'District Day',
        condition: 'edit',
        callback: function (t2) {
          return t2.modal({
            url: './planner.html?v=3',
            fullscreen: true,
            title: 'District Day Planner'
          });
        }
      }];
    },
    'show-settings': function (t) {
      return t.popup({
        title: 'District Day settings',
        url: './settings.html?v=3',
        height: 280
      });
    }
  });
})();
