/* The boxing ring as page elements: score bars, crowd, two album covers with gloves on. fighters.js moves them.
   The front page and the game use the same one. */
(function (root) {
  'use strict';
  const { h, lang } = root.UI;

  /* solo: one boxer and no score, for the winner. tap: 1 and 2 are buttons, for the front page. */
  function build(scene, { solo, tap } = {}) {
    const sides = solo ? [0] : [0, 1];
    const fighter = side => h('div.fighter', { 'data-side': side }, h('div.body', {}, h('div.disc', {}, h('i')), h('div.cover')));
    const plate = side => h('section.plate', { 'data-side': side },
      h('div.life', {}, h('i'), h('p.votes', {}, h('b', {}, '0'), h('small', {}, 'votes'))),
      h('h2'), h('p.artist'));
    const call = side => h(tap ? 'button.call' : 'p.call', { 'data-side': side, type: tap ? 'button' : null }, h('small', {}, tap ? 'Vote' : 'Type'), h('b', {}, side + 1));
    scene.classList.add('scene');
    if (solo) scene.classList.add('solo');
    scene.replaceChildren(
      h('div.crowd', { 'aria-hidden': 'true' }),
      h('div.ropes', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('b'), h('b')),
      h('div.mat', { 'aria-hidden': 'true' }, h('img', { src: 'img/mark.svg', alt: '' })),
      h('div.ground'),
      ...sides.map(fighter),
      ...(solo ? [] : [
        h('div.apron', {}, call(0), h('p.says', { role: 'status' }), call(1)),
        h('div.hud', {}, plate(0), h('div.mid', {}, h('div.clock', { hidden: '' }), h('b.round')), plate(1)),
        h('div.card', { role: 'status' }), h('div.shouts', { 'aria-hidden': 'true' })]));
    if (!solo) scene.querySelectorAll('.fighter')[1].after(h('div.names', { 'aria-hidden': 'true' }));
    const $ = s => scene.querySelector(s);
    const fight = root.Fighters.on(scene);
    const st = {
      el: scene, fight, $,
      side: (i, s) => scene.querySelector(`[data-side="${i}"]${s ? ' ' + s : ''}`),
      fighter: i => $(`.fighter[data-side="${i}"]`),
      plate: i => $(`.plate[data-side="${i}"]`),

      /* One corner: what the boxer wears and what its plate says */
      dress(i, cover, title, artist, video) {
        const f = st.fighter(i);
        f.className = 'fighter' + (video ? ' wide' : '');
        f.querySelector('.cover').replaceChildren(...(cover ? [cover] : []));
        if (solo) return f.querySelector('.cover');
        const t = st.plate(i).querySelector('h2');
        t.textContent = title;
        t.className = title.length > 22 ? 'long' : '';
        if (lang(title)) t.lang = lang(title); else t.removeAttribute('lang');
        st.plate(i).querySelector('.artist').replaceChildren(...[].concat(artist).filter(Boolean));
        return f.querySelector('.cover');
      },
      /* Whoever is behind loses energy. A few phantom votes keep the first one from emptying a bar. */
      score(t, word, secret) {
        const top = Math.max(...t);
        for (const i of sides) {
          const p = st.plate(i), n = p.querySelector('.votes b'), now = secret ? '?' : String(t[i]);
          p.querySelector('.life i').style.scale = `${secret ? 1 : (t[i] + 3) / (top + 3)} 1`;
          if (n.textContent !== now) {
            n.textContent = now;
            if (t[i]) { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
          }
          p.querySelector('small').textContent = word || (t[i] === 1 && !secret ? 'vote' : 'votes');
        }
        fight.lead = secret || !top ? 0 : (t[0] - t[1]) / (t[0] + t[1] + 6);
      },
      shout(text, big) {
        const el = h('p' + (big ? '.big' : '') + (text.length > 12 ? '.long' : ''), {}, text);
        if (big) $('.shouts').replaceChildren(el); else $('.shouts').append(el);
        setTimeout(() => el.remove(), big ? 2000 : 1500);
      },
      /* Every voter takes a seat on the side they voted for. lists: two arrays of { uid, name, allin } */
      seat(lists) {
        const box = $('.crowd'), here = new Map([...box.children].map(e => [e.dataset.k, e]));
        lists.forEach((list, side) => {
          const taken = new Set([...here.values()].filter(e => +e.dataset.of === side).map(e => +e.dataset.n));
          for (const v of list) {
            const k = side + v.uid, old = here.get(k);
            if (old) { here.delete(k); old.classList.toggle('loud', !!v.allin); continue; }
            let n = 0; while (taken.has(n)) n++;
            taken.add(n);
            if (n >= 48) continue;
            // Rows fill from the middle outwards: four long ones, or eight short ones on an upright screen
            const tall = scene.clientHeight > scene.clientWidth, rows = tall ? 8 : 4, row = tall ? n * 3 % 8 : [1, 3, 0, 2][n % 4];
            const x = 49 - (Math.floor(n / rows) + 0.5 + (row % 2) * 0.5) * (tall ? 7.6 : 3.75);
            const el = h('span.fan' + (v.allin ? '.loud' : ''), { 'data-k': k, 'data-of': side, 'data-n': n,
              style: `--x:${(side ? 100 - x : x).toFixed(1)};--row:${row};--late:-${(n * 37 % 100) / 100}s` }, h('i'));
            const tags = $('.names').childElementCount;
            if (tags < 6 || v.allin || v.me) { const t = h('u' + (v.me ? '.me' : ''), {}, v.name); t.style.cssText = el.style.cssText; $('.names').append(t); setTimeout(() => t.remove(), v.me ? 4000 : 1700); }
            box.append(el);
          }
        });
        here.forEach(e => e.remove());
      },
      announce(small, title, text, secs) {
        const el = h('div', { style: `--for: ${secs}s` }, h('small', {}, small), h('h2', {}, title), text && h('p', {}, text));
        $('.card').replaceChildren(el);
        setTimeout(() => el.remove(), secs * 1000);
      },
      clear() { $('.shouts').replaceChildren(); $('.card').replaceChildren(); $('.crowd').replaceChildren(); $('.names').replaceChildren(); },
    };
    return st;
  }
  root.Stage = { build };
})(window);
