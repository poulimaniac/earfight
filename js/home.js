/* The round on the front page: a pretend chat votes, and so can the visitor. */
(function () {
  'use strict';
  const { h, img, round, splitFor, plural, tile, LOOKS, listen, stopListening } = UI;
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

  const NAMES = ['petros_gr', 'basslinebetty', 'tapehiss', 'oldgregg', 'vinylvera', 'sk8erhoi', 'quietstorm', 'ninjawaffle', 'kixx',
    'mod_kat', 'yiannis99', 'dropd', 'loudmarta', 'eleni_k', 'tinyrobot', 'bsideben', 'humbucker', 'nightbus7', 'maria_t', 'cowbellguy'];
  const stage = $('#demo'), says = $('#demo-says');
  let pair = 0, songs, votes, names, mine, left, el, lean, waiting = [], pause = 0;

  function begin() {
    stopListening();
    songs = [DEMO[pair * 2], DEMO[pair * 2 + 1]];
    pair = (pair + 1) % (DEMO.length / 2);
    votes = [0, 0]; names = [[], []]; mine = null; left = 25; lean = 0.35 + Math.random() * 0.3;
    waiting = Game.shuffle(NAMES, Math.random);
    el = round('inks', songs, votes);
    el.firstChild.append(h('div', { id: 'clock' }, left));
    el.querySelectorAll('.half').forEach((half, side) => { half.onclick = () => vote(side); });
    stage.replaceChildren(el);
    says.textContent = 'Press 1 or 2, or tap a side. The other voters are pretend.';
    $('#demo-hear').replaceChildren(...songs.map(s => h('button', { type: 'button', onclick() { listen(this, s); } }, `Hear ${s.title}`)));
    draw();
  }
  function draw() {
    [0, 1].forEach(side => {
      const half = el.querySelectorAll('.half')[side];
      half.querySelector('.votes').replaceChildren(String(votes[side]), h('small', {}, votes[side] === 1 ? ' vote' : ' votes'));
      half.querySelector('.wall').replaceChildren(...names[side].map(n => h('li' + (n === 'you' ? '.allin' : ''), {}, n)));
    });
    el.firstChild.style.setProperty('--split', splitFor(votes) + '%');
  }
  function vote(side) {
    if (left <= 0 || mine === side) return;
    if (mine !== null) { votes[mine]--; names[mine] = names[mine].filter(n => n !== 'you'); }
    mine = side; votes[side]++; names[side].unshift('you');
    says.textContent = `You voted for ${songs[side].title}. You can still change your mind.`;
    draw();
  }
  addEventListener('keydown', e => {
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '1' || e.key === '2') vote(e.key - 1);
  });

  begin();
  setInterval(() => {
    if (document.hidden) return;
    if (left > 0) {
      left--;
      el.querySelector('#clock').textContent = left;
      if (waiting.length && Math.random() < 0.85) {
        const side = Math.random() < lean ? 0 : 1;
        votes[side]++; names[side].unshift(waiting.pop());
        draw();
      }
      if (left === 0) {
        const side = votes[0] === votes[1] ? (Math.random() < 0.5 ? 0 : 1) : votes[0] > votes[1] ? 0 : 1;
        el.querySelector('#clock').remove();
        el.firstChild.style.setProperty('--split', side ? '8%' : '92%');
        el.querySelectorAll('.half')[side].classList.add('won');
        el.querySelectorAll('.half')[1 - side].classList.add('lost');
        says.textContent = `${songs[side].title} stays in, ${Math.max(...votes)} to ${Math.min(...votes)}.` +
          (mine === null ? '' : mine === side ? ' You called it.' : ' Not your night.');
        pause = 6;
      }
    } else if (--pause <= 0) begin();
  }, 1000);

  const pick = ['3155776842', '878989033', '1306931615', '1251129741', '1962379246', '9037748342', '5114766664', '861202821'];
  $('#tiles').replaceChildren(...pick.map(id => LINEUPS.find(l => l.id === id)).map(l => tile(l, 'play.html#playlist=' + l.id)));

  const scores = [[9, 4], [5, 8], [11, 6], [6, 10]];
  $('#looks').replaceChildren(...Object.entries(LOOKS).map(([k, name], i) =>
    h('a.look-card', { href: 'play.html#look=' + k }, round(k, [DEMO[i * 2], DEMO[i * 2 + 1]], scores[i]), h('b', {}, name))));
})();
