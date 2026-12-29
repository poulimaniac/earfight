/* The front page. A pretend chat fights a round, and the visitor can join in. */
(function () {
  'use strict';
  const { h, img } = UI;
  const $ = s => document.querySelector(s);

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
  const LENGTH = 24;
  const stage = Stage.build($('#demo'), { tap: true }), world = stage.world, clock = world.clock, says = stage.$('.says');
  let pair = 0, songs, votes, mine, left, lean, waiting, pause = 0, later = .1;

  const audio = new Audio();
  UI.volume.listen(v => { audio.volume = v / 100; });
  const hearBtn = side => stage.plate(side).querySelector('.hear');
  let playing = -1;
  function hush() {
    audio.pause();
    playing = -1;
    world.dance(-1);
    for (const i of [0, 1]) if (hearBtn(i)) hearBtn(i).classList.remove('on');
  }
  async function hear(side) {
    if (left <= 0) return;
    const same = playing === side;
    hush();
    if (same) return;
    playing = side;
    const song = songs[side];
    hearBtn(side).classList.add('on');
    world.dance(side);
    try {
      const url = await Sources.freshPreview(song.id);
      if (playing !== side || songs[side] !== song) return;
      audio.src = url;
      await audio.play();
    } catch (e) { if (playing === side && songs[side] === song) { hush(); says.textContent = 'That one won\'t play right now.'; } }
  }
  audio.onended = hush;

  function begin() {
    hush();
    songs = [DEMO[pair * 2], DEMO[pair * 2 + 1]];
    pair = (pair + 1) % (DEMO.length / 2);
    votes = [0, 0]; mine = null; left = LENGTH; lean = 0.32 + Math.random() * 0.36;
    waiting = Game.shuffle(Chat.NAMES, Math.random);
    songs.forEach((s, i) => stage.dress(i, h('img', { src: s.cover, alt: '' }), s.title, [s.artist, h('button.hear', { type: 'button', 'aria-label': `Hear ${s.title}`, onclick(e) { e.stopPropagation(); hear(i); } })]));
    stage.clear();
    world.enter();
    world.time(later); later = later >= 1 ? 0 : Math.min(1, later + .24); // the front page runs through a whole day
    clock.hidden = false; clock.textContent = left;
    says.textContent = 'Try it: tap a side';
    draw();
  }
  const draw = () => stage.score(votes, '', false);
  function cast(side, name) { votes[side]++; world.drop(side, name === 'You', name); draw(); }
  function vote(side) {
    if (left <= 0 || mine !== null) return;
    mine = side;
    votes[side] += 2; cast(side, 'You');
    says.textContent = '';
  }
  async function finish() {
    hush();
    const tie = votes[0] === votes[1], side = tie ? (Math.random() < 0.5 ? 0 : 1) : votes[0] > votes[1] ? 0 : 1;
    pause = 7;
    await world.knockout(side);
    world.screens[1 - side].classList.add('out');
    stage.shout(tie ? 'Coin toss!' : Math.abs(votes[0] - votes[1]) < 3 ? 'By a hair!' : 'Up and away!', true);
    says.textContent = `${songs[side].title} stays in`;
  }

  document.querySelectorAll('.call').forEach((c, i) => { c.setAttribute('aria-label', `Vote ${i + 1}`); c.onclick = () => vote(i); });
  for (const i of [0, 1]) for (const e of [world.screens[i], world.plates[i]]) e.onclick = () => vote(i);
  addEventListener('keydown', e => {
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '1' || e.key === '2') vote(e.key - 1);
  });
  world.wheel(LINEUPS.slice(0, 16).map(l => ({ key: l.id, src: `https://cdn-images.dzcdn.net/images/cover/${l.covers[0]}/250x250-000000-80-0-0.jpg` })));
  world.time(later, true);
  begin();
  setInterval(() => {
    if (document.hidden) return;
    if (left > 0) {
      clock.textContent = --left; clock.classList.toggle('low', left <= 5);
      for (let n = left > 3 ? 1 + (Math.random() < .35) : 0; n-- > 0 && waiting.length;) cast(Math.random() < lean ? 0 : 1, waiting.pop());
      if (left === 0) finish();
    } else if (--pause <= 0) begin();
  }, 1000);

  /* ---------- The crate ---------- */
  const pick = ['3155776842', '878989033', '5114766664', '1306931615', '1251129741', '1962379246', '867825522', '2015058202'];
  $('#tiles').replaceChildren(...pick.map(id => LINEUPS.find(l => l.id === id)).map(l => h('li', {}, h('a', { href: 'play.html#playlist=' + l.id },
    h('span.stack', {}, img(`https://cdn-images.dzcdn.net/images/cover/${l.covers[0]}/500x500-000000-80-0-0.jpg`)), h('b', {}, l.name)))));
})();
