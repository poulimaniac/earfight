(function () {
  'use strict';
  const { h, tile } = UI;
  const groups = [...new Set(LINEUPS.map(l => l.group))];
  document.querySelector('#crates').replaceChildren(...groups.map(g => h('section', {}, h('h2', {}, g),
    h('div.tiles', {}, LINEUPS.filter(l => l.group === g).map(l => tile(l, 'play.html#playlist=' + l.id))))));
})();
