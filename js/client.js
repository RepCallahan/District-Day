/* Trello Power-Up connector. Trello loads index.html in a hidden iframe.
   No Trello API key or token is used or requested. */
(function () {
  if (typeof TrelloPowerUp === 'undefined') return;
  var ICON = './img/icon-192.png';
  TrelloPowerUp.initialize({
    'board-buttons': function (t) {
      return [{
        icon: ICON,
        text: 'District Day',
        condition: 'edit',
        callback: function (t2) {
          return t2.modal({
            url: './planner.html',
            fullscreen: true,
            title: 'District Day Planner'
          });
        }
      }];
    },
    'show-settings': function (t) {
      return t.popup({
        title: 'District Day settings',
        url: './settings.html',
        height: 280
      });
    }
  });
})();
