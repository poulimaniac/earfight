/* Where viewers look a song up. There's no server, so chat carries the song to the streamer: this page writes the line to paste. */
(function () {
  'use strict';
  const { h, img, listen, stopListening } = UI;
  const $ = s => document.querySelector(s);
  const channel = Chat.cleanChannel(decodeURIComponent(location.hash.slice(1)));
  $('#for').textContent = channel ? `For the battle on ${channel}.` : 'For the battle on stream.';
  if (channel) $('#open').href = `https://www.twitch.tv/popout/${channel}/chat`; else $('#open').hidden = true;

  function choose(s) {
    stopListening();
    $('#line').textContent = `!song ${s.title.slice(0, 80)} #${s.src}${s.id}${s.at ? '@' + s.at : ''}`;
    $('#picked').textContent = s.title;
    $('#copy').textContent = 'Copy';
    $('#done').hidden = false;
    $('#done').scrollIntoView({ block: 'nearest' });
  }
  const row = s => h('div.song', {}, img(s.cover), h('div', {}, h('b', {}, s.title), h('small', {}, s.artist)),
    s.src === 'dz' ? h('button', { type: 'button', 'aria-label': `Listen to ${s.title}`, onclick() { listen(this, s); } }, 'Listen') : h('span'),
    h('button.add', { type: 'button', 'aria-label': `Choose ${s.title}`, onclick: () => choose(s) }, 'Choose'));
  let job = 0;
  $('#find').onsubmit = async e => {
    e.preventDefault();
    const q = $('#q').value.trim(), my = ++job;
    if (!q) return;
    $('#done').hidden = true; $('#found').replaceChildren(); $('#say').textContent = 'Looking…';
    try {
      const link = Sources.readLink(q);
      if (link && link.kind === 'bad') throw new Error(link.why);
      if (link && !['yt', 'dztrack', 'apple', 'spotify'].includes(link.kind)) throw new Error('That is a whole playlist. Send one song.');
      const list = link && link.kind === 'spotify' ? await Sources.searchSongs(await Sources.spotifyTitle(link.id))
        : link ? await Sources.openLink(link) : await Sources.searchSongs(q);
      if (my !== job) return;
      $('#say').textContent = list.length ? '' : 'Nothing found. Try the artist and the title.';
      $('#found').replaceChildren(...list.map(row));
    } catch (err) { if (my === job) $('#say').textContent = err.message; }
  };
  $('#copy').onclick = async () => {
    const text = $('#line').textContent;
    try { await navigator.clipboard.writeText(text); $('#copy').textContent = 'Copied'; } catch (e) { prompt('Copy this:', text); }
  };
})();
