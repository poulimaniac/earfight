/* Where songs come from: Deezer (30-second previews) and YouTube (videos). No keys needed.
   A song is { src: 'dz'|'yt', id, title, artist, cover, by? } */
(function (root) {
  'use strict';

  let seq = 0;
  function jsonp(path) { return call(`https://api.deezer.com/${path}${path.includes('?') ? '&' : '?'}output=jsonp`, 'Deezer'); }
  function call(url, name) {
    return new Promise((resolve, reject) => {
      const cb = '__dz' + (++seq);
      const s = document.createElement('script');
      const done = () => { clearTimeout(t); s.remove(); root[cb] = () => {}; };
      const t = setTimeout(() => { done(); reject(new Error(`${name} took too long to answer. Try again.`)); }, 10000);
      root[cb] = d => {
        done();
        if (d && d.error) reject(new Error(d.error.code === 4 ? 'Deezer is busy. Wait a few seconds and try again.'
                                                             : 'Deezer could not find that.'));
        else resolve(d);
      };
      s.onerror = () => { done(); reject(new Error(`Could not reach ${name}. An ad blocker may be stopping it.`)); };
      s.src = `${url}&callback=${cb}`;
      document.head.append(s);
    });
  }

  const fromDeezer = (t, album) => ({
    src: 'dz', id: String(t.id), title: t.title_short || t.title, artist: t.artist.name,
    cover: `https://cdn-images.dzcdn.net/images/cover/${t.md5_image || (album || {}).md5_image}/500x500-000000-80-0-0.jpg`,
  });
  const playable = list => (list || []).filter(t => t.preview && t.artist);

  async function searchSongs(q, limit) {
    const d = await jsonp(`search?q=${encodeURIComponent(q)}&limit=${limit || 25}`);
    // Deezer lists the same song once per album it appeared on. Keep the first.
    const seen = new Set();
    return playable(d.data).map(t => fromDeezer(t)).filter(s => {
      const k = `${s.title}|${s.artist}`.toLowerCase();
      return !seen.has(k) && seen.add(k);
    }).slice(0, 6);
  }
  async function searchPlaylists(q) {
    const d = await jsonp(`search/playlist?q=${encodeURIComponent(q)}&limit=4`);
    return (d.data || []).filter(p => p.nb_tracks > 1)
      .map(p => ({ id: String(p.id), title: p.title, count: p.nb_tracks, by: (p.user || {}).name || '' }));
  }
  async function deezerPlaylist(id) {
    return playable((await jsonp(`playlist/${id}/tracks?limit=400`)).data).map(t => fromDeezer(t));
  }
  async function deezerAlbum(id) {
    const a = await jsonp(`album/${id}`);
    return playable(a.tracks.data).map(t => fromDeezer(t, a));
  }
  async function deezerArtist(id) {
    return playable((await jsonp(`artist/${id}/top?limit=50`)).data).map(t => fromDeezer(t));
  }
  async function deezerTrack(id) {
    const t = await jsonp(`track/${id}`);
    if (!t.preview) throw new Error('Deezer has no preview for that song.');
    return fromDeezer(t);
  }
  /* Apple tells us which song a link is; it then plays from Deezer. */
  async function appleSong(id) {
    const r = ((await call(`https://itunes.apple.com/lookup?id=${id}`, 'Apple Music')).results || [])[0];
    if (!r || !r.trackName) throw new Error('Apple Music could not find that song.');
    const [song] = await searchSongs(`${r.artistName} ${r.trackName.replace(/\s*[([].*$/, '')}`, 1);
    if (!song) throw new Error(`No playable version of ${r.trackName} was found.`);
    return song;
  }
  /* Spotify only gives out a song's title, so the artist is a best guess. */
  async function spotifyTitle(id) {
    let r;
    try { r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/track/' + id), { signal: AbortSignal.timeout(10000) }); }
    catch (e) { throw new Error('Could not reach Spotify. Try a YouTube link.'); }
    if (!r.ok) throw new Error('Spotify could not find that song.');
    return (await r.json()).title;
  }
  /* Preview links stop working after about 15 minutes, so get one right before playing. */
  async function freshPreview(id) {
    const t = await jsonp(`track/${id}`);
    if (!t.preview) throw new Error('no preview');
    return t.preview;
  }

  async function youtubeVideo(id) {
    let r;
    try { r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`); }
    catch (e) { throw new Error('Could not reach YouTube. Check your connection.'); }
    if (!r.ok) throw new Error('That YouTube video is private, removed, or blocked from other sites.');
    const d = await r.json();
    const channel = d.author_name.replace(/( - Topic|VEVO)$/, '');
    const clean = d.title.replace(/\s*[([](official|lyric|audio|video|music video|hd|4k|visuali[sz]er)[^)\]]*[)\]]/gi, '')
      .replace(/\s*[-–—|]\s*(official\b.*|(lyrics?|music|audio) video)$/i, '').trim();
    const m = /^(.{1,60}?)\s+[-–—]\s+(.+)$/.exec(clean);
    return { src: 'yt', id, title: m ? m[2] : clean, artist: m ? m[1] : channel,
             cover: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  }

  let ytReady;
  function youtubeApi() {
    return ytReady || (ytReady = new Promise((resolve, reject) => {
      if (root.YT && root.YT.Player) return resolve(root.YT);
      root.onYouTubeIframeAPIReady = () => resolve(root.YT);
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { ytReady = null; reject(new Error('Could not reach YouTube.')); };
      document.head.append(s);
    }));
  }

  /* YouTube's own player will list a playlist's videos (up to 200). */
  async function youtubePlaylistIds(list) {
    const YT = await youtubeApi();
    const box = document.createElement('div');
    box.className = 'offscreen';
    const slot = document.createElement('div');
    box.append(slot);
    document.body.append(box);
    let player;
    try {
      return await new Promise((resolve, reject) => {
        const until = Date.now() + 12000;
        player = new YT.Player(slot, {
          width: 320, height: 200, playerVars: { listType: 'playlist', list },
          events: { onReady: function poll() {
            const ids = player.getPlaylist && player.getPlaylist();
            if (ids && ids.length) resolve(ids);
            else if (Date.now() > until) reject(new Error('YouTube would not open that playlist. It has to be public or unlisted.'));
            else setTimeout(poll, 300);
          } },
        });
        setTimeout(() => reject(new Error('YouTube took too long to answer.')), 15000);
      });
    } finally {
      try { player.destroy(); } catch (e) {}
      box.remove();
    }
  }

  /* "75", "75s", "1m15s" and "1:15" are all 75. Anything else is null. */
  function seconds(text) {
    const t = text.trim();
    let m;
    if ((m = /^(?:(\d+):)?(\d+):(\d{1,2})$/.exec(t))) return (m[1] || 0) * 3600 + m[2] * 60 + +m[3];
    if (t && (m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t))) return (m[1] || 0) * 3600 + (m[2] || 0) * 60 + +(m[3] || 0);
    return null;
  }

  function readLink(text) {
    // The line song.html writes: a title for people, a number for us. Twitch can't mistake it for a link.
    const code = /#(dz|yt)([\w-]+)(?:@(\d+))?$/.exec(text.trim());
    if (code) return { kind: code[1] === 'dz' ? 'dztrack' : 'yt', id: code[2], ...(code[3] && { at: +code[3] }) };
    let u;
    try { u = new URL(/^https?:/i.test(text) ? text : 'https://' + text); } catch (e) { return null; }
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    const ID = /^[\w-]{11}$/;
    if (host === 'youtu.be' || host === 'youtube.com') {
      const v = host === 'youtu.be' ? u.pathname.slice(1)
        : u.searchParams.get('v') || (/^\/(?:shorts|live|embed)\/([\w-]{11})/.exec(u.pathname) || [])[1];
      const list = u.searchParams.get('list');
      const at = seconds(u.searchParams.get('t') || u.searchParams.get('start') || '');
      if (v && ID.test(v)) return { kind: 'yt', id: v, ...(at && { at }) };
      if (list && /^[\w-]+$/.test(list)) return { kind: 'ytlist', id: list };
      return { kind: 'bad', why: 'That YouTube link is not a video or a playlist.' };
    }
    if (host === 'deezer.com') {
      const m = /\/(track|playlist|album|artist)\/(\d+)/.exec(u.pathname);
      return m ? { kind: 'dz' + m[1], id: m[2] } : { kind: 'bad', why: 'That Deezer link is not a song, playlist, album or artist.' };
    }
    if (host.endsWith('deezer.com') || host === 'deezer.page.link')
      return { kind: 'bad', why: 'Open that short Deezer link first, then paste the full address.' };
    if (host === 'apple.com') {
      const id = u.searchParams.get('i') || (/\/song\/(?:[^/]+\/)?(\d+)/.exec(u.pathname) || [])[1];
      return id && /^\d+$/.test(id) ? { kind: 'apple', id } : { kind: 'bad', why: 'That Apple Music link is not a single song.' };
    }
    if (host.endsWith('spotify.com')) {
      const m = /\/track\/(\w{22})/.exec(u.pathname);
      return m ? { kind: 'spotify', id: m[1] } : { kind: 'bad', why: 'From Spotify, only links to single songs work. For a playlist, paste the song names, one per line.' };
    }
    if (/^https?:/i.test(text)) return { kind: 'bad', why: 'Only YouTube, Spotify, Apple Music and Deezer links work here.' };
    return null;
  }

  const openLink = l => ({
    yt: async (id, at) => [{ ...await youtubeVideo(id), ...(at && { at }) }],
    dztrack: async id => [await deezerTrack(id)], apple: async id => [await appleSong(id)],
    spotify: async id => searchSongs(await spotifyTitle(id), 1),
    dzplaylist: deezerPlaylist, dzalbum: deezerAlbum, dzartist: deezerArtist,
  })[l.kind](l.id, l.at);

  root.Sources = { searchSongs, searchPlaylists, deezerPlaylist, deezerTrack, freshPreview, youtubeVideo,
                   youtubeApi, youtubePlaylistIds, readLink, openLink, seconds, spotifyTitle,
                   key: s => s.src + s.id };
})(window);
