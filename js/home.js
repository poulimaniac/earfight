/* The front page. A pretend chat fights a round, and the visitor can join in. */
(function () {
  'use strict';
  const { h, img, LOOKS } = UI;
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
  const stage = Stage.build($('#demo'), { tap: true }), fight = stage.fight;
  const clock = stage.$('.clock'), says = stage.$('.says');
  let pair = 0, songs, votes, voters, mine, left, lean, waiting, pause = 0;

  /* Hearing a song sets its record turning. */
  const audio = new Audio();
  const hearBtn = side => stage.plate(side).querySelector('.hear');
  let playing = -1;
  function hush() {
    audio.pause();
    playing = -1;
    fight.dance(-1);
    for (const i of [0, 1]) { stage.fighter(i).classList.remove('playing'); if (hearBtn(i)) hearBtn(i).textContent = 'Hear it'; }
  }
  async function hear(side) {
    if (left <= 0) return;
    const same = playing === side;
    hush();
    if (same) return;
    playing = side;
    const song = songs[side], label = hearBtn(side);
    label.textContent = 'Stop';
    stage.fighter(side).classList.add('playing');
    fight.dance(side);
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
    votes = [0, 0]; voters = [[], []]; mine = null; left = LENGTH; lean = 0.32 + Math.random() * 0.36;
    waiting = Game.shuffle(Chat.NAMES, Math.random);
    songs.forEach((s, i) => {
      stage.dress(i, img(s.cover), s.title, [s.artist, h('button.hear', { type: 'button', 'aria-label': `Hear ${s.title}`, onclick(e) { e.stopPropagation(); hear(i); } }, 'Hear it')]);
    });
    stage.clear();
    fight.enter();
    clock.hidden = false;
    clock.textContent = left;
    says.textContent = 'Go on, vote. The other voters are pretend.';
    draw();
  }
  function draw() { stage.score(votes, '', false); stage.seat(voters); }
  function cast(side, name, me) {
    fight.punch(side);
    votes[side]++;
    voters[side].push({ uid: name, name, me });
    draw();
  }
  function vote(side) {
    if (left <= 0 || mine !== null) return;
    mine = side;
    cast(side, 'you', true);
    says.textContent = `You're with ${songs[side].title}. One vote each, so it counts.`;
  }
  async function finish() {
    hush();
    const tie = votes[0] === votes[1], side = tie ? (Math.random() < 0.5 ? 0 : 1) : votes[0] > votes[1] ? 0 : 1;
    pause = 7;
    await fight.knockout(side);
    stage.fighter(1 - side).classList.add('out');
    stage.shout(tie ? 'Coin toss!' : Math.abs(votes[0] - votes[1]) < 3 ? 'By a hair!' : 'Knockout!', true);
    says.textContent = `${songs[side].title} stays in.` + (mine === null ? '' : mine === side ? ' You called it.' : ' Chat didn\'t agree with you.');
  }

  document.querySelectorAll('.call').forEach((c, i) => { c.setAttribute('aria-label', `Vote ${i + 1}`); c.onclick = () => vote(i); });
  for (const i of [0, 1]) stage.fighter(i).onclick = () => vote(i);
  addEventListener('keydown', e => {
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '1' || e.key === '2') vote(e.key - 1);
  });
  begin();
  setInterval(() => {
    if (document.hidden) return;
    if (left > 0) {
      clock.textContent = --left;
      if (waiting.length && Math.random() < 0.8) cast(Math.random() < lean ? 0 : 1, waiting.pop());
      if (left === 0) finish();
    } else if (--pause <= 0) begin();
  }, 1000);

  /* ---------- The crate ---------- */
  const pick = ['3155776842', '878989033', '5114766664', '1306931615', '1251129741', '1962379246', '867825522', '9037748342', '861202821', '9016993522', '2015058202', '1977689462'];
  $('#tiles').replaceChildren(...pick.map(id => LINEUPS.find(l => l.id === id)).map(l => h('li', {}, h('a', { href: 'play.html#playlist=' + l.id },
    h('span.stack', {}, l.covers.slice(0, 3).reverse().map(c => img(`https://cdn-images.dzcdn.net/images/cover/${c}/500x500-000000-80-0-0.jpg`))),
    h('b', {}, l.name), h('small', {}, l.who.join(', '))))));

  /* ---------- Looks ---------- */
  function wear(k) {
    $('#look-view').replaceChildren(h('img', { src: `img/look-${k}.jpg`, alt: `A round in the ${LOOKS[k]} look`, width: 960, height: 540 }));
    $$('#look-tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k));
  }
  $('#look-tabs').replaceChildren(...Object.entries(LOOKS).map(([k, name]) => h('button', { type: 'button', 'data-k': k, onclick: () => wear(k) }, name)));
  wear('teletext');
})();
