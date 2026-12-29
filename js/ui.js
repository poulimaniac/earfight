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

  /* A ready-made lineup as a record-crate tile. */
  function tile(l, href, onclick) {
    return h(href ? 'a.tile' : 'button.tile', href ? { href } : { type: 'button', onclick },
      h('span.sleeves', {}, l.covers.map(c => img(`https://cdn-images.dzcdn.net/images/cover/${c}/250x250-000000-80-0-0.jpg`))),
      h('b', {}, l.name), h('small', {}, l.who.join(', ')));
  }

  const icon = d => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 256 256'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = `<path d="${d}"/>`;
    return s;
  };

  /* One volume for the whole site. Every page has the slider, and moving one moves them all. */
  // Icons: Phosphor, MIT licence, copyright (c) 2023 Phosphor Icons
  const LOUD = 'M160,32.25V223.69a8.29,8.29,0,0,1-3.91,7.18,8,8,0,0,1-9-.56l-65.57-51A4,4,0,0,1,80,176.16V79.84a4,4,0,0,1,1.55-3.15l65.57-51a8,8,0,0,1,10,.16A8.27,8.27,0,0,1,160,32.25ZM60,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H60a4,4,0,0,0,4-4V84A4,4,0,0,0,60,80Zm126.77,20.84a8,8,0,0,0-.72,11.3,24,24,0,0,1,0,31.72,8,8,0,1,0,12,10.58,40,40,0,0,0,0-52.88A8,8,0,0,0,186.74,100.84Zm40.89-26.17a8,8,0,1,0-11.92,10.66,64,64,0,0,1,0,85.34,8,8,0,1,0,11.92,10.66,80,80,0,0,0,0-106.66Z',
    MUTE = 'M245.66,146.34a8,8,0,0,1-11.32,11.32L216,139.31l-18.34,18.35a8,8,0,0,1-11.32-11.32L204.69,128l-18.35-18.34a8,8,0,0,1,11.32-11.32L216,116.69l18.34-18.35a8,8,0,0,1,11.32,11.32L227.31,128ZM60,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H60a4,4,0,0,0,4-4V84A4,4,0,0,0,60,80Zm97.15-54.15a8,8,0,0,0-10-.16l-65.57,51A4,4,0,0,0,80,79.84v96.32a4,4,0,0,0,1.55,3.15l65.57,51a8,8,0,0,0,9,.56,8.29,8.29,0,0,0,3.91-7.18V32.25A8.27,8.27,0,0,0,157.12,25.85Z';
  const heard = [], sliders = [];
  const kept = () => { const v = (store.get('settings') || {}).volume; return typeof v === 'number' ? v : 70; };
  let level = kept(), before = level || 70; // what unmuting goes back to
  function tell() {
    for (const f of heard) f(level);
    for (const f of sliders) f();
  }
  const volume = {
    get: () => level,
    set(v) { level = v; store.set('settings', { ...store.get('settings'), volume: v }); tell(); },
    mute() { if (level) { before = level; volume.set(0); } else volume.set(before); },
    listen(f) { heard.push(f); f(level); },
  };
  function volumeControl() {
    const b = h('button.mute', { type: 'button', onclick: volume.mute });
    const s = h('input', { type: 'range', min: 0, max: 100, 'aria-label': 'Volume', oninput: e => volume.set(+e.target.value), onchange: e => e.target.blur() });
    const draw = () => {
      b.replaceChildren(icon(level ? LOUD : MUTE));
      b.setAttribute('aria-label', level ? 'Mute' : 'Unmute'); b.title = (level ? 'Mute' : 'Unmute') + ' (M)';
      s.value = level; s.style.setProperty('--at', level + '%');
    };
    sliders.push(draw); draw();
    return h('span.vol', {}, b, s);
  }
  addEventListener('storage', e => { if (e.key === 'earfight.settings' && kept() !== level) { level = kept(); tell(); } }); // moved in another tab
  addEventListener('keydown', e => {
    if (e.code !== 'KeyM' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.target.type === 'range') volume.mute();
  });
  const nav = document.querySelector('.site-nav');
  if (nav) (nav.querySelector('nav') || nav.lastElementChild).after(volumeControl());

  /* One song preview at a time, for the listen buttons. */
  const audio = new Audio();
  volume.listen(v => { audio.volume = v / 100; });
  let current = null;
  const word = t => document.documentElement.lang === 'el' ? root.T(t) : t; // the page viewers use can be in Greek
  function stopListening() { audio.pause(); if (current) { current.textContent = current.dataset.idle; current = null; } }
  async function listen(btn, song) {
    const same = current === btn;
    stopListening();
    if (same) return;
    btn.dataset.idle = btn.textContent;
    current = btn; btn.textContent = word('Stop');
    try {
      const url = await root.Sources.freshPreview(song.id);
      if (current !== btn) return;
      audio.src = url;
      audio.onended = stopListening;
      await audio.play();
    } catch (e) { if (current === btn) { stopListening(); btn.textContent = word('No sound'); } }
  }

  root.UI = { h, plural, lang, store, img, tile, icon, volume, volumeControl, listen, stopListening };
})(window);
