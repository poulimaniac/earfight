/* Reads Twitch chat anonymously. Nothing to log in to, and it can't post. */
(function (root) {
  'use strict';
  const URL_ = () => root.EARFIGHT_IRC || 'wss://irc-ws.chat.twitch.tv:443';

  function parseLine(line) {
    const msg = { tags: {}, nick: '', cmd: '', params: [] };
    if (line[0] === '@') {
      const sp = line.indexOf(' ');
      for (const kv of line.slice(1, sp).split(';')) {
        const eq = kv.indexOf('=');
        msg.tags[kv.slice(0, eq)] = kv.slice(eq + 1);
      }
      line = line.slice(sp + 1);
    }
    if (line[0] === ':') {
      const sp = line.indexOf(' ');
      msg.nick = line.slice(1, sp).split('!')[0];
      line = line.slice(sp + 1);
    }
    const tr = line.indexOf(' :');
    if (tr >= 0) msg.trail = line.slice(tr + 2);
    const head = (tr >= 0 ? line.slice(0, tr) : line).split(' ');
    msg.cmd = head[0];
    msg.params = head.slice(1);
    return msg;
  }

  function cleanChannel(input) {
    const s = input.trim().toLowerCase()
      .replace(/^https?:\/\//, '').replace(/^(www\.|m\.)?twitch\.tv\//, '')
      .replace(/^[@#]/, '').split(/[/?#]/)[0];
    return /^[a-z0-9_]{2,25}$/.test(s) ? s : null;
  }

  class TwitchChat {
    constructor(onMessage, onStatus) {
      this.onMessage = onMessage; this.onStatus = onStatus;
      this.channel = null; this.ws = null; this.tries = 0;
    }
    connect(channel) {
      this.disconnect();
      this.channel = channel; this.tries = 0; this._open();
    }
    disconnect() {
      this.channel = null;
      clearTimeout(this.retry); this._drop();
    }
    /* Phones pause a page that isn't on screen, and the line can be dead afterwards without saying so.
       Asks Twitch for a sign of life and starts over if none comes. */
    check() {
      if (!this.channel) return;
      const ws = this.ws, since = this.heard;
      if (!ws || ws.readyState !== 1) { this.tries = 0; clearTimeout(this.retry); this._drop(); return this._open(); }
      ws.send('PING :earfight');
      clearTimeout(this.checkTimer);
      this.checkTimer = setTimeout(() => { if (this.ws === ws && this.heard === since) { this._drop(); this._open(); } }, 3000);
    }
    _drop() {
      clearTimeout(this.joinTimer); clearTimeout(this.checkTimer); clearInterval(this.beat);
      if (this.ws) { this.ws.onopen = this.ws.onclose = this.ws.onmessage = null; this.ws.close(); this.ws = null; }
    }
    _open() {
      const channel = this.channel;
      this.onStatus('connecting', channel);
      const ws = this.ws = new WebSocket(URL_());
      this.heard = Date.now();
      ws.onopen = () => {
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
        ws.send('NICK justinfan' + (10000 + Math.floor(Math.random() * 80000)));
        ws.send('JOIN #' + channel);
        // Twitch says nothing at all when a channel doesn't exist.
        this.joinTimer = setTimeout(() => this.onStatus('missing', channel), 8000);
      };
      clearInterval(this.beat);
      this.beat = setInterval(() => {
        if (Date.now() - this.heard > 90000) ws.close();
        else if (ws.readyState === 1 && Date.now() - this.heard > 45000) ws.send('PING :earfight');
      }, 15000);
      ws.onmessage = ev => {
        this.heard = Date.now() + Math.random(); // never the same twice
        for (const line of ev.data.split('\r\n')) if (line) this._line(line);
      };
      ws.onclose = () => {
        clearTimeout(this.joinTimer); clearInterval(this.beat);
        if (!this.channel) return;
        this.onStatus('lost', channel);
        this.retry = setTimeout(() => this._open(), Math.min(15000, 1000 * 2 ** this.tries++));
      };
    }
    _line(line) {
      const m = parseLine(line);
      if (m.cmd === 'PING') this.ws.send('PONG :' + (m.trail || ''));
      else if (m.cmd === 'RECONNECT') this.ws.close();
      else if (m.cmd === 'ROOMSTATE') {
        clearTimeout(this.joinTimer); this.tries = 0;
        this.onStatus('live', this.channel);
      } else if (m.cmd === 'PRIVMSG') {
        const badges = m.tags.badges || '';
        this.onMessage({
          uid: m.tags['user-id'] || m.nick,
          name: m.tags['display-name'] || m.nick,
          mod: m.tags.mod === '1' || /broadcaster\//.test(badges),
          text: (m.trail || '').replace(/^\u0001ACTION (.*)\u0001$/, '$1'),
        });
      }
    }
  }

  const NAMES = ['petros_gr', 'basslinebetty', 'tapehiss', 'oldgregg', 'vinylvera', 'sk8erhoi', 'quietstorm', 'ninjawaffle', 'kixx', 'mod_kat', 'yiannis99', 'dropd',
    'loudmarta', 'eleni_k', 'tinyrobot', 'bsideben', 'humbucker', 'nightbus7', 'maria_t', 'cowbellguy'];

  /* Pretend viewers, for trying the game without going live. */
  class PracticeChat {
    constructor(onMessage) { this.onMessage = onMessage; this.lean = 0.5; }
    start() {
      this.stop();
      this.timer = setInterval(() => {
        if (Math.random() < 0.02) this.lean = 0.25 + Math.random() * 0.5;
        const n = 1 + Math.floor(Math.random() * 60);
        const side = Math.random() < this.lean ? 1 : 2;
        const r = Math.random();
        const text = r < 0.02 ? '!allin ' + side : r < 0.05 ? '!pick ' + (1 + Math.floor(Math.random() * 16))
                   : r < 0.07 ? '!rematch' : String(side);
        this.onMessage({ uid: 'practice' + n, name: NAMES[n % 20] + (n < 20 ? '' : Math.floor(n / 20) + 1), mod: false, text });
      }, 260);
    }
    stop() { clearInterval(this.timer); this.timer = null; }
    get on() { return !!this.timer; }
  }

  root.Chat = { TwitchChat, PracticeChat, NAMES, cleanChannel, parseLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Chat;
})(typeof window !== 'undefined' ? window : globalThis);
