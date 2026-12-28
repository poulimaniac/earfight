/* One Deck per side. play() resolves when the clip is over or gets stopped. */
(function (root) {
  'use strict';
  let volume = 0.7;
  const decks = [];
  const changed = () => { if (root.Player.onchange) root.Player.onchange(); };

  class Deck {
    constructor() { this.run = this.loads = 0; this.audio = new Audio(); this.audio.preload = 'auto'; decks.push(this); }

    /* mount: element that shows a YouTube player. Only used for videos. */
    async load(song, mount) {
      this.unload();
      this.song = song;
      const load = this.loads; // stopping the music must not stop a video from loading
      if (song.src !== 'yt') return;
      const YT = await Sources.youtubeApi();
      if (load !== this.loads) return;
      const slot = document.createElement('div');
      mount.replaceChildren(slot);
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('YouTube took too long to load.')), 15000);
        this.yt = new YT.Player(slot, {
          width: '100%', height: '100%', videoId: song.id,
          playerVars: { controls: 1, rel: 0, playsinline: 1, origin: location.origin },
          events: {
            onReady: () => { clearTimeout(t); resolve(); },
            onError: () => { clearTimeout(t); this.broken = true; if (this.fail) this.fail(); resolve(); },
            onStateChange: e => {
              if (e.data === 0 && this.end) this.end();
              // someone used the buttons inside the video itself
              else if (e.data === 2 && this.state === 'playing') this.hold();
              else if (e.data === 1 && this.state === 'paused') this.go();
            },
          },
        });
      });
    }

    /* opts: { seconds (0 = to the end), rate, from } */
    async play(opts) {
      this.stop();
      const run = ++this.run;
      const live = () => run === this.run;
      const bad = () => new Error(`"${this.song.title}" won't play here.`);
      if (this.song.src === 'yt') {
        if (this.broken || !this.yt || !this.yt.playVideo) throw bad();
        this.yt.setVolume(volume * 100);
        this.yt.setPlaybackRate(opts.rate > 1 ? 1.5 : opts.rate < 1 ? 0.75 : 1);
        this.yt.seekTo(opts.from || 0, true);
        this.yt.playVideo();
      } else {
        const url = await Sources.freshPreview(this.song.id).catch(() => { throw bad(); });
        if (!live()) return;
        const a = this.audio;
        a.src = url;
        a.preservesPitch = a.webkitPreservesPitch = false;
        a.playbackRate = a.defaultPlaybackRate = opts.rate || 1;
        a.volume = volume;
        try { await a.play(); } catch (e) { if (live()) throw bad(); return; }
      }
      if (!live()) return;
      await new Promise((resolve, reject) => {
        this.end = resolve;
        this.fail = () => reject(bad());
        this.audio.onended = resolve;
        this.left = opts.seconds ? opts.seconds * 1000 : 0;
        this.go();
      });
      if (live()) this.stop();
    }

    /* The clip's own clock, which waits while the music is paused */
    go() {
      this.state = 'playing'; this.since = Date.now();
      if (this.left) this.timer = setTimeout(() => { if (this.end) this.end(); }, this.left);
      changed();
    }
    hold() {
      this.state = 'paused'; clearTimeout(this.timer);
      if (this.left) this.left = Math.max(1, this.left - (Date.now() - this.since));
      changed();
    }
    pause() {
      if (this.state !== 'playing') return;
      this.hold();
      if (this.song.src === 'yt') this.yt.pauseVideo(); else this.audio.pause();
    }
    resume() {
      if (this.state !== 'paused') return;
      this.go();
      if (this.song.src === 'yt') this.yt.playVideo(); else this.audio.play().catch(() => {});
    }

    stop() {
      this.run++;
      clearTimeout(this.timer);
      this.state = '';
      this.audio.pause();
      if (this.yt && this.yt.pauseVideo) this.yt.pauseVideo();
      const end = this.end;
      this.end = this.fail = null;
      if (end) end();
      changed();
    }

    unload() {
      this.stop();
      this.loads++;
      this.broken = false;
      if (this.yt) { try { this.yt.destroy(); } catch (e) {} this.yt = null; }
    }
  }

  function setVolume(v) {
    volume = v;
    for (const d of decks) {
      d.audio.volume = v;
      if (d.yt && d.yt.setVolume) d.yt.setVolume(v * 100);
    }
  }
  root.Player = { Deck, setVolume };
})(window);
