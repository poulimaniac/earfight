/* The boxing ring as page elements: the score and two album covers with gloves on. fighters.js moves them.
   The front page and the game use the same one. */
(function (root) {
  'use strict';
  const { h, lang } = root.UI;

  /* solo: one boxer and no score, for the winner. tap: 1 and 2 are buttons, for the front page. */
  function build(scene, { solo, tap } = {}) {
    const sides = solo ? [0] : [0, 1];
    const fighter = side => h('div.fighter', { 'data-side': side }, h('div.body', {}, h('div.disc', {}, h('i')), h('div.cover')));
    const plate = side => h('section.plate', { 'data-side': side },
      h('p.votes', {}, h('b', {}, '0'), h('small')),
      h('h2'), h('p.artist'));
    const call = side => h(tap ? 'button.call' : 'p.call', { 'data-side': side, type: tap ? 'button' : null }, h('small', {}, tap ? 'Vote' : 'Type'), h('b', {}, side + 1));
    scene.classList.add('scene');
    if (solo) scene.classList.add('solo');
    scene.replaceChildren(
      h('div.ropes', { 'aria-hidden': 'true' }, h('i'), h('i')),
      h('div.mat', { 'aria-hidden': 'true' }),
      h('div.ground'),
      ...sides.map(fighter),
      ...(solo ? [] : [
        h('div.apron', {}, call(0), h('p.says', { role: 'status' }), call(1)),
        h('div.hud', {}, plate(0), h('div.mid', {}, h('div.clock', { hidden: '' }), h('b.round')), plate(1)),
        h('div.card', { role: 'status' }), h('div.shouts', { 'aria-hidden': 'true' })]));
    if (!solo) scene.querySelectorAll('.fighter')[1].after(h('div.names', { 'aria-hidden': 'true' }));
    const $ = s => scene.querySelector(s);
    const fight = root.Fighters.on(scene);
    let seen = new Set();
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
      score(t, word, secret) {
        const top = Math.max(...t);
        for (const i of sides) {
          const p = st.plate(i), n = p.querySelector('.votes b'), now = secret ? '?' : String(t[i]);
          if (n.textContent !== now) {
            n.textContent = now;
            if (t[i]) { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
          }
          p.querySelector('small').textContent = word;
        }
        fight.lead = secret || !top ? 0 : (t[0] - t[1]) / (t[0] + t[1] + 6);
      },
      shout(text, big) {
        const el = h('p' + (big ? '.big' : '') + (text.length > 12 ? '.long' : ''), {}, text);
        if (big) $('.shouts').replaceChildren(el); else $('.shouts').append(el);
        setTimeout(() => el.remove(), big ? 2000 : 1500);
      },
      /* A new voter's name pops up over their boxer, one at a time on each side. lists: two arrays of { uid, name, allin } */
      name(lists) {
        const now = new Set();
        lists.forEach((list, side) => {
          for (const v of list) {
            const k = side + v.uid;
            now.add(k);
            if (seen.has(k)) continue;
            const old = $(`.names [data-side="${side}"]`);
            if (old && !v.allin && !v.me) continue;
            if (old) old.remove();
            const t = h('u' + (v.me ? '.me' : ''), { 'data-side': side }, v.name);
            $('.names').append(t);
            setTimeout(() => t.remove(), 1300);
          }
        });
        seen = now;
      },
      announce(small, title, text, secs) {
        const el = h('div', { style: `--for: ${secs}s` }, h('small', {}, small), h('h2', {}, title), text && h('p', {}, text));
        $('.card').replaceChildren(el);
        setTimeout(() => el.remove(), secs * 1000);
      },
      clear() { $('.shouts').replaceChildren(); $('.card').replaceChildren(); $('.names').replaceChildren(); seen = new Set(); },
    };
    return st;
  }
  root.Stage = { build };
})(window);
