/* The front page. A pretend chat fights a round, and the visitor can join in. */
(function () {
  'use strict';
  const { h, img, round, LOOKS } = UI;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  // Links shared before the site had pages pointed here.
  if (/^#lineup=/.test(location.hash)) location.replace('play.html' + location.hash);

  $('#go-form').onsubmit = e => {
    e.preventDefault();
    const raw = $('#channel').value;
    const ch = raw.trim() ? Chat.cleanChannel(raw) : '';
    if (ch === null) { $('#go-hint').textContent = 'That isn\'t a Twitch channel name.'; return; }
    location.href = 'play.html' + (ch ? '#channel=' + ch : '');
  };

  /* ---------- The round ---------- */
  const LENGTH = 30;
  const duel = $('.duel'), corners = $$('.corner'), ticker = $('.ticker'), says = $('#demo-says');
  const part = (side, s) => corners[side].querySelector(s);
  let pair = 0, songs, votes, mine, left, lean, waiting, pause = 0;

  /* Hearing a song slides the record out and sets it turning. */
  const audio = new Audio();
  let playing = -1;
  function hush() {
    audio.pause();
    playing = -1;
    corners.forEach((c, i) => { c.classList.remove('playing'); part(i, '.sleeve span').textContent = 'Hear it'; });
  }
  async function hear(side) {
    if (left <= 0) return;
    const same = playing === side;
    hush();
    if (same) return;
    playing = side;
    const song = songs[side], label = part(side, '.sleeve span');
    label.textContent = 'Stop';
    corners[side].classList.add('playing');
    try {
      const url = await Sources.freshPreview(song.id);
      if (playing !== side || songs[side] !== song) return;
      audio.src = url; audio.volume = 0.6;
      await audio.play();
    } catch (e) { if (playing === side && songs[side] === song) { hush(); label.textContent = 'No sound'; } }
  }
  audio.onended = hush;

  function begin() {
    hush();
    songs = [DEMO[pair * 2], DEMO[pair * 2 + 1]];
    pair = (pair + 1) % (DEMO.length / 2);
    votes = [0, 0]; mine = null; left = LENGTH; lean = 0.32 + Math.random() * 0.36;
    waiting = Game.shuffle(Chat.NAMES, Math.random);
    corners.forEach((c, i) => {
      c.classList.add('fresh');
      c.classList.remove('out');
      const cover = part(i, '.sleeve img');
      cover.style.visibility = '';
      cover.onerror = () => { cover.style.visibility = 'hidden'; };
      cover.src = songs[i].cover;
      part(i, '.sleeve').setAttribute('aria-label', `Hear ${songs[i].title}`);
      part(i, '.vote').setAttribute('aria-label', `Vote ${i + 1}, ${songs[i].title} by ${songs[i].artist}`);
      part(i, '.song-name b').textContent = songs[i].title;
      part(i, '.song-name small').textContent = songs[i].artist;
      part(i, '.fans').replaceChildren();
    });
    void duel.offsetWidth; // so the records start above the frame before they drop in
    corners.forEach(c => c.classList.remove('fresh'));
    says.textContent = 'Press 1 or 2, or tap a side to vote. The other voters are pretend.';
    ticker.textContent = left;
    draw();
  }
  function draw() {
    corners.forEach((c, i) => {
      part(i, '.count b').textContent = votes[i];
      part(i, '.count span').textContent = votes[i] === 1 ? 'vote' : 'votes';
    });
    const split = Math.min(58, Math.max(42, 100 * (votes[0] + 4) / (votes[0] + votes[1] + 8)));
    duel.style.setProperty('--split', split + '%');
  }
  function punch(side) {
    if (arena) return arena.punch(side);
    const g = document.querySelector(`.glove[data-side="${side}"]`);
    g.classList.remove('hit');
    void g.getBoundingClientRect(); // lets the same punch start over
    g.classList.add('hit');
  }
  function cast(side, name) {
    punch(side);
    votes[side]++;
    part(side, '.fans').prepend(h('span' + (name === 'you' ? '.you' : ''), {}, name));
    draw();
  }
  function vote(side) {
    if (left <= 0 || mine !== null) return;
        mine = side;
    cast(side, 'you');
    says.textContent = `You voted for ${songs[side].title}. One vote each, so it counts.`;
  }
  function finish() {
    hush();
    const side = votes[0] === votes[1] ? (Math.random() < 0.5 ? 0 : 1) : votes[0] > votes[1] ? 0 : 1;
    const ko = () => { corners[1 - side].classList.add('out'); duel.style.setProperty('--split', side ? '42%' : '58%'); };
    if (arena) arena.knockout(side, part(1 - side, '.record')).then(ko); else ko();
    says.textContent = `${songs[side].title} stays in, ${votes[0] === votes[1] ? 'on a coin toss' : `${Math.max(...votes)} to ${Math.min(...votes)}`}.`
      + (mine === null ? '' : mine === side ? ' You called it.' : ' Chat didn\'t agree with you.');
    pause = 6;
  }

  corners.forEach((c, i) => {
    c.onclick = e => { if (e.target.closest('.sleeve')) hear(i); else vote(i); };
  });
  addEventListener('keydown', e => {
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '1' || e.key === '2') vote(e.key - 1);
  });
  const arena = Arena.on(duel);
  begin();
  setInterval(() => {
    if (document.hidden) return;
    if (left > 0) {
      ticker.textContent = --left;
      if (waiting.length && Math.random() < 0.75) cast(Math.random() < lean ? 0 : 1, waiting.pop());
      if (left === 0) finish();
    } else if (--pause <= 0) begin();
  }, 1000);

  /* ---------- The crate ---------- */
  const pick = ['3155776842', '878989033', '5114766664', '1306931615', '1251129741', '1962379246', '867825522', '9037748342', '861202821', '9016993522', '2015058202', '1977689462'];
  $('#tiles').replaceChildren(...pick.map(id => LINEUPS.find(l => l.id === id)).map(l => h('li', {}, h('a', { href: 'play.html#playlist=' + l.id },
    h('span.fan', {}, l.covers.slice(0, 3).reverse().map(c => img(`https://cdn-images.dzcdn.net/images/cover/${c}/500x500-000000-80-0-0.jpg`))),
    h('b', {}, l.name), h('small', {}, l.who.join(', '))))));

  /* ---------- Looks ---------- */
  const scores = [[9, 6], [7, 9], [11, 8], [6, 7]];
  function wear(k) {
    const i = Object.keys(LOOKS).indexOf(k);
    $('#look-view').replaceChildren(round(k, [DEMO[i * 2], DEMO[i * 2 + 1]], scores[i]));
    $$('#look-tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k));
  }
  $('#look-tabs').replaceChildren(...Object.entries(LOOKS).map(([k, name]) => h('button', { type: 'button', 'data-k': k, onclick: () => wear(k) }, name)));
  wear('poster');
})();
