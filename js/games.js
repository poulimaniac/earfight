/* My games: saved lineups and past results, all from this browser. */
(function () {
  'use strict';
  const { h, plural, store, img } = UI;
  const $ = s => document.querySelector(s);
  const keyOf = s => s.src + s.id;
  const link = songs => 'play.html#lineup=' + songs.map(keyOf).join(',');

  function draw() {
    const saved = store.get('saved') || [], past = store.get('past') || [];
    $('#saved').replaceChildren(...(saved.length ? saved.map((l, i) => h('li', {},
      h('span.sleeves', {}, l.songs.slice(0, 4).map(s => img(s.cover))),
      h('div', {}, h('b', {}, l.name), h('small', {}, plural(l.songs.length, 'song'))),
      h('a.btn', { href: 'play.html#saved=' + l.id }, 'Play'),
      h('button.link', { type: 'button', 'aria-label': `Delete ${l.name}`, onclick() {
        if (!confirm(`Delete the lineup "${l.name}"?`)) return;
        saved.splice(i, 1); store.set('saved', saved); draw();
      } }, 'Delete')))
      : [h('li.none', {}, 'Nothing saved yet. When you build a lineup you like, give it a name and press Save.')]));
    $('#past').replaceChildren(...(past.length ? past.map(g => h('li', {},
      img(g.winner.cover),
      h('div', {}, h('b', {}, g.winner.title), h('small', {}, `${g.winner.artist}. Beat ${plural(g.songs.length - 1, 'other song')} on `,
        new Date(g.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }), '.'),
        g.top.length ? h('small', {}, 'Best ears: ', g.top.map(e => `${e.name} (${e.points})`).join(', ')) : null),
      h('a.btn.plain', { href: link(g.songs) }, 'Play again')))
      : [h('li.none', {}, 'No finished games yet. Winners and the best ears in chat are kept here.')]));
    $('#forget').hidden = !past.length;
  }
  $('#forget').onclick = () => { if (confirm('Delete all past results?')) { store.del('past'); draw(); } };
  draw();
})();
