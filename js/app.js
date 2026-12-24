/* Screens and the running of a match. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  const { h, plural, lang, store, LOOKS, listen, stopListening } = UI;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- Saved state ---------- */
  const set = Object.assign({
    size: 16, format: 'bracket', clip: 20, voteTime: 25, twistRate: 0.4,
    twists: Object.keys(Game.TWISTS), switching: false, sounds: true, allin: true, rematch: true, veto: true, requests: false,
    channel: '', volume: 70, look: 'inks',
  }, store.get('settings'));
  let songs = store.get('songs') || [];
  const saveSettings = () => store.set('settings', set);

  let game = null;
  let screen = 'setup';
  let step_ = 1;
  function show(name) {
    screen = document.body.dataset.screen = name;
    stopListening();
    for (const m of $$('main')) m.hidden = m.id !== name;
    scrollTo(0, 0);
  }

  /* ---------- Chat ---------- */
  let chatState = '';
  const twitch = new Chat.TwitchChat(onChat, (state, ch) => {
    const text = {
      connecting: `Connecting to ${ch}…`,
      live: `Connected to ${ch}. Type something in your chat and it shows up here.`,
      missing: `Can't find a channel called ${ch}. Check the spelling.`,
      lost: `Lost the connection to ${ch}. Trying again…`,
    }[state];
    chatState = state;
    $('#chat-status').textContent = text;
    chatTrouble = state === 'lost' ? text : '';
    dirty = true;
    drawSums();
  });
  const practice = new Chat.PracticeChat(onChat);
  let chatTrouble = '';

  /* Shows the last few messages, so the streamer can see the connection works. */
  let heard = [];
  function drawHeard() {
    $('#heard').replaceChildren(...(heard.length ? heard.map(m => h('li', {}, h('b', {}, m.name), ' ', m.text))
      : [h('li.none', {}, 'Nothing yet. Once you connect, new messages appear here, so you know votes will count.')]));
  }

  function onChat(msg) {
    if (screen === 'setup') { heard = [msg, ...heard].slice(0, 6); if (step_ === 1) drawHeard(); }
    const cmd = Game.parseChat(msg.text);
    if (!cmd) return;
    if (cmd.type === 'song') return request(msg, cmd.query);
    if (cmd.type === 'pick' && screen === 'picks') {
      if (cmd.n < 1 || cmd.n > game.songs.length) return;
      game.picks[msg.uid] = { song: cmd.n - 1, name: msg.name };
      dirty = true;
      return;
    }
    if (screen !== 'match') return;
    if (cmd.type === 'vote') {
      if (!voting()) return;
      const allin = cmd.allin && set.allin && !game.allins[msg.uid];
      ballot.final = !set.switching;
      if (ballot.cast(msg.uid, msg.name, cmd.side, allin)) {
        hit(cmd.side, allin, msg.name);
        const w = walls[1 - cmd.side].findIndex(v => v.uid === msg.uid);
        if (w >= 0) walls[1 - cmd.side].splice(w, 1);
        const mine = walls[cmd.side];
        const again = mine.findIndex(v => v.uid === msg.uid);
        if (again >= 0) mine.splice(again, 1);
        mine.unshift({ uid: msg.uid, name: msg.name, allin });
        if (mine.length > 50) mine.pop();
        dirty = true;
      }
    } else if (cmd.type === 'rematch' && phase === 'result' && canRematch()) {
      if (!ballot.votes.has(msg.uid)) return; // only people who voted get a say
      wantRematch.add(msg.uid);
      dirty = true;
      if (wantRematch.size >= Game.rematchNeeded(ballot.size)) rematch();
    } else if (cmd.type === 'next' && msg.mod && !$('#bracket').open) next();
  }

  function connect(raw) {
    const ch = Chat.cleanChannel(raw);
    if (!ch) { $('#chat-status').textContent = raw.trim() ? 'That isn\'t a Twitch channel name.' : 'Type your channel name first.'; return; }
    $('#channel').value = set.channel = ch;
    saveSettings();
    stopPractice();
    heard = []; drawHeard();
    twitch.connect(ch);
  }
  $('#channel-form').onsubmit = e => { e.preventDefault(); connect($('#channel').value); };
  function stopPractice() { practice.stop(); $('#practice').textContent = 'Use a pretend chat'; }
  $('#practice').onclick = () => {
    heard = []; drawHeard();
    if (practice.on) { stopPractice(); $('#chat-status').textContent = 'Pretend chat is off.'; drawSums(); return; }
    twitch.disconnect(); chatState = '';
    practice.start();
    $('#practice').textContent = 'Stop the pretend chat';
    $('#chat-status').textContent = 'Pretend chat is on: 48 made-up viewers who vote at random.';
    drawSums();
  };

  /* ---------- Steps ---------- */
  const STEPS = [1, 2, 3];
  function goStep(n) {
    step_ = n;
    stopListening();
    for (const i of STEPS) {
      $('#step-' + i).hidden = i !== n;
      if (i === n) $('#tab-' + i).setAttribute('aria-current', 'step'); else $('#tab-' + i).removeAttribute('aria-current');
    }
    $('#back').style.visibility = n === 1 ? 'hidden' : '';
    $('#next').hidden = n === 3;
    $('#start').hidden = n !== 3;
    if (n === 1) drawHeard();
    if (n === 2) drawLineup();
    drawSums();
    scrollTo(0, 0);
  }
  STEPS.forEach(i => { $('#tab-' + i).onclick = () => goStep(i); });
  $('#next').onclick = () => goStep(step_ + 1);
  $('#back').onclick = () => goStep(step_ - 1);

  function presetName() {
    const hit = Object.values(PRESETS).find(p => ['clip', 'voteTime', 'twistRate'].every(k => p[k] === set[k]));
    return hit ? hit.name : 'Your own rules';
  }
  function minutes() {
    if (!set.clip || !set.voteTime) return null;
    const n = Math.max(2, Math.min(songs.length || set.size, set.size));
    return Math.max(1, Math.round((n - 1) * (2 * set.clip + set.voteTime + 12) / 60));
  }
  /* The line under each step's name, and the note beside the button */
  function drawSums() {
    $('#sum-1').textContent = practice.on ? 'Pretend chat' : !set.channel ? 'Not connected'
      : { live: `Reading ${set.channel}`, connecting: 'Connecting…', missing: 'Channel not found', lost: 'Reconnecting…' }[chatState] || set.channel;
    $('#sum-2').textContent = `${songs.length} of ${set.size} songs`;
    $('#sum-3').textContent = `${presetName()}, ${LOOKS[set.look]}`;
    const over = songs.length - set.size, m = minutes();
    const chatless = !practice.on && chatState !== 'live';
    $('#start-note').textContent =
      step_ === 1 ? (chatless ? 'You can also connect later.' : '')
      : songs.length < 2 ? 'Add at least two songs.'
      : over > 0 ? `Remove ${plural(over, 'song')} or pick a bigger game.`
      : step_ === 2 ? (songs.length < set.size ? `Room for ${set.size - songs.length} more.` : 'The lineup is full.')
      : [m ? `About ${plural(m, 'minute')}.` : '', chatless ? 'No chat connected, so you pick the winners.' : ''].join(' ').trim();
    // On a phone the lineup is a long way down, so offer a shortcut.
    if (step_ === 2 && songs.length) $('#start-note').append(' ', h('button.link.jump', { type: 'button', onclick() { $('.lineup-box').scrollIntoView(); } }, 'See it'));
    $('#start').disabled = songs.length < 2 || over > 0;
  }

  /* ---------- Look ---------- */
  if (!LOOKS[set.look]) set.look = 'inks';
  function applyLook() { $('#stage').dataset.look = set.look; }
  applyLook();
  // Teletext had chunky pixels, so it gets a tiny cover blown up.
  const coverUrl = s => set.look === 'teletext' ? s.cover.replace('500x500', '56x56') : s.cover;

  /* ---------- Lineup ---------- */
  function addSongs(list) {
    const have = new Set(songs.map(Sources.key));
    let added = 0, dupes = 0;
    for (const s of list) {
      if (have.has(Sources.key(s))) { dupes++; continue; }
      if (songs.length >= set.size) break;
      have.add(Sources.key(s)); songs.push(s); added++;
    }
    drawLineup();
    return { added, dupes, full: songs.length >= set.size };
  }
  const cover = s => h('img', { src: coverUrl(s), alt: '', loading: 'lazy', onerror() { this.style.visibility = 'hidden'; } });
  const thumb = s => UI.img(s.cover);
  const songText = (s, extra) => h('div', {}, h('b', { title: s.title }, s.title), h('small', {}, s.artist, extra ? ` · ${extra}` : ''));
  const hearBtn = s => s.src === 'dz' ? h('button', { type: 'button', 'aria-label': `Listen to ${s.title}`, onclick() { listen(this, s); } }, 'Listen') : h('span', {});

  function drawLineup() {
    store.set('songs', songs);
    $('#lineup-count').textContent = `${songs.length}/${set.size}`;
    const list = $('#lineup');
    const grew = songs.length - list.querySelectorAll('.song').length === 1;
    list.replaceChildren(...songs.map((s, i) => h('li.song', {}, thumb(s),
      songText(s, s.by && `from ${s.by.name}`), hearBtn(s),
      h('button', { type: 'button', 'aria-label': `Remove ${s.title}`, onclick() { stopListening(); songs.splice(i, 1); drawLineup(); } }, 'Remove'))));
    if (!songs.length) list.append(h('li.empty', {}, 'Empty so far. Add songs one by one, or tap a ready-made lineup to fill it.'));
    if (grew) list.scrollTop = list.scrollHeight;
    for (const id of ['#share', '#clear', '#save']) $(id).disabled = !songs.length;
    drawSums();
  }

  /* Swapping the whole lineup can be taken back. */
  let before = null;
  function replaceSongs(list) {
    before = songs.length ? songs : null;
    $('#lineup').scrollTop = 0;
    songs = list;
    $('#undo').hidden = !before;
    drawLineup();
  }
  $('#undo').onclick = () => { songs = before || songs; before = null; $('#undo').hidden = true; drawLineup(); say('Your old lineup is back.'); };
  $('#clear').onclick = () => { replaceSongs([]); say('Cleared. Press Undo if you didn\'t mean to.'); };
  $('#save-form').onsubmit = e => {
    e.preventDefault();
    if (!songs.length) return;
    const saved = store.get('saved') || [];
    const name = $('#save-name').value.trim() || `Lineup ${saved.length + 1}`;
    const entry = { id: Date.now().toString(36), name, songs };
    const same = saved.findIndex(l => l.name === name);
    if (same >= 0) { if (!confirm(`Replace your saved lineup "${name}"?`)) return; saved.splice(same, 1); }
    const ok = store.set('saved', [entry, ...saved]);
    say(ok ? `Saved "${name}". Find it under My games.` : 'Couldn\'t save. This browser is blocking storage.');
    $('#save-name').value = '';
  };

  async function fillFrom(id, name) {
    say(`Opening ${name || 'the playlist'}…`);
    const list = await Sources.deezerPlaylist(id);
    const picked = Game.shuffle(list, Math.random).slice(0, set.size);
    if (!picked.length) return say('That playlist is empty or gone.');
    replaceSongs(picked);
    say(`${plural(picked.length, 'song')} picked at random${name ? ` from ${name}` : ''}. Tap it again for a different mix.`);
  }
  const crate = ['3155776842', '867825522', '878989033', '1977689462', '1306931615', '5114766664', '1251129741', '1962379246'];
  $('#tiles').replaceChildren(...crate.map(id => LINEUPS.find(l => l.id === id)).map(l => UI.tile(l, null, () => run(() => fillFrom(l.id, l.name)))),
    h('p', {}, h('a', { href: 'lineups.html' }, 'See all lineups')));

  /* Adding: a link, a pasted list, or a search */
  const say = t => { $('#add-status').textContent = t; };
  const report = r => r.added ? `Added ${plural(r.added, 'song')}.${r.full ? ' The lineup is full.' : ''}`
    : r.full ? 'The lineup is full. Remove a song or pick a bigger game.' : r.dupes ? 'Already in the lineup.' : 'Nothing to add there.';
  const room = () => Math.max(0, set.size - songs.length);
  let job = 0;

  async function titleVideos(ids, want) {
    const out = [];
    for (let i = 0; i < ids.length && out.length < want; i += 6) {
      const got = await Promise.all(ids.slice(i, i + 6).map(id => Sources.youtubeVideo(id).catch(() => null)));
      out.push(...got.filter(Boolean));
      say(`Reading the playlist… ${Math.min(out.length, want)} of ${want}`);
    }
    return out.slice(0, want);
  }

  async function addLink(link) {
    if (link.kind === 'bad') return say(link.why);
    if (!room()) return say(report({ added: 0, full: true }));
    say('Opening the link…');
    const have = new Set(songs.map(Sources.key));
    let list;
    if (link.kind === 'ytlist') {
      const ids = (await Sources.youtubePlaylistIds(link.id)).filter(id => !have.has('yt' + id));
      list = await titleVideos(Game.shuffle(ids, Math.random), Math.min(room(), ids.length));
    } else {
      list = await Sources.openLink(link);
      if (list.length > 1) list = Game.shuffle(list.filter(s => !have.has(Sources.key(s))), Math.random);
    }
    const r = addSongs(list);
    say(report(r) + (list.length > r.added && r.added > 1 ? ` Picked at random from ${list.length}.` : ''));
  }

  async function addNames(lines, mine) {
    const missed = [];
    let added = 0;
    for (const [i, line] of lines.entries()) {
      if (mine !== job) return;
      if (!room()) break;
      say(`Finding song ${i + 1} of ${lines.length}…`);
      const link = Sources.readLink(line);
      try {
        const found = link ? (link.kind === 'bad' || link.kind === 'ytlist' ? [] : await Sources.openLink(link)) : await Sources.searchSongs(line, 1);
        if (found.length) added += addSongs(link ? found : found.slice(0, 1)).added; else missed.push(line);
      } catch (e) { missed.push(line); }
      await sleep(120); // stay under Deezer's speed limit
    }
    say(`Added ${plural(added, 'song')}.` + (missed.length ? ` Couldn't find: ${missed.slice(0, 4).join(', ')}${missed.length > 4 ? ` and ${missed.length - 4} more` : ''}.` : ''));
  }

  async function search(q, mine) {
    say('Searching…');
    const [found, lists] = await Promise.all([Sources.searchSongs(q), Sources.searchPlaylists(q).catch(() => [])]);
    if (mine !== job) return;
    say(found.length || lists.length ? '' : `Nothing found for "${q}".`);
    $('#results').replaceChildren(
      ...(found.length ? [h('h3', {}, 'Songs')] : []),
      ...found.map(s => h('div.song', {}, thumb(s), songText(s), hearBtn(s),
        h('button.add', { type: 'button', onclick() { say(report(addSongs([s]))); } }, 'Add'))),
      ...(lists.length ? [h('h3', {}, 'Playlists')] : []),
      ...lists.map(p => h('div.song.list', {}, h('div', {}, h('b', {}, p.title), h('small', {}, `${plural(p.count, 'song')}${p.by ? `, by ${p.by}` : ''}`)),
        h('button.add', { type: 'button', onclick() { run(() => addLink({ kind: 'dzplaylist', id: p.id })); } }, 'Fill from this'))));
  }
  async function run(fn) { try { await fn(); } catch (e) { say(e.message); } }

  const box = $('#add');
  const fit = () => { box.style.height = 'auto'; box.style.height = box.scrollHeight + 4 + 'px'; };
  let typing;
  function submitAdd() {
    clearTimeout(typing);
    const mine = ++job;
    const lines = box.value.split('\n').map(l => l.replace(/^\s*\d{1,3}[.)]\s+/, '').trim()).filter(Boolean);
    if (!lines.length) return say('Type a song name or paste a link first.');
    const link = lines.length === 1 && Sources.readLink(lines[0]);
    if (!link && lines.length === 1) return run(() => search(lines[0], mine));
    $('#results').replaceChildren();
    if (!link || link.kind !== 'bad') { box.value = ''; fit(); }
    run(() => link ? addLink(link) : addNames(lines, mine));
  }
  $('#add-form').onsubmit = e => { e.preventDefault(); submitAdd(); };
  box.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitAdd(); } };
  box.oninput = () => {
    fit();
    clearTimeout(typing);
    const v = box.value.trim();
    if (v.length > 2 && !v.includes('\n') && !Sources.readLink(v)) typing = setTimeout(() => { const mine = ++job; run(() => search(v, mine)); }, 450);
  };

  /* Songs from chat: one per person, looked up one at a time */
  let queue = Promise.resolve(), waiting = 0;
  const asked = new Set();
  function request(msg, query) {
    if (screen !== 'setup' || !set.requests || !room() || waiting > 30) return;
    if (asked.has(msg.uid) || songs.some(s => s.by && s.by.uid === msg.uid)) return;
    asked.add(msg.uid); waiting++;
    queue = queue.then(async () => {
      try {
        const link = Sources.readLink(query);
        if (link && !['yt', 'dztrack'].includes(link.kind)) return;
        const [song] = link ? await Sources.openLink(link) : await Sources.searchSongs(query, 1);
        if (song && screen === 'setup') addSongs([{ ...song, by: { uid: msg.uid, name: msg.name } }]);
      } catch (e) { /* not found: they can ask again */ }
      finally { asked.delete(msg.uid); waiting--; await sleep(120); }
    });
  }

  /* Sharing a lineup */
  $('#share').onclick = async () => {
    const url = location.href.split('#')[0] + '#lineup=' + songs.map(Sources.key).join(',');
    try { await navigator.clipboard.writeText(url); say('Link copied. Anyone who opens it gets these songs.'); }
    catch (e) { prompt('Copy this link:', url); }
  };
  async function openShared(text) {
    const keys = text.split(',').filter(k => /^(dz\d+|yt[\w-]{11})$/.test(k)).slice(0, 64);
    if (!keys.length) return;
    set.size = [8, 16, 32, 64].find(n => n >= keys.length);
    drawRules();
    replaceSongs([]);
    let gone = 0;
    for (let i = 0; i < keys.length; i += 5) {
      say(`Loading the lineup… ${i} of ${keys.length}`);
      const got = await Promise.all(keys.slice(i, i + 5).map(k =>
        (k.startsWith('yt') ? Sources.youtubeVideo(k.slice(2)) : Sources.deezerTrack(k.slice(2))).catch(() => { gone++; return null; })));
      addSongs(got.filter(Boolean));
      await sleep(300);
    }
    say(`Loaded ${plural(songs.length, 'song')}.${gone ? ` ${gone} couldn't be loaded.` : ''}`);
  }
  function openSaved(id) {
    const l = (store.get('saved') || []).find(x => x.id === id);
    if (!l) return say('That saved lineup is gone.');
    set.size = [8, 16, 32, 64].find(n => n >= l.songs.length) || 64;
    drawRules();
    replaceSongs(l.songs);
    say(`Loaded "${l.name}".`);
  }

  /* The other pages open this one with something after the #. Returns the step to show. */
  function openHash() {
    const m = /^#(\w+)=(.+)$/.exec(location.hash);
    if (!m) return set.channel ? 2 : 1;
    history.replaceState(null, '', location.pathname + location.search);
    const [, what, value] = m;
    if (what === 'channel') { $('#channel').value = value; connect(value); return 1; }
    if (what === 'look' && LOOKS[value]) { set.look = value; saveSettings(); applyLook(); drawRules(); return songs.length > 1 ? 3 : 1; }
    if (what === 'playlist' && /^\d+$/.test(value)) run(() => fillFrom(value, (LINEUPS.find(l => l.id === value) || {}).name));
    if (what === 'saved') openSaved(value);
    if (what === 'lineup') run(() => openShared(value));
    return 2;
  }

  /* ---------- Rules ---------- */
  const PRESETS = {
    quick:   { name: 'Quick',   text: 'Short clips, fast votes, no twists.', clip: 10, voteTime: 15, twistRate: 0 },
    classic: { name: 'Classic', text: 'Time to listen, with a twist in some rounds.', clip: 20, voteTime: 25, twistRate: 0.4 },
    chaos:   { name: 'Chaos',   text: 'Something is off in every single round.', clip: 10, voteTime: 25, twistRate: 1 },
  };
  function drawPresets() {
    const now = presetName();
    $('#presets').replaceChildren(...Object.values(PRESETS).map(p => {
      const input = h('input', { type: 'radio', name: 'preset', onchange() {
        for (const k of ['clip', 'voteTime', 'twistRate']) set[k] = p[k];
        if (p.twistRate && !set.twists.length) set.twists = Object.keys(Game.TWISTS);
        saveSettings(); drawRules(); drawSums();
        $('#presets :checked').focus();
      } });
      input.checked = p.name === now;
      return h('label.preset', {}, input, h('b', {}, p.name), h('span', {}, p.text));
    }));
  }
  function drawLooks() {
    $('#look-picker').replaceChildren(...Object.entries(LOOKS).map(([k, name], i) => {
      const input = h('input', { type: 'radio', name: 'look', onchange() { set.look = k; saveSettings(); applyLook(); drawSums(); } });
      input.checked = set.look === k;
      return h('label.look-pick', {}, UI.round(k, [DEMO[i * 2], DEMO[i * 2 + 1]], [6, 4]), h('b', {}, name), input);
    }));
  }
  function drawRules() {
    drawPresets(); drawLooks();
    $('#requests').checked = set.requests;
    for (const el of $$('.opts')) {
      const key = el.dataset.key;
      el.replaceChildren(...el.dataset.opts.split(',').map(o => {
        const [raw, label] = o.split(':');
        const val = isNaN(raw) ? raw : +raw;
        const input = h('input', { type: 'radio', name: key, value: raw, onchange() { set[key] = val; saveSettings(); drawTwists(); drawPresets(); drawLineup(); } });
        input.checked = set[key] === val;
        return h('label', {}, input, label || raw);
      }));
    }
    const powers = {
      switching: 'Viewers can change their vote. When this is off, the first vote in each battle is final',
      allin: '!allin 1 or !allin 2 counts as three votes, once a game',
      rematch: '!rematch replays a round if 40% of voters want it, once a game',
      veto: 'You can overrule chat, once a game',
      sounds: 'Bell and punch sounds',
    };
    $('#powers').replaceChildren(...Object.entries(powers).map(([k, text]) => {
      const input = h('input', { type: 'checkbox', onchange() { set[k] = this.checked; Sfx.enabled = set.sounds; saveSettings(); } });
      input.checked = set[k];
      return h('label.check', {}, input, h('span', {}, text));
    }));
    drawTwists();
  }
  $('#requests').onchange = e => { set.requests = e.target.checked; saveSettings(); };
  function drawTwists() {
    $('#twists').hidden = !set.twistRate;
    $('#twists').replaceChildren(...Object.entries(Game.TWISTS).map(([k, t]) => {
      const input = h('input', { type: 'checkbox', onchange() {
        set.twists = Object.keys(Game.TWISTS).filter(x => x === k ? this.checked : set.twists.includes(x)); saveSettings();
      } });
      input.checked = set.twists.includes(k);
      return h('label.check', {}, input, h('span', {}, h('b', {}, t.name), ' ', t.rule));
    }));
  }

  /* ---------- Picks ---------- */
  $('#start').onclick = () => {
    $('#unfinished').hidden = true;
    game = Game.createGame(songs.slice(), { format: set.format, twists: set.twists.slice(), twistRate: set.twistRate });
    store.set('game', game);
    $('#pick-list').replaceChildren(...game.songs.map((s, i) => h('li', {}, h('span.n', {}, i + 1), songText(s), h('span.c', {}))));
    $('#pick-list').className = game.songs.length <= 8 ? 'few' : game.songs.length <= 16 ? 'some' : 'many';
    dirty = true;
    show('picks');
  };
  $('#first').onclick = () => startMatch();
  function drawPicks() {
    const n = {};
    for (const p of Object.values(game.picks)) n[p.song] = (n[p.song] || 0) + 1;
    $$('#pick-list .c').forEach((el, i) => { el.textContent = n[i] ? plural(n[i], 'pick') : ''; });
  }

  /* ---------- Match ---------- */
  let arena = null;
  /* Every vote is a punch. In a secret vote they'd give the score away, so both gloves stay down. */
  function hit(side, allin, name) {
    const songOn = phase === 'play1' || phase === 'play2';
    if (game.match.twist === 'secret') return;
    if (arena) arena.punch(side, allin);
    if (!songOn) Sfx.punch(side, allin); // never over the music
    if (allin) shout(`${name} is all in!`);
  }
  function shout(text, big) {
    const el = h('p.shout' + (big ? '.big-shout' : ''), {}, text);
    if (big) $('#shouts').replaceChildren(el); else $('#shouts').append(el);
    setTimeout(() => el.remove(), big ? 2000 : 1500);
  }
  /* Announces the round when it's a special one. */
  function announce() {
    const m = game.match, tw = m.twist && Game.TWISTS[m.twist];
    $('#card').replaceChildren();
    if (!tw && !m.isFinal) return;
    const el = h('div', { style: `--for: ${tw ? 4.2 : 2.6}s` }, h('small', {}, m.isFinal && tw ? 'The final, with a twist' : tw ? 'This round has a twist' : 'Last two standing'), h('h2', {}, tw ? tw.name : 'The final'), tw && h('p', {}, tw.rule));
    $('#card').append(el);
    setTimeout(() => el.remove(), tw ? 4200 : 2600);
  }
  const decks = [new Player.Deck(), new Player.Deck()];
  const halves = $$('.half');
  const ballot = new Game.Ballot();
  let walls = [[], []];
  let phase = '', step = 0, deadline = 0, dirty = false, won = null, overtimeDone = false, coin = false;
  let wantRematch = new Set();
  let note = '';

  const voting = () => ['play1', 'play2', 'vote', 'overtime', 'stuck'].includes(phase);
  const canRematch = () => set.rematch && !game.rematchUsed;
  const song = side => game.songs[side ? game.match.b : game.match.a];

  function setPhase(p) { phase = $('#match').dataset.phase = p; dirty = true; }

  function drawHalf(side) {
    const s = song(side), hide = game.match.twist === 'blind' && phase !== 'result';
    const video = s.src === 'yt';
    const title = hide ? `Song ${side + 1}` : s.title;
    halves[side].className = 'half ' + (side ? 'green' : 'pink');
    halves[side].replaceChildren(UI.corner(side, hide ? h('span.q', {}, '?') : video ? null : cover(s), title, [hide ? '' : s.artist, !hide && s.by && h('small', {}, `Brought by ${s.by.name}`),
        !hide && game.format === 'king' && side === 0 && game.streak > 0 && h('small', {}, `${plural(game.streak, 'win')} in a row`)], null, video && !hide));
    return halves[side].querySelector('.cover');
  }

  function startMatch(replay) {
    if (!replay) {
      if (!Game.nextMatch(game)) return finish();
    }
    show('match');
    const my = ++step;
    ballot.clear(); walls = [[], []]; wantRematch = new Set();
    won = null; overtimeDone = coin = false; note = ''; deadline = 0;
    setPhase('play1');
    const loads = [0, 1].map(side => decks[side].load(song(side), drawHalf(side)).catch(e => { note = e.message; dirty = true; }));
    halves.forEach(el => el.classList.add('fresh'));
    void $('#match .ring').offsetWidth; // so the records start off screen before they slam in
    halves.forEach(el => el.classList.remove('fresh'));
    arena = Arena.on($('#match .ring'));
    if (arena) { arena.recolor(); arena.hide(false); arena.nervous(false); }
    $('#shouts').replaceChildren();
    announce();
    playBoth(my, loads);
  }

  const clip = () => ({
    seconds: game.match.twist === 'flash' ? 5 : set.clip,
    rate: { fast: 1.35, slow: 0.78 }[game.match.twist] || 1,
    from: 40, // videos only: skip the intro
  });
  async function playSide(side, my) {
    halves[side].classList.add('on');
    try { await decks[side].play(clip()); }
    catch (e) { if (my === step) { note = e.message; dirty = true; await sleep(2500); } }
    halves[side].classList.remove('on');
  }
  async function playBoth(my, loads) {
    for (const side of [0, 1]) {
      await loads[side];
      if (my !== step) return;
      await playSide(side, my);
      if (my !== step) return;
      if (side === 0) setPhase('play2');
    }
    openVote();
  }
  function openVote() {
    step++;
    decks.forEach(d => d.stop());
    note = '';
    deadline = set.voteTime ? Date.now() + set.voteTime * 1000 : 0;
    setPhase('vote');
    Sfx.bell(1);
  }

  function closeVote() {
    const t = ballot.tally();
    if (!ballot.size) { deadline = 0; setPhase('stuck'); return; }
    let side = Game.survivor(t, game.match.twist);
    if (side === null && !overtimeDone) {
      overtimeDone = true;
      ballot.clear(); walls = [[], []];
      deadline = Date.now() + 15000;
      setPhase('overtime');
      Sfx.bell(2); shout('Tied! Vote again', true);
      return;
    }
    if (side === null) { side = Math.random() < 0.5 ? 0 : 1; coin = true; }
    reveal(side);
  }

  async function reveal(side) {
    const my = ++step;
    decks.forEach(d => d.stop());
    won = side; deadline = 0;
    if (arena) {
      setPhase('ko'); // nothing can be pressed while the punch is in the air
      arena.nervous(false);
      await arena.knockout(side, halves[1 - side].querySelector('.record'));
      if (my !== step) return;
    }
    Sfx.knockout();
    if (!Arena.calm) $('#match .ring').animate([{ translate: '0 0', scale: 1.03 }, { translate: `${side ? -14 : 14}px 6px`, scale: 1.05 }, { translate: `${side ? 11 : -11}px -5px`, scale: 1.04 }, { translate: '-5px 2px', scale: 1.02 }, { translate: '0 0', scale: 1 }], 340);
    halves[1 - side].classList.add('floored');
    shout(verdict(), true);
    if (arena) { await sleep(650); if (my !== step) return; arena.hide(true); }
    const wasBlind = game.match.twist === 'blind';
    setPhase('result');
    if (wasBlind) drawHalf(side), drawHalf(1 - side);
    halves[side].classList.add('won');
    halves[1 - side].classList.add('lost');
    halves[side].querySelector('.tally').replaceWith(earsList());
    decks[side].play({ rate: 1, seconds: 0, from: 40 }).catch(() => {});
    if (my === step) dirty = true;
  }

  /* How the round was won, in ring terms */
  function verdict() {
    const t = ballot.tally(), hi = Math.max(...t), lo = Math.min(...t);
    if (coin) return 'Coin toss!';
    if (!ballot.size || Game.survivor(t, game.match.twist) !== won) return 'Streamer\'s call!';
    return hi >= 3 && lo === 0 ? 'Clean sweep!' : hi >= 3 && hi >= 2 * lo ? 'Knockout!' : hi - lo <= 1 ? 'By a hair!' : 'Wins on points!';
  }

  /* Shows the table as it will stand once this round is locked in. */
  function earsList() {
    const g = JSON.parse(JSON.stringify(game));
    Game.settle(g, ballot, won);
    const top = Game.leaderboard(g, 5);
    return h('div.ears', {}, top.length ? h('h3', {}, 'Best ears in chat') : null,
      h('ol', {}, top.map(e => h('li', {}, h('span', {}, e.name), h('span', {}, plural(e.points, 'point'))))));
  }

  /* The one button that always does the obvious next thing */
  function next() {
    if (screen === 'picks') return startMatch();
    if (screen !== 'match') return;
    if (phase === 'play1' || phase === 'play2') decks[phase === 'play1' ? 0 : 1].stop();
    else if (phase === 'vote' || phase === 'overtime') closeVote();
    else if (phase === 'stuck') { deadline = Date.now() + 15000; setPhase('vote'); }
    else if (phase === 'result') {
      step++;
      Game.settle(game, ballot, won);
      store.set('game', game);
      decks.forEach(d => d.stop());
      startMatch();
    }
  }
  function rematch() { game.rematchUsed = true; decks.forEach(d => d.stop()); startMatch(true); }

  $('#go').onclick = next;
  $('#more').onclick = () => {
    deadline = Math.max(deadline, Date.now()) + 15000;
    if (phase === 'stuck') setPhase('vote');
    dirty = true;
  };
  $$('[data-pick]').forEach(b => { b.onclick = () => reveal(+b.dataset.pick); });
  $$('[data-replay]').forEach(b => { b.onclick = () => {
    const side = +b.dataset.replay;
    decks[1 - side].stop();
    playSide(side, step);
  }; });
  $('#veto').onclick = () => {
    if (game.vetoUsed) return;
    game.vetoUsed = true;
    const side = 1 - won;
    drawHalf(0); drawHalf(1);
    // A redraw drops the video players, so load the new winner again.
    decks[side].load(song(side), halves[side].querySelector('.cover')).then(() => reveal(side), () => reveal(side));
  };
  $('#volume').value = set.volume;
  Player.setVolume(set.volume / 100);
  Sfx.volume(set.volume / 100); Sfx.enabled = set.sounds;
  $('#volume').oninput = e => { set.volume = +e.target.value; Sfx.volume(set.volume / 100); Player.setVolume(set.volume / 100); saveSettings(); };
  const toggleBar = () => document.body.classList.toggle('clean');
  // With no keyboard there's no H key, so tapping the game brings the controls back.
  $('#match .ring').onclick = () => document.body.classList.remove('clean');
  $('#hide-bar').onclick = toggleBar;
  $('#quit').onclick = () => { if (confirm('End this game? The lineup is kept.')) toSetup(); };
  function toSetup() {
    step++; setPhase('');
    decks.forEach(d => d.unload());
    store.del('game'); game = null;
    if ($('#bracket').open) $('#bracket').close();
    show('setup'); goStep(2);
  }

  function drawMatch() {
    const m = game.match, t = ballot.tally(), secret = m.twist === 'secret' && phase !== 'result';
    const tw = m.twist && Game.TWISTS[m.twist];
    $('#round').textContent = m.label;

    let msg = tw ? [h('b', {}, tw.name + '. '), tw.rule] : [];
    if (phase === 'overtime') msg = [h('b', {}, 'Tied! '), 'Everyone votes again.'];
    if (phase === 'stuck') msg = ['No votes came in. Pick the winner yourself, or give chat more time.'];
    if (phase === 'result') {
      const hi = Math.max(...t), lo = Math.min(...t), pick = Game.survivor(t, m.twist);
      const how = coin ? `Still tied at ${hi}, so a coin toss decided it.`
        : !ballot.size || pick === null ? 'Picked by the streamer.'
        : pick !== won ? `The streamer overruled chat, ${hi} to ${lo}.`
        : m.twist === 'voteout' ? `Chat threw out the other one, ${hi} to ${lo}.` : `Chat said so, ${hi} to ${lo}.`;
      msg = [h('b', {}, song(won).title + (m.isFinal ? ' wins it all. ' : ' stays in. ')), how];
    }
    if (chatTrouble) msg = [chatTrouble];
    if (note) msg = [note];
    $('#message').replaceChildren(...msg);

    $('#howto').textContent = phase === 'result'
      ? (canRematch() && ballot.size ? `!rematch ${wantRematch.size}/${Game.rematchNeeded(ballot.size)}` : '')
      : `Type 1 or 2${set.allin ? ', or !allin 1' : ''}`;
    $('#go').textContent = { play1: 'Skip to song 2', play2: 'Skip to the vote', vote: 'Close the vote', overtime: 'Close the vote',
                             stuck: 'Give chat 15 s', ko: 'Next round', result: m.isFinal ? 'Crown the winner' : 'Next round' }[phase] || '';
    $('#go').disabled = phase === 'ko';
    $('#veto').disabled = game.vetoUsed || Game.survivor(t, m.twist) !== won; // nothing to overrule if chat didn't decide
    $('#veto').hidden = !set.veto;

    // The line between the songs is the vote count. A few phantom votes keep the first one from slamming it across.
    let split = 50;
    if (phase === 'result') split = won === 0 ? 92 : 8;
    else if (!secret) split = UI.splitFor(t);
    $('#match .ring').style.setProperty('--split', split + '%');

    if (phase !== 'result') [0, 1].forEach(side => {
      const count = halves[side].querySelector('.votes');
      if (!secret && count.dataset.n !== String(t[side])) {
        if (t[side]) { count.classList.remove('bump'); void count.offsetWidth; count.classList.add('bump'); }
        count.dataset.n = t[side];
      }
      const what = m.twist === 'voteout' ? 'against' : t[side] === 1 ? 'vote' : 'votes';
      count.replaceChildren(secret ? '?' : String(t[side]), h('small', {}, secret ? 'votes' : what));
      const ul = halves[side].querySelector('.wall');
      const seen = new Map([...ul.children].map(li => [li.dataset.k, li]));
      ul.replaceChildren(...(secret ? [] : walls[side]).map(v => {
        const k = v.uid + (v.allin ? '!' : '');
        return seen.get(k) || h('li' + (v.allin ? '.allin' : ''), { 'data-k': k }, v.name);
      }));
    });
    if (secret) $('#howto').textContent = `${plural(ballot.size, 'vote')} in. Type 1 or 2`;
  }

  setInterval(() => {
    if (screen === 'picks' && dirty) { dirty = false; drawPicks(); }
    if (screen !== 'match' || !game || !game.match) return;
    const clock = $('#clock');
    if (deadline) {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      if (left <= 0) closeVote();
      else {
        if (clock.textContent !== String(left) && left <= 5 && phase !== 'result') { Sfx.tick(); if (arena) arena.nervous(true); }
        if (left > 5 && arena) arena.nervous(false);
        clock.textContent = left; clock.classList.toggle('low', left <= 5);
      }
    }
    clock.hidden = !deadline;
    if (dirty) { dirty = false; drawMatch(); }
  }, 150);

  /* ---------- Bracket ---------- */
  function drawBracket() {
    const name = i => i === null ? '…' : game.match && game.match.twist === 'blind' && phase !== 'result' && (i === game.match.a || i === game.match.b) ? '?' : game.songs[i].title;
    const m = game.match;
    if (game.format === 'king') {
      $('#bracket-title').textContent = 'Winner stays on';
      $('#bracket-body').replaceChildren(h('ol.past', {}, game.history.length ? game.history.map(r =>
        h('li', {}, h('b', {}, game.songs[r.winner].title), ` beat ${game.songs[r.loser].title}`)) : h('li', {}, 'No rounds played yet.')));
      return;
    }
    $('#bracket-body').replaceChildren(...game.rounds.map((round, r) => h('section.round', {}, h('h3', {}, Game.roundName(round.length)),
      h('ul', {}, round.map((x, i) => {
        const now = m && m.r === r && m.i === i;
        const row = s => h('span' + (x.w === null || s === null ? '' : x.w === s ? '.win' : '.out'), {}, name(s));
        return h('li.tie' + (now ? '.now' : ''), {}, row(x.a), r === 0 && x.b === null ? h('span', {}, 'Skips this round') : row(x.b));
      })))));
  }
  const toggleBracket = () => {
    const d = $('#bracket');
    if (d.open) return d.close();
    drawBracket(); d.showModal();
    const now = d.querySelector('.now');
    if (now) now.scrollIntoView({ block: 'center', inline: 'center' });
  };
  $('#show-bracket').onclick = toggleBracket;
  $('#close-bracket').onclick = toggleBracket;

  /* ---------- Final ---------- */
  function finish() {
    const s = game.songs[game.champion];
    const top = Game.leaderboard(game, 10);
    const path = game.history.filter(r => r.winner === game.champion);
    const called = Object.values(game.picks).filter(p => p.song === game.champion).map(p => p.name);
    const text = [`${s.title} by ${s.artist} won the Earfight.`,
      ...top.slice(0, 3).map((e, i) => `${i + 1}. ${e.name}, ${plural(e.points, 'point')}`)].join('\n');
    store.del('game');
    store.set('past', [{ at: Date.now(), winner: s, songs: game.songs, top: top.slice(0, 3).map(e => ({ name: e.name, points: e.points })) },
      ...(store.get('past') || [])].slice(0, 30));
    const side = won || 0;
    const copy = h('button', { type: 'button', async onclick() {
      try { await navigator.clipboard.writeText(text); this.textContent = 'Copied'; } catch (e) { prompt('Copy this:', text); }
    } }, 'Copy result');
    const link = s.src === 'yt' ? `https://www.youtube.com/watch?v=${s.id}` : `https://www.deezer.com/track/${s.id}`;
    const el = $('#final');
    el.className = 'screen ' + (side ? 'green' : 'pink');
    el.replaceChildren(
      h('section.champ', {}, h('div.record', {}, h('div.disc.gold', {}, h('i')), h('div.cover', {}, cover(s))), h('h2' + (s.title.length > 18 ? '.long' : ''), { lang: lang(s.title) }, s.title),
        h('p', {}, `${s.artist} wins it all.`, s.by && ` Brought by ${s.by.name}.`),
        called.length ? h('p', {}, `Called it from the start: ${called.slice(0, 6).join(', ')}${called.length > 6 ? ` and ${called.length - 6} more` : ''}.`) : null),
      h('aside', {},
        top.length ? h('div', {}, h('h3', {}, 'Best ears in chat'), h('ol', {}, top.map(e => h('li', {}, h('span', {}, e.name), h('span', {}, plural(e.points, 'point')))))) : null,
        h('div', {}, h('h3', {}, 'It beat'), h('ul', {}, path.map(r => h('li', {}, h('span', {}, game.songs[r.loser].title),
          h('span', {}, r.voters ? `${Math.max(...r.tally)} to ${Math.min(...r.tally)}` : '')))))),
      h('footer', {},
        h('button.big', { type: 'button', onclick: toSetup }, 'New game'), copy,
        h('a', { href: 'games.html', style: 'color:inherit;font-weight:700' }, 'My games'),
        h('a', { href: link, target: '_blank', rel: 'noopener', style: 'color:inherit;font-weight:700' }, `Hear it in full on ${s.src === 'yt' ? 'YouTube' : 'Deezer'}`)));
    step++; setPhase('');
    show('final');
    arena = Arena.on(el);
    if (arena) arena.shower(7);
    Sfx.bell(3);
    decks[0].unload(); decks[1].unload();
    if (s.src === 'dz') decks[0].load(s).then(() => decks[0].play({ rate: 1, seconds: 0 })).catch(() => {});
  }

  /* ---------- Keys ---------- */
  addEventListener('keydown', e => {
    if (screen === 'setup' || screen === 'final' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.code === 'KeyB' && screen === 'match') return toggleBracket();
    if ($('#bracket').open) return;
    if (e.code === 'KeyH' && screen === 'match') toggleBar();
    else if (e.code === 'Space' && !/^(BUTTON|INPUT)$/.test(e.target.tagName)) { e.preventDefault(); next(); }
  });
  // Without this, Space would press the last clicked button instead of moving on.
  $('.bar').addEventListener('click', e => { if (e.detail && e.target.tagName === 'BUTTON') e.target.blur(); });

  /* ---------- Start up ---------- */
  drawRules();
  drawLineup();
  $('#channel').value = set.channel;
  if (set.channel && !/^#channel=/.test(location.hash)) twitch.connect(set.channel);
  const saved = store.get('game');
  if (saved && saved.songs && saved.champion === null) {
    $('#unfinished').hidden = false;
    $('#carry-on').onclick = () => { $('#unfinished').hidden = true; game = saved; startMatch(); };
    $('#drop-game').onclick = () => { store.del('game'); $('#unfinished').hidden = true; };
  }
  goStep(openHash());
  // A link to this page from this page only changes the part after the #.
  addEventListener('hashchange', () => { if (screen === 'setup' && location.hash) goStep(openHash()); });
})();
