/* Small helpers every page uses. */
(function (root) {
  'use strict';

  /* Builds an element. Text always goes in as text, so names and titles from outside can't inject anything. */
  function h(tag, props, ...kids) {
    const [name, ...classes] = tag.split('.');
    const el = document.createElement(name);
    if (classes.length) el.className = classes.join(' ');
    for (const [k, v] of Object.entries(props || {})) {
      if (k.startsWith('on')) el[k] = v; else if (v !== undefined && v !== null) el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false).map(k => k.nodeType ? k : String(k)));
    return el;
  }
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  // Lets the browser drop accents when a look puts Greek titles in capitals.
  const lang = t => /[\u0370-\u03ff]/.test(t) ? 'el' : null;

  /* Everything is kept in this browser only. */
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('earfight.' + k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('earfight.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem('earfight.' + k); } catch (e) {} },
  };

  const hideBroken = function () { this.style.visibility = 'hidden'; };
  const img = src => h('img', { src, alt: '', loading: 'lazy', onerror: hideBroken });

  const LOOKS = { inks: 'Two inks', teletext: 'Teletext', poster: 'Fight poster', sleeve: 'Jazz sleeve' };

  /* One song's side of the screen: its record, its number, its name and its votes. */
  function corner(side, cover, title, artist, votes, video) {
    return h('div.in', {},
      h('div.record' + (video ? '.has-video' : ''), {}, h('div.disc', {}, h('i')), h('div.cover' + (video ? '.video' : ''), {}, cover)),
      h('div.num', { 'aria-hidden': 'true' }, h('small', {}, 'Type'), side + 1),
      h('div.words', {}, h('h2' + (title.length > 22 ? '.long' : ''), { lang: lang(title) }, title), h('p.artist', {}, artist)),
      h('div.tally', {}, h('ul.wall', { 'aria-hidden': 'true' }), h('p.votes', {}, votes)));
  }

  /* A round of the game at any size, drawn with the real game's styles. */
  function round(look, songs, votes) {
    const half = side => h('div.half.' + (side ? 'green' : 'pink'), {}, corner(side, img(songs[side].cover), songs[side].title, songs[side].artist,
      [votes[side], h('small', {}, votes[side] === 1 ? 'vote' : 'votes')]));
    const el = h('div.round-demo', { 'data-look': look }, h('div.ring', {}, half(0), half(1)));
    el.firstChild.style.setProperty('--split', splitFor(votes) + '%');
    return el;
  }
  /* The line between the songs is the vote count. A few phantom votes keep the first one from slamming it across. */
  function splitFor(t) { return Math.min(66, Math.max(34, 100 * (t[0] + 2) / (t[0] + t[1] + 4))); }

  /* A ready-made lineup as a record-crate tile. */
  function tile(l, href, onclick) {
    return h(href ? 'a.tile' : 'button.tile', href ? { href } : { type: 'button', onclick },
      h('span.sleeves', {}, l.covers.map(c => img(`https://cdn-images.dzcdn.net/images/cover/${c}/250x250-000000-80-0-0.jpg`))),
      h('b', {}, l.name), h('small', {}, l.who.join(', ')));
  }

  /* One song preview at a time, for the listen buttons. */
  const audio = new Audio();
  let current = null;
  function stopListening() { audio.pause(); if (current) { current.textContent = current.dataset.idle; current = null; } }
  async function listen(btn, song) {
    const same = current === btn;
    stopListening();
    if (same) return;
    btn.dataset.idle = btn.textContent;
    current = btn; btn.textContent = 'Stop';
    try {
      const url = await root.Sources.freshPreview(song.id);
      if (current !== btn) return;
      audio.src = url; audio.volume = 0.6;
      audio.onended = stopListening;
      await audio.play();
    } catch (e) { if (current === btn) { stopListening(); btn.textContent = 'No sound'; } }
  }

  root.UI = { h, plural, lang, store, img, LOOKS, corner, round, splitFor, tile, listen, stopListening };
})(window);
