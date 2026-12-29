/* Screens and the running of a match. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  const { h, plural, lang, store, listen, stopListening } = UI;
  const LOOKS = World.PLACES;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- Saved state ---------- */
  const set = Object.assign({
    size: 32, format: 'bracket', clip: 20, voteTime: 25, startAt: 'auto', twistRate: 0.4,
    twists: Object.keys(Game.TWISTS), switching: false, sounds: true, allin: true, rematch: true, veto: true, chatSongs: true, perViewer: 1,
    channel: '', volume: 70, look: 'stage',
  }, store.get('settings'));
  // Browsers that saved the old default of 16 move to 32 once. Picking 16 again after that sticks.
  if (!set.v) { if (set.size === 16) set.size = 32; set.v = 2; }
  // The same for the place: City was only the first default.
  if (set.v < 3) { if (set.look === 'city') set.look = 'stage'; set.v = 3; }
  let songs = store.get('songs') || [];
  const saveSettings = () => store.set('settings', set);

  let game = null;
  let screen = 'setup';
  let step_ = 1;
  const world = World.get();
  let lobby = false;
  function show(name) {
    screen = document.body.dataset.screen = name;
    stopListening();
    for (const m of $$('main')) m.hidden = m.id !== name;
    if (name === 'setup') { world.time(0, true); world.mount($('#hall')); world.view(lobby ? 'lobby' : 'wheel', true); drawWheel(); }
    scrollTo(0, 0);
  }

  /* ---------- Chat ---------- */
  let chatState = '';
  const twitch = new Chat.TwitchChat(onChat, (state, ch) => {
    const text = {
      connecting: `Connecting to ${ch}…`,
      live: `Connected to ${ch}. You don't have to be live.`,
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden) twitch.check(); });
  addEventListener('online', () => twitch.check());
  let chatTrouble = '';

  /* Shows the last few messages, so the streamer can see the connection works. */
  let heard = [];
  function drawHeard() {
    $('#heard').replaceChildren(...(heard.length ? heard.map(m => h('li', {}, h('b', {}, m.name), ' ', m.text))
      : [h('li.none', {}, 'Nothing yet. Keep this page on screen and write in your chat from another device. A phone stops listening when you switch apps.')]));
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
    $('#chat-status').textContent = 'Pretend chat is on: 60 made-up viewers who vote at random.';
    drawSums();
  };

  /* ---------- Steps ---------- */
  const STEPS = [1, 2, 3];
  function goStep(n) {
    step_ = n;
    $('#setup').dataset.step = n;
    stopListening();
    for (const i of STEPS) {
      $('#step-' + i).hidden = i !== n;
      if (i === n) $('#tab-' + i).setAttribute('aria-current', 'step'); else $('#tab-' + i).removeAttribute('aria-current');
    }
    $('#back').style.visibility = n === 1 ? 'hidden' : '';
    $('#next').hidden = n === 3;
    $('#next').textContent = n === 2 ? 'Rules' : 'Next';
    $('#start').hidden = n === 1;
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
    $('#no-chat').hidden = chatState === 'live' || practice.on;
    $('.heard').hidden = !practice.on && !set.channel;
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
    // Full? One press makes room.
    const bigger = [16, 32, 64].find(n => n > set.size);
    if (step_ === 2 && songs.length >= set.size && bigger) {
      const grow = () => $(`#step-2 input[data-of=size][value="${bigger}"]`).click();
      $('#start-note').append(' ', h('button.link.grow', { type: 'button', onclick: grow }, `Make room for ${bigger}`));
    }
    // In a small window the list is further down, so offer a shortcut.
    if (step_ === 2 && songs.length) $('#start-note').append(' ', h('button.link.jump', { type: 'button', onclick() { $('.lineup-box').scrollIntoView(); } }, 'See the list'));
    $('#start').disabled = songs.length < 2 || over > 0;
    $('#empty').hidden = step_ !== 2 || !songs.length && $('#undo').hidden;
    $('#empty').textContent = songs.length ? 'Remove all' : 'Undo';
  }

  /* ---------- Look ---------- */
  if (!LOOKS[set.look]) set.look = 'stage';
  function applyLook() { world.place(set.look); }
  applyLook();

  /* ---------- The ring: every song gets a screen ---------- */
  const small = s => s.cover.replace('500x500', '250x250');
  function drawWheel() {
    if (game && screen !== 'setup') {
      const out = new Set(game.history.map(r => r.loser));
      return world.wheel(game.songs.map((s, i) => ({ key: Sources.key(s), src: small(s), out: out.has(i) })));
    }
    const seats = Array.from({ length: Math.max(set.size, songs.length) }, (_, i) => songs[i] ? { key: Sources.key(songs[i]), src: small(songs[i]) } : null);
    world.wheel(seats);
    $('#lobby-count').replaceChildren(h('b', {}, songs.length), ` of ${set.size}`);
    const open = set.chatSongs && songs.length < set.size;
    $('#lobby-title').textContent = open ? 'Send your song!' : 'Songs are closed';
    $('#lobby-how').hidden = !open;
    $('#lobby-close').textContent = set.chatSongs ? 'Close songs' : 'Open songs again';
    $('#lobby-start').disabled = songs.length < 2 || songs.length > set.size;
    drawLobbySongs();
  }
  /* The host's list in the lobby: newest first, each with a way to throw it out */
  function drawLobbySongs() {
    const over = songs.length - set.size, box = $('#lobby-songs');
    $('#lobby-list').textContent = over > 0 ? `Songs (${over} too many)` : `Songs (${songs.length})`;
    $('#lobby-undo').hidden = $('#undo').hidden;
    if (!lobby || box.hidden) return;
    box.querySelector('ol').replaceChildren(...(songs.length ? songs.slice().reverse().map(songRow) : [h('li.empty', {}, 'Nothing yet. Songs from chat land here.')]));
  }
  function lobbySongs(open) { stopListening(); $('#lobby-songs').hidden = !open; $('#lobby-list').setAttribute('aria-expanded', open); drawLobbySongs(); }
  $('#lobby-list').onclick = () => lobbySongs($('#lobby-songs').hidden);
  $('#lobby-undo').onclick = () => $('#undo').click();
  /* The waiting room: what viewers see while songs come in */
  function setLobby(on) {
    lobby = on; document.body.classList.toggle('lobby', on); document.body.classList.remove('clean');
    lobbySongs(false);
    world.view(on ? 'lobby' : 'wheel'); drawWheel(); scrollTo(0, 0);
  }
  $('#show-lobby').onclick = () => setLobby(true);
  $('#lobby-back').onclick = () => setLobby(false);
  $('#lobby-start').onclick = () => $('#start').click();
  $('#lobby-close').onclick = () => { set.chatSongs = !set.chatSongs; saveSettings(); drawChatSongs(); drawWheel(); };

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
  const cover = s => h('img', { src: s.cover, alt: '', onerror() { this.style.visibility = 'hidden'; } });
  const thumb = s => UI.img(s.cover);
  const songText = (s, extra) => h('div', {}, h('b', { title: s.title }, s.title), h('small', {}, extra ? `${extra} · ` : '', s.artist));
  const hearBtn = s => s.src === 'dz' ? h('button', { type: 'button', 'aria-label': `Listen to ${s.title}`, onclick() { listen(this, s); } }, 'Listen') : h('span', {});

  /* Videos can start wherever the host likes. Empty means Earfight guesses the chorus. */
  const clock = n => n == null ? '' : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  const startBox = s => h('label.start', {}, 'Start at', h('input', { value: clock(s.at), placeholder: set.startAt === 'auto' ? 'Auto' : clock(set.startAt), inputmode: 'numeric', maxlength: 7, 'aria-label': `Start ${s.title} at, for example 1:05`, onchange() {
    const at = Sources.seconds(this.value);
    if (at == null) delete s.at; else s.at = at;
    store.set('songs', songs);
    drawLineup();
  } }));
  const songRow = s => h('li.song', {}, thumb(s), songText(s, s.by && `from ${s.by.name}`), s.src === 'yt' ? startBox(s) : hearBtn(s),
    h('button', { type: 'button', 'aria-label': `Remove ${s.title}`, onclick() {
      stopListening();
      const at = $('#lineup').scrollTop;
      replaceSongs(songs.filter(x => x !== s));
      $('#lineup').scrollTop = at;
      say(`Removed ${s.title}. Undo brings it back.`);
    } }, 'Remove'));

  function drawLineup() {
    store.set('songs', songs);
    $('#lineup-count').textContent = `${songs.length}/${set.size}`;
    const list = $('#lineup');
    const grew = songs.length - list.querySelectorAll('.song').length === 1;
    list.replaceChildren(...songs.map(songRow));
    if (!songs.length) list.append(h('li.empty', {}, h('b', {}, 'No songs yet'), h('p', {}, 'Open the lobby, search, or pick a ready-made lineup.')));
    if (grew) list.scrollTop = list.scrollHeight;
    $('.lineup-tools').hidden = !songs.length && $('#undo').hidden;
    for (const id of ['#share', '#clear', '#save']) $(id).disabled = !songs.length;
    if (screen === 'setup') drawWheel();
    markAdded();
    drawSums();
  }
  /* Search results say which songs are already in */
  function markAdded() {
    const have = new Set(songs.map(Sources.key)), full = songs.length >= set.size;
    for (const b of $$('#results [data-song]')) {
      const on = have.has(b.dataset.song);
      b.disabled = on || full;
      b.textContent = on ? 'Added' : full ? 'Full' : 'Add';
    }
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
  // The same two buttons in the bar at the bottom, which is always in sight
  $('#empty').onclick = () => $(songs.length ? '#clear' : '#undo').click();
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
        h('button.add', { type: 'button', 'data-song': Sources.key(s), onclick() { say(report(addSongs([s]))); } }, 'Add'))),
      ...(lists.length ? [h('h3', {}, 'Playlists')] : []),
      ...lists.map(p => h('div.song.list', {}, h('div', {}, h('b', {}, p.title), h('small', {}, `${plural(p.count, 'song')}${p.by ? `, by ${p.by}` : ''}`)),
        h('button.add', { type: 'button', onclick() { run(() => addLink({ kind: 'dzplaylist', id: p.id })); } }, 'Fill from this'))));
    const shut = () => { $('#results').replaceChildren(); box.value = ''; fit(); say(''); box.focus(); };
    if (found.length || lists.length) $('#results').prepend(h('button.link.shut', { type: 'button', onclick: shut }, 'Clear the search'));
    markAdded();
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
    // Several songs can share a title, so show what was found and let the host tap one.
    if (link && link.kind === 'spotify') return run(async () => { say('Asking Spotify…'); await search(await Sources.spotifyTitle(link.id), mine); });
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

  /* Songs from chat, looked up one at a time so Deezer keeps up */
  let queue = Promise.resolve(), waiting = 0;
  const asked = new Map(); // uid -> lookups under way
  function heardSong(text) { $('#song-news').textContent = $('#lobby-news').textContent = text; }
  function request(msg, query) {
    if (screen !== 'setup' || !set.chatSongs || waiting > 30) return;
    // Links only: a name typed by hand often finds the wrong song
    const link = Sources.readLink(query);
    if (!link) return heardSong(`${msg.name}, send a link to the song, not its name.`);
    if (!room()) return heardSong(`The lineup is full, so ${msg.name}'s song didn't fit.`);
    const has = songs.filter(s => s.by && s.by.uid === msg.uid).length + (asked.get(msg.uid) || 0);
    if (has >= set.perViewer) return;
    asked.set(msg.uid, (asked.get(msg.uid) || 0) + 1); waiting++;
    queue = queue.then(async () => {
      try {
        if (link.kind === 'bad') throw new Error(link.why);
        if (!['yt', 'dztrack', 'apple', 'spotify'].includes(link.kind)) throw new Error('That is a whole playlist, not a song.');
        const [song] = await Sources.openLink(link);
        if (!song) throw new Error('Nothing found.');
        if (screen !== 'setup') return;
        const n = songs.length;
        addSongs([{ ...song, by: { uid: msg.uid, name: msg.name } }]);
        heardSong(songs.length > n ? `${msg.name} added ${song.title} by ${song.artist}.` : `${msg.name} asked for ${song.title}, which is already in.`);
      } catch (e) { heardSong(`${msg.name}'s song wasn't added. ${e.message}`); } // they can try again
      finally { asked.set(msg.uid, asked.get(msg.uid) - 1); waiting--; await sleep(120); }
    });
  }
  /* The page where viewers look a song up */
  const songPage = () => new URL('song.html' + (set.channel ? '#' + set.channel : ''), location.href).href;
  for (const btn of [$('#copy-invite'), $('#lobby-invite')]) btn.onclick = async () => {
    const text = `Send your song: type !song and a YouTube link. No link? Pick it here: ${songPage()}`;
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied. Paste it in chat'; setTimeout(() => { btn.textContent = 'Copy a message for chat'; }, 3000); } catch (e) { prompt('Copy this:', text); }
  };
  function drawChatSongs() {
    $('#requests').checked = set.chatSongs;
    $('#chat-songs-on').hidden = !set.chatSongs;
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
    if (what === 'look' && LOOKS[value]) { set.look = value; saveSettings(); applyLook(); drawRules(); drawSums(); return songs.length > 1 ? 3 : 1; }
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
      return h('label.look-pick', {}, h('img', { src: `img/look-${k}.jpg`, alt: '', width: 960, height: 540 }), h('b', {}, name), input);
    }));
  }
  function drawRules() {
    drawPresets(); drawLooks();
    drawChatSongs();
    for (const el of $$('.opts')) {
      const key = el.dataset.key;
      el.replaceChildren(...el.dataset.opts.split(',').map(o => {
        const [raw, ...rest] = o.split(':'), label = rest.join(':');
        const val = isNaN(raw) ? raw : +raw;
        const input = h('input', { type: 'radio', name: key + (el.dataset.group || ''), 'data-of': key, value: raw, onchange() {
          set[key] = val; saveSettings(); drawTwists(); Player.startAt = set.startAt;
          for (const x of $$(`input[data-of=${key}]`)) x.checked = x.value === raw; // the lobby has some of the same choices
          drawPresets(); drawLineup(); } });
        input.checked = set[key] === val;
        return h('label', {}, input, label || raw);
      }));
    }
    const powers = {
      switching: 'Viewers can change their vote. When this is off, the first vote in each battle is final',
      allin: '!allin 1 or !allin 2 counts as three votes, once a game',
      rematch: '!rematch replays a round if 40% of voters want it, once a game',
      veto: 'You can overrule chat, once a game',
      sounds: 'Bell and ball sounds',
    };
    $('#powers').replaceChildren(...Object.entries(powers).map(([k, text]) => {
      const input = h('input', { type: 'checkbox', onchange() { set[k] = this.checked; Sfx.enabled = set.sounds; saveSettings(); } });
      input.checked = set[k];
      return h('label.check', {}, input, h('span', {}, text));
    }));
    drawTwists();
  }
  $('#requests').onchange = e => { set.chatSongs = e.target.checked; saveSettings(); drawChatSongs(); drawWheel(); };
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
    $('#pick-list').replaceChildren(...game.songs.map((s, i) => h('li', {}, h('span.n', {}, i + 1), s.cover ? thumb(s) : h('span.none'), songText(s), h('span.c', {}))));
    $('#pick-list').className = game.songs.length <= 8 ? 'few' : game.songs.length <= 16 ? 'some' : game.songs.length <= 32 ? 'lots' : 'many';
    dirty = true;
    setLobbyOff();
    show('picks');
    world.mount($('#picks')); world.view('wheel', true); drawWheel();
  };
  function setLobbyOff() { lobby = false; document.body.classList.remove('lobby', 'clean'); lobbySongs(false); }
  $('#first').onclick = () => startMatch();
  $('#picks-back').onclick = () => toSetup();
  function drawPicks() {
    const n = {};
    for (const p of Object.values(game.picks)) n[p.song] = (n[p.song] || 0) + 1;
    $$('#pick-list .c').forEach((el, i) => { el.textContent = n[i] ? plural(n[i], 'pick') : ''; });
  }

  /* ---------- Match ---------- */
  let stage = null;
  /* Every vote is a ball. In a secret vote they'd give the score away, so none fall. */
  function hit(side, allin, name) {
    if (game.match.twist === 'secret') return;
    world.drop(side, allin, name);
    if (phase !== 'play1' && phase !== 'play2') Sfx.ball(side, allin); // never over the music
    if (allin) stage.shout(`${name} is all in!`);
  }
  /* Announces the round when it's a special one. */
  function announce() {
    const m = game.match, tw = m.twist && Game.TWISTS[m.twist];
    if (tw) stage.announce(m.isFinal ? 'The final, with a twist' : 'This round has a twist', tw.name, tw.rule, 4.2);
    else if (m.isFinal) stage.announce('Last two standing', 'The final', '', 2.6);
  }
  const decks = [new Player.Deck(), new Player.Deck()];
  const ballot = new Game.Ballot();
  let phase = '', step = 0, deadline = 0, dirty = false, won = null, overtimeDone = false, coin = false;
  let wantRematch = new Set();
  let note = '';

  const voting = () => ['play1', 'play2', 'vote', 'overtime', 'stuck'].includes(phase);
  const canRematch = () => set.rematch && !game.rematchUsed;
  const song = side => game.songs[side ? game.match.b : game.match.a];

  function setPhase(p) { phase = $('#match').dataset.phase = p; dirty = true; extras(p === 'stuck'); drawSound(); } // no votes: the host has to pick

  function dress(side) {
    const s = song(side), hide = game.match.twist === 'blind' && phase !== 'result', video = s.src === 'yt' && !hide;
    return stage.dress(side, hide ? h('span.q', {}, '?') : video ? null : cover(s), hide ? `Song ${side + 1}` : s.title,
      hide ? [] : [s.artist, s.by && h('small', {}, `Brought by ${s.by.name}`),
        game.format === 'king' && side === 0 && game.streak > 0 && h('small', {}, `${plural(game.streak, 'win')} in a row`)], video);
  }

  function startMatch(replay) {
    if (!replay) {
      if (!Game.nextMatch(game)) return finish();
    }
    show('match');
    if (!stage) {
      stage = Stage.build($('#match .scene'));
      // With no keyboard there's no H key, so tapping the stage brings the controls back.
      stage.el.onclick = () => document.body.classList.remove('clean');
    } else { world.mount(stage.el); world.view('game', true); }
    world.time(game.history.length / Math.max(1, game.songs.length - 2)); drawWheel();
    const my = ++step;
    stage.clear();
    ballot.clear(); wantRematch = new Set();
    won = null; overtimeDone = coin = false; note = ''; deadline = 0;
    setPhase('play1');
    loading = [0, 1].map(side => decks[side].load(song(side), dress(side)).catch(e => { note = e.message; dirty = true; }));
    world.nervous(false); world.enter();
    announce();
    playBoth(my, loading);
  }

  const clip = () => ({
    seconds: game.match.twist === 'flash' ? 5 : set.clip,
    rate: { fast: 1.35, slow: 0.78 }[game.match.twist] || 1,
  });
  let skip = () => {}, turn = 0, loading = [];
  /* Skipping works at any moment: while the song loads, plays, or turned out to be broken. */
  async function playSide(side, my, ready, opts = clip()) {
    let over = false;
    const me = ++turn;
    decks.forEach(d => d.stop());
    for (const i of [0, 1]) stage.fighter(i).classList.remove('playing');
    const skipped = new Promise(r => { skip = () => { over = true; decks[side].stop(); r(); }; });
    await Promise.race([skipped, (async () => {
      await ready;
      if (over || my !== step || me !== turn) return;
      stage.fighter(side).classList.add('playing');
      if (phase !== 'result') world.dance(side);
      try { await decks[side].play(opts); }
      catch (e) { if (my === step && !over) { note = e.message; dirty = true; await sleep(2500); } }
    })()]);
    if (me !== turn) return; // another song took over
    stage.fighter(side).classList.remove('playing');
    if (phase !== 'result') world.dance(-1);
  }
  async function playBoth(my, loads, from = 0, again = false) {
    for (const side of [0, 1].slice(from)) {
      await playSide(side, my, loads[side], { ...clip(), resume: !(again && side === from), rest: true });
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
      ballot.clear(); world.enter();
      deadline = Date.now() + 15000;
      setPhase('overtime');
      Sfx.bell(2); stage.shout('Tied! Vote again', true);
      return;
    }
    if (side === null) { side = Math.random() < 0.5 ? 0 : 1; coin = true; }
    reveal(side);
  }

  async function reveal(side) {
    const my = ++step;
    decks.forEach(d => d.stop());
    won = side; deadline = 0;
    setPhase('ko'); // nothing can be pressed while the loser is in the air
    world.nervous(false);
    await world.knockout(side);
    if (my !== step) return;
    Sfx.knockout(); setTimeout(() => { if (my === step) Sfx.win(); }, World.calm ? 0 : 420);
    stage.fighter(1 - side).classList.add('out');
    stage.shout(verdict(), true);
    await sleep(World.calm ? 0 : 1900);
    if (my !== step) return;
    const wasBlind = game.match.twist === 'blind';
    setPhase('result');
    if (wasBlind) { // now everyone may see what was playing
      dress(0); dress(1);
      stage.fighter(1 - side).classList.add('out');
      if (song(side).src === 'yt') await decks[side].load(song(side), stage.fighter(side).querySelector('.cover')).catch(() => {});
      if (my !== step) return;
    }
    stage.fighter(side).classList.add('playing');
    decks[side].play({ rate: 1, seconds: 0 }).catch(() => {});
    if (my === step) dirty = true;
  }

  /* How the round was won */
  function verdict() {
    const t = ballot.tally(), hi = Math.max(...t), lo = Math.min(...t);
    if (coin) return 'Coin toss!';
    if (!ballot.size || Game.survivor(t, game.match.twist) !== won) return 'Streamer\'s call!';
    return hi >= 3 && lo === 0 ? 'Clean sweep!' : hi >= 3 && hi >= 2 * lo ? 'Knockout!' : hi - lo <= 1 ? 'By a hair!' : 'Wins on points!';
  }

  /* Shows the table as it will stand once this round is locked in. */

  /* The one button that always does the obvious next thing */
  function next() {
    if (screen === 'picks') return startMatch();
    if (screen !== 'match') return;
    if (phase === 'play1' || phase === 'play2') skip();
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

  /* ---------- Sound ---------- */
  const icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 256 256'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${d}"/>`; return s; };
// Icons: Phosphor, MIT licence, copyright (c) 2023 Phosphor Icons
  const PLAY = 'M240,128a15.74,15.74,0,0,1-7.6,13.51L88.32,229.65a16,16,0,0,1-16.2.3A15.86,15.86,0,0,1,64,216.13V39.87a15.86,15.86,0,0,1,8.12-13.82,16,16,0,0,1,16.2.3L232.4,114.49A15.74,15.74,0,0,1,240,128Z',
    PAUSE = 'M216,48V208a16,16,0,0,1-16,16H160a16,16,0,0,1-16-16V48a16,16,0,0,1,16-16h40A16,16,0,0,1,216,48ZM96,32H56A16,16,0,0,0,40,48V208a16,16,0,0,0,16,16H96a16,16,0,0,0,16-16V48A16,16,0,0,0,96,32Z',
    LOUD = 'M160,32.25V223.69a8.29,8.29,0,0,1-3.91,7.18,8,8,0,0,1-9-.56l-65.57-51A4,4,0,0,1,80,176.16V79.84a4,4,0,0,1,1.55-3.15l65.57-51a8,8,0,0,1,10,.16A8.27,8.27,0,0,1,160,32.25ZM60,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H60a4,4,0,0,0,4-4V84A4,4,0,0,0,60,80Zm126.77,20.84a8,8,0,0,0-.72,11.3,24,24,0,0,1,0,31.72,8,8,0,1,0,12,10.58,40,40,0,0,0,0-52.88A8,8,0,0,0,186.74,100.84Zm40.89-26.17a8,8,0,1,0-11.92,10.66,64,64,0,0,1,0,85.34,8,8,0,1,0,11.92,10.66,80,80,0,0,0,0-106.66Z',
    MUTE = 'M245.66,146.34a8,8,0,0,1-11.32,11.32L216,139.31l-18.34,18.35a8,8,0,0,1-11.32-11.32L204.69,128l-18.35-18.34a8,8,0,0,1,11.32-11.32L216,116.69l18.34-18.35a8,8,0,0,1,11.32,11.32L227.31,128ZM60,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H60a4,4,0,0,0,4-4V84A4,4,0,0,0,60,80Zm97.15-54.15a8,8,0,0,0-10-.16l-65.57,51A4,4,0,0,0,80,79.84v96.32a4,4,0,0,0,1.55,3.15l65.57,51a8,8,0,0,0,9,.56,8.29,8.29,0,0,0,3.91-7.18V32.25A8.27,8.27,0,0,0,157.12,25.85Z';
  /* Switching songs carries on from where each one was left, so they can be compared. Pressing the one that's playing starts it over.
     While the songs are being introduced the round goes on from there. */
  function playSong(side) {
    if (screen !== 'match' || phase === 'ko') return;
    note = ''; dirty = true;
    const again = decks[side].state === 'playing';
    if (decks[side].state === 'paused') return decks[side].resume();
    if (phase === 'play1' || phase === 'play2') {
      const my = ++step;
      setPhase('play' + (side + 1));
      return playBoth(my, loading, side, again);
    }
    const d = decks[side], spot = d.spot, gone = song(side).src === 'yt' && !(d.yt && d.yt.getIframe && d.yt.getIframe().isConnected); // a redraw drops the players
    playSide(side, step, gone ? d.load(song(side), stage.fighter(side).querySelector('.cover')).then(() => { d.spot = spot; }).catch(() => {}) : null,
      { ...(phase === 'result' ? { rate: 1, seconds: 0 } : clip()), resume: !again });
  }
  function togglePause() {
    const d = decks.find(d => d.state);
    if (d) d.state === 'paused' ? d.resume() : d.pause();
  }
  function setVolume(v) {
    set.volume = v; saveSettings();
    Player.setVolume(v / 100); Sfx.volume(v / 100);
    drawSound();
  }
  let loudness = set.volume || 70; // what unmuting goes back to
  const mute = () => { if (set.volume) { loudness = set.volume; setVolume(0); } else setVolume(loudness); };
  /* The same controls sit in the bar and on the final screen; only the bar has the two songs. */
  function soundControls(both) {
    return h('div.sound', {},
      both && [0, 1].map(i => h('button.replay', { type: 'button', 'data-replay': i, title: `Song ${i + 1}: carries on from where you left it. Press it again while it plays to start over.`, onclick: () => playSong(i) }, icon(PLAY), `Song ${i + 1}`)),
      h('button.pause', { type: 'button', title: 'Pause or resume (P)', onclick: togglePause }),
      h('span.seek', { title: 'Drag to any part of the song' }, h('span.at', {}, '0:00'),
        h('input', { type: 'range', min: 0, max: 30, step: 1, value: 0, disabled: true, 'aria-label': 'Part of the song',
          oninput() { dragging = true; drawTime(+this.value); },
          onchange() { dragging = false; jump(+this.value); this.blur(); } }), h('span.of', {}, '0:30')),
      h('span.vol', {}, h('button.mute', { type: 'button', onclick: mute }),
        h('input', { type: 'range', min: 0, max: 100, 'aria-label': 'Volume', oninput: e => setVolume(+e.target.value), onchange: e => e.target.blur() })));
  }
  /* The time bar follows whichever song is on */
  let dragging = false;
  function drawTime(at) {
    const d = decks.find(d => d.state), long = d ? Math.floor(d.length()) : 0;
    if (at === undefined) {
      if (dragging && long) return;
      dragging = false;
      at = long ? Math.min(long, Math.floor(d.now())) : 0;
    }
    for (const s of $$('.seek')) {
      const r = s.querySelector('input');
      r.disabled = !long;
      if (long) { r.max = long; s.querySelector('.of').textContent = clock(long); }
      r.value = at;
      r.style.setProperty('--at', (long ? at / long * 100 : 0) + '%');
      r.setAttribute('aria-valuetext', clock(at));
      s.querySelector('.at').textContent = clock(at);
    }
  }
  setInterval(() => { if (screen === 'match' || screen === 'final') drawTime(); }, 250);
  function jump(at) {
    const side = decks.findIndex(d => d.state);
    if (side < 0) return;
    decks[side].seek(at);
    // A video keeps the spot the host found for it, so it starts there in later rounds too.
    if (screen === 'match' && /^(play|vote|overtime)/.test(phase) && song(side).src === 'yt') { song(side).at = at; store.set('game', game); }
    drawTime(at);
  }
  let shown = '';
  function drawSound() {
    const on = decks.findIndex(d => d.state), paused = on >= 0 && decks[on].state === 'paused', now = [on, paused, set.volume, phase, screen].join();
    if (now === shown) return;
    shown = now;
    for (const s of $$('.sound')) {
      const p = s.querySelector('.pause'), m = s.querySelector('.mute'), v = s.querySelector('.vol input');
      p.disabled = on < 0; p.replaceChildren(icon(paused ? PLAY : PAUSE), paused ? 'Resume' : 'Pause');
      m.replaceChildren(icon(set.volume ? LOUD : MUTE)); m.setAttribute('aria-label', set.volume ? 'Mute' : 'Unmute'); m.title = (set.volume ? 'Mute' : 'Unmute') + ' (M)';
      v.value = set.volume; v.style.setProperty('--at', set.volume + '%');
      s.querySelectorAll('.replay').forEach((b, i) => { b.disabled = phase === 'ko'; b.classList.toggle('on', i === on); });
    }
  }
  Player.onchange = drawSound;
  $('#veto').onclick = () => {
    if (game.vetoUsed) return;
    game.vetoUsed = true;
    const side = 1 - won;
    world.enter(); dress(0); dress(1);
    // A redraw drops the video players, so load the new winner again.
    decks[side].load(song(side), stage.fighter(side).querySelector('.cover')).then(() => reveal(side), () => reveal(side));
  };
  $('#go').after(soundControls(true));
  Sfx.enabled = set.sounds; Player.startAt = set.startAt;
  setVolume(set.volume);
  const toggleBar = () => { document.body.classList.toggle('clean'); document.body.classList.remove('moving'); };
  // With the bar hidden, moving the mouse shows a button that brings it back
  let still;
  addEventListener('mousemove', () => {
    if (!document.body.classList.contains('clean')) return;
    document.body.classList.add('moving'); clearTimeout(still);
    still = setTimeout(() => document.body.classList.remove('moving'), 1800);
  });
  $('#peek').onclick = $('#lobby-hide').onclick = toggleBar;
  $('#hide-bar').onclick = toggleBar;
  /* Everything the host rarely needs waits behind one button. */
  function extras(open) { $('#extra').hidden = !open; $('#options').setAttribute('aria-expanded', open); }
  $('#options').onclick = () => extras($('#extra').hidden);
  $('#match .scene').addEventListener('click', () => extras(false));
  $('#quit').onclick = () => { if (confirm('End this game? The lineup is kept.')) toSetup(); };
  function toSetup() {
    step++; setPhase('');
    decks.forEach(d => d.unload());
    store.del('game'); game = null; document.body.classList.remove('clean');
    if ($('#bracket').open) $('#bracket').close();
    show('setup'); goStep(2);
  }

  function drawMatch() {
    const m = game.match, t = ballot.tally(), secret = m.twist === 'secret' && phase !== 'result';
    const tw = m.twist && Game.TWISTS[m.twist];
    stage.$('.round').textContent = m.label.replace(', ', ' · ');

    let msg = tw ? [h('b', {}, tw.name + '. '), tw.rule] : [];
    if (phase === 'overtime') msg = [h('b', {}, 'Tied! '), 'Everyone votes again.'];
    if (phase === 'stuck') msg = ['No votes came in. Pick the winner yourself, or give chat more time.'];
    if (phase === 'result') {
      const hi = Math.max(...t), lo = Math.min(...t), pick = Game.survivor(t, m.twist);
      const how = coin ? 'Decided by a coin toss.' : !ballot.size || pick === null ? 'Picked by the streamer.'
        : pick !== won ? 'The streamer overruled chat.' : `${hi} to ${lo}.`;
      msg = [h('b', {}, song(won).title + (m.isFinal ? ' wins it all. ' : ' stays in. ')), how];
    }
    // Trouble never hides a twist's rule: in "Vote it out" chat has to know what a vote means.
    const trouble = note || chatTrouble;
    if (trouble) msg = tw && /^(play|vote)/.test(phase) ? [...msg, ' ', trouble] : [trouble];

    if (secret && phase !== 'overtime') msg = [h('b', {}, tw.name + '. '), `${plural(ballot.size, 'vote')} in.`];
    if (phase === 'result' && canRematch() && wantRematch.size) msg.push(` !rematch ${wantRematch.size}/${Game.rematchNeeded(ballot.size)}`);
    stage.$('.says').replaceChildren(...msg);
    $('#go').textContent = { play1: 'Skip to song 2', play2: 'Skip to the vote', vote: 'Close the vote', overtime: 'Close the vote',
                             stuck: 'Give chat 15 s', ko: 'Next round', result: m.isFinal ? 'Crown the winner' : 'Next round' }[phase] || '';
    $('#go').disabled = phase === 'ko';
    $('#veto').disabled = game.vetoUsed || Game.survivor(t, m.twist) !== won; // nothing to overrule if chat didn't decide
    $('#veto').hidden = !set.veto;

    stage.score(t, m.twist === 'voteout' ? 'against' : '', secret);
  }

  setInterval(() => {
    if (screen === 'picks' && dirty) { dirty = false; drawPicks(); }
    if (screen !== 'match' || !game || !game.match) return;
    const clock = stage.$('.clock');
    if (deadline) {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      if (left <= 0) closeVote();
      else {
        if (clock.textContent !== String(left) && left <= 5 && phase !== 'result') { Sfx.tick(); world.nervous(true); }
        if (left > 5) world.nervous(false);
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
    $('#bracket-body').replaceChildren(...game.rounds.map((round, r) => h('section.round-col', {}, h('h3', {}, Game.roundName(round.length)),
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
    const copy = h('button', { type: 'button', async onclick() {
      try { await navigator.clipboard.writeText(text); this.textContent = 'Copied'; } catch (e) { prompt('Copy this:', text); }
    } }, 'Copy result');
    const link = s.src === 'yt' ? `https://www.youtube.com/watch?v=${s.id}` : `https://www.deezer.com/track/${s.id}`;
    const el = $('#final');
    const ring = h('div');
    el.replaceChildren(ring, h('div.champ-text', {},
      h('div', {}, h('h2' + (s.title.length > 18 ? '.long' : ''), { lang: lang(s.title) }, s.title),
        h('p.lead', {}, `${s.artist} wins it all.`, s.by && ` Brought by ${s.by.name}.`),
        called.length ? h('p', {}, `Called it from the start: ${called.slice(0, 6).join(', ')}${called.length > 6 ? ` and ${called.length - 6} more` : ''}.`) : null),
      h('div.cols', {},
        top.length ? h('div', {}, h('h3', {}, 'Best ears in chat'), h('ol', {}, top.slice(0, 8).map(e => h('li', {}, h('span', {}, e.name), h('span', {}, plural(e.points, 'point')))))) : null,
        h('div', {}, h('h3', {}, 'Knocked out'), h('ul', {}, path.map(r => h('li', {}, h('span', {}, game.songs[r.loser].title),
          h('span', {}, r.voters ? `${Math.max(...r.tally)} to ${Math.min(...r.tally)}` : '')))))),
      h('footer', {},
        h('button.big', { type: 'button', onclick: toSetup }, 'New game'), copy,
        h('a', { href: 'games.html' }, 'My games'),
        h('a', { href: link, target: '_blank', rel: 'noopener' }, `Hear it in full on ${s.src === 'yt' ? 'YouTube' : 'Deezer'}`)),
      s.src === 'dz' && soundControls()));
    step++; setPhase('');
    show('final');
    const solo = Stage.build(ring, { solo: true });
    solo.dress(0, cover(s));
    world.time(1, true); world.party(14);
    Sfx.champion();
    decks[0].unload(); decks[1].unload();
    if (s.src === 'dz') decks[0].load(s).then(() => decks[0].play({ rate: 1, seconds: 0 })).catch(() => {});
  }

  /* ---------- Keys ---------- */
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (screen === 'setup') {
      if (!lobby) return;
      if (e.code === 'KeyH') toggleBar();
      else if (e.code === 'Escape') { if ($('#lobby-songs').hidden) setLobby(false); else lobbySongs(false); }
      return;
    }
    if (e.code === 'KeyP') return togglePause();
    if (e.code === 'KeyM') return mute();
    if (screen === 'final') return;
    if (e.code === 'KeyB' && screen === 'match') return toggleBracket();
    if ($('#bracket').open) return;
    if (e.code === 'KeyH' && screen === 'match') toggleBar();
    else if (e.code === 'Space' && !/^(BUTTON|INPUT)$/.test(e.target.tagName)) { e.preventDefault(); next(); }
  });
  // Without this, Space would press the last clicked button instead of moving on.
  for (const bar of $$('.bar')) bar.addEventListener('click', e => { const b = e.target.closest('button'); if (e.detail && b) b.blur(); });

  /* Browsers keep the old page for a while after an update. Say so, instead of leaving the host to wonder. */
  const version = ((document.querySelector('script[src*="app.js"]') || {}).src || '').split('?v=')[1];
  fetch(location.pathname + '?fresh=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => {
    const live = (/app\.js\?v=(\d+)/.exec(t) || [])[1];
    if (live && +live > +version) $('#newer').hidden = false;
  }).catch(() => {});
  $('#newer button').onclick = () => location.reload();

  /* ---------- Start up ---------- */
  show('setup');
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
