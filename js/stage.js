/* A battle on the stage: the words around the balance, and one place to tell world.js what is going on.
   The front page, the game and the final screen use the same one. */
(function (root) {
  'use strict';
  const { h, lang } = root.UI;

  /* solo: the winner on the stand. tap: 1 and 2 are buttons, for the front page. */
  function build(scene, { solo, tap } = {}) {
    const w = root.World.get(), sides = [0, 1];
    const call = side => h(tap ? 'button.call' : 'p.call', { 'data-side': side, type: tap ? 'button' : null }, h('small', {}, tap ? 'Vote' : root.T('Type')), h('b', {}, side + 1));
    scene.classList.add('scene');
    scene.replaceChildren(...(solo ? [] : [h('b.round'), h('div.calls', {}, call(0), h('p.says', { role: 'status' }), call(1)),
      h('div.card', { role: 'status' }), h('div.shouts', { 'aria-hidden': 'true' })]));
    w.mount(scene);
    w.view(solo ? 'final' : tap ? 'demo' : 'game', true);
    const $ = s => scene.querySelector(s);
    const st = {
      el: scene, $, world: w,
      fighter: i => solo ? w.champ : w.screens[i],
      plate: i => w.plates[i],

      /* One side: what is on the screen and what the sign says */
      dress(i, cover, title, artist, video) {
        const f = st.fighter(i);
        f.classList.remove('playing', 'out');
        w.wide(solo ? 2 : i, video);
        f.querySelector('.cover').replaceChildren(...(cover ? [cover] : []));
        if (solo) return f.querySelector('.cover');
        const t = st.plate(i).querySelector('h2');
        t.textContent = title;
        t.className = title.length > 30 ? 'longer' : title.length > 16 ? 'long' : '';
        if (lang(title)) t.lang = lang(title); else t.removeAttribute('lang');
        st.plate(i).querySelector('.artist').replaceChildren(...[].concat(artist).filter(Boolean));
        return f.querySelector('.cover');
      },
      score(t, word, secret) {
        if (!tap) for (const el of scene.querySelectorAll('.call small')) el.textContent = root.T('Type');
        for (const i of sides) {
          const p = st.plate(i), n = p.querySelector('.votes b'), now = secret ? '?' : String(t[i]);
          if (n.textContent !== now) {
            n.textContent = now;
            if (t[i]) { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
          }
          p.querySelector('small').textContent = word;
        }
        w.lead = secret || !Math.max(...t) ? 0 : (t[0] - t[1]) / (t[0] + t[1] + 6);
      },
      shout(text, big) {
        const el = h('p' + (big ? '.big' : '') + (text.length > 12 ? '.long' : ''), {}, text);
        if (big) $('.shouts').replaceChildren(el); else $('.shouts').append(el);
        setTimeout(() => el.remove(), big ? 2000 : 1500);
      },
      announce(small, title, text, secs) {
        const el = h('div', { style: `--for: ${secs}s` }, h('small', {}, small), h('h2', {}, title), text && h('p', {}, text));
        $('.card').replaceChildren(el);
        setTimeout(() => el.remove(), secs * 1000);
      },
      clear() { $('.shouts').replaceChildren(); $('.card').replaceChildren(); },
    };
    return st;
  }
  root.Stage = { build };
})(window);
