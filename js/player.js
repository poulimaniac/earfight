/* One Deck per side. play() resolves when the clip is over or gets stopped. */
(function (root) {
  'use strict';
  let volume = 0.7;
  const decks = [], FADE = 260;
  const changed = () => { if (root.Player.onchange) root.Player.onchange(); };

  class Deck {
    constructor() { this.run = this.loads = this.fader = 0; this.level = 1; this.spot = null; this.audio = new Audio(); this.audio.preload = 'auto'; decks.push(this); }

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
              if (e.data === 1 && this.guessed && this.yt.getDuration()) this.yt.seekTo(this.start(), true); // now its length is known
              if (e.data === 1) this.refit();
              if (e.data === 0 && this.end) this.end();
              // someone used the buttons inside the video itself
              else if (e.data === 2 && this.state === 'playing') this.hold();
              else if (e.data === 1 && this.state === 'paused') this.go();
            },
          },
        });
      });
    }

    /* YouTube places the picture once and can get it wrong, leaving a black bar on one side.
       A size change of one pixel makes it measure again. */
    refit() {
      const f = this.yt && this.yt.getIframe && this.yt.getIframe();
      if (!f) return;
      f.style.width = 'calc(100% - 1px)';
      setTimeout(() => { f.style.width = ''; }, 150);
    }
    /* Where a video starts: where the host or the link says for this song, then the host's usual spot, or else a guess
       at the first chorus, about a quarter in. Deezer's clips are already cut from a well-known part. */
    start() {
      const long = this.yt.getDuration ? this.yt.getDuration() : 0, at = this.song.at, usual = root.Player.startAt;
      this.guessed = !long && at == null;
      if (at != null) return long ? Math.min(at, Math.max(0, long - 5)) : at;
      if (typeof usual === 'number' && (!long || usual < long - 20)) return usual;
      return !long ? 40 : long < 75 ? 0 : Math.min(70, Math.max(25, Math.round(long * .27)));
    }

    /* Sound comes and goes softly, so switching songs doesn't click */
    loud(level) {
      this.level = level;
      this.audio.volume = volume * level;
      if (this.yt && this.yt.setVolume) this.yt.setVolume(volume * level * 100);
    }
    fade(to, then) {
      clearInterval(this.fader);
      const from = this.level, t0 = Date.now();
      this.fader = setInterval(() => {
        const u = Math.min(1, (Date.now() - t0) / FADE);
        this.loud(from + (to - from) * u);
        if (u < 1) return;
        clearInterval(this.fader); this.fader = 0;
        if (then) then();
      }, 25);
    }
    silence() {
      clearInterval(this.fader); this.fader = 0;
      this.audio.pause();
      if (this.yt && this.yt.pauseVideo) this.yt.pauseVideo();
    }
    now() { return this.song.src === 'yt' ? (this.yt && this.yt.getCurrentTime ? this.yt.getCurrentTime() : 0) : this.audio.currentTime; }

    /* opts: { seconds (0 = to the end), rate, resume (carry on from where it was interrupted), rest (and only play what was left of the clip) } */
    async play(opts) {
      this.stop();
      const run = ++this.run;
      const live = () => run === this.run;
      const bad = () => new Error(`"${this.song.title}" won't play here.`);
      const spot = opts.resume ? this.spot : null;
      if (this.song.src === 'yt') {
        if (this.broken || !this.yt || !this.yt.playVideo) throw bad();
        this.loud(0);
        this.yt.setPlaybackRate(opts.rate > 1 ? 1.5 : opts.rate < 1 ? 0.75 : 1);
        if (!spot) this.yt.seekTo(this.start(), true);
        else { this.guessed = false; if (Math.abs(this.now() - spot.at) > 1.5) this.yt.seekTo(spot.at, true); }
        this.yt.playVideo();
      } else {
        const a = this.audio;
        if (!this.urlTime || Date.now() - this.urlTime > 6e5) { // the address stops working after a while
          const url = await Sources.freshPreview(this.song.id).catch(() => { throw bad(); });
          if (!live()) return;
          a.src = url; this.urlTime = Date.now();
        }
        a.currentTime = spot && !(spot.at > a.duration - 2) ? spot.at : 0;
        a.preservesPitch = a.webkitPreservesPitch = false;
        a.playbackRate = a.defaultPlaybackRate = opts.rate || 1;
        clearInterval(this.fader); this.fader = 0; this.loud(0);
        try { await a.play(); } catch (e) { this.urlTime = 0; if (live()) throw bad(); return; }
      }
      if (!live()) return;
      this.fade(1);
      await new Promise((resolve, reject) => {
        this.end = resolve;
        this.fail = () => reject(bad());
        this.audio.onended = resolve;
        this.full = opts.seconds ? opts.seconds * 1000 : 0;
        this.left = spot && opts.rest ? spot.left : opts.seconds ? opts.seconds * 1000 : 0;
        this.go();
      });
      if (live()) { this.stop(); this.spot = null; } // played to the end: next time from the start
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
    length() { return (this.song.src === 'yt' ? this.yt && this.yt.getDuration && this.yt.getDuration() : this.audio.duration) || 0; }
    /* Jump to another part. The clip then plays its full time from there. */
    seek(at) {
      if (!this.state) return;
      at = Math.max(0, Math.min(at, this.length() - 1));
      this.guessed = false;
      if (this.song.src === 'yt') this.yt.seekTo(at, true); else this.audio.currentTime = at;
      clearTimeout(this.timer);
      this.left = this.full;
      if (this.state === 'playing') this.go();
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
      if (this.state) { // interrupted: remember the spot
        if (this.state === 'playing') this.hold();
        const at = this.now();
        this.spot = at > .5 ? { at, left: this.left } : null;
        this.fade(0, () => this.silence());
      } else if (!this.fader) this.silence();
      clearTimeout(this.timer);
      this.state = '';
      const end = this.end;
      this.end = this.fail = null;
      if (end) end();
      changed();
    }

    unload() {
      this.stop(); this.silence();
      this.spot = null; this.urlTime = 0;
      this.loads++;
      this.broken = false;
      if (this.yt) { try { this.yt.destroy(); } catch (e) {} this.yt = null; }
    }
  }

  function setVolume(v) {
    volume = v;
    for (const d of decks) d.loud(d.level);
  }
  root.Player = { Deck, setVolume, startAt: 'auto' };
})(window);
