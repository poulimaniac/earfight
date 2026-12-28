/* Game rules. No DOM and no network in here, so it can be tested in Node. */
(function (root) {
  'use strict';

  const TWISTS = {
    blind:   { name: 'Blind',          rule: 'Titles and covers stay hidden until the vote is in.' },
    secret:  { name: 'Secret ballot',  rule: 'Nobody sees the count until time runs out.' },
    voteout: { name: 'Vote it out',    rule: 'Vote for the song you want gone.' },
    fast:    { name: 'Chipmunk',       rule: 'Both songs play too fast.' },
    slow:    { name: 'Syrup',          rule: 'Both songs play too slow.' },
    flash:   { name: 'Five seconds',   rule: 'Five seconds of each song. That is all you get.' },
    double:  { name: 'Double points',  rule: 'A good vote is worth twice as much.' },
  };
  const ALLIN_WEIGHT = 3;
  const PICK_POINTS = 5;
  const BRINGER_POINTS = 2;

  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* One vote per person. Changing your mind is fine, unless you went all in. */
  class Ballot {
    /* final: the first vote stands. The same person can still go all in on the side they chose. */
    constructor(final) { this.votes = new Map(); this.final = !!final; }
    cast(uid, name, side, allin) {
      const old = this.votes.get(uid);
      if (old && this.final && !(allin && old.side === side)) return false;
      if (old && old.allin) return false;
      if (old && old.side === side && !allin) return false;
      this.votes.set(uid, { name, side, allin: !!allin });
      return true;
    }
    tally() {
      const t = [0, 0];
      for (const v of this.votes.values()) t[v.side] += v.allin ? ALLIN_WEIGHT : 1;
      return t;
    }
    get size() { return this.votes.size; }
    clear() { this.votes.clear(); }
  }

  function buildBracket(count, rng) {
    let size = 2;
    while (size < count) size *= 2;
    const order = shuffle([...Array(count).keys()], rng);
    const pairs = [];
    const full = count - size / 2;
    for (let i = 0; i < size / 2; i++) {
      pairs.push(i < full ? { a: order.pop(), b: order.pop(), w: null }
                          : { a: order.pop(), b: null, w: null });
    }
    const rounds = [shuffle(pairs, rng)];
    for (let n = size / 4; n >= 1; n /= 2) {
      rounds.push(Array.from({ length: n }, () => ({ a: null, b: null, w: null })));
    }
    const g = { rounds };
    rounds[0].forEach((m, i) => { if (m.b === null) advance(g, 0, i, m.a); });
    return rounds;
  }

  function advance(game, r, i, song) {
    game.rounds[r][i].w = song;
    const next = game.rounds[r + 1];
    if (next) next[i >> 1][i % 2 ? 'b' : 'a'] = song;
  }

  function createGame(songs, opts, rng) {
    rng = rng || Math.random;
    const game = {
      songs, opts,
      format: opts.format,
      rounds: null, queue: null, king: null, streak: 0,
      match: null, history: [],
      ears: {}, picks: {}, allins: {},
      rematchUsed: false, vetoUsed: false,
      champion: null,
    };
    if (opts.format === 'king') {
      game.queue = shuffle([...songs.keys()], rng);
      game.king = game.queue.shift();
    } else {
      game.rounds = buildBracket(songs.length, rng);
    }
    return game;
  }

  function roundName(matches) {
    if (matches === 1) return 'Final';
    if (matches === 2) return 'Semi-final';
    if (matches === 4) return 'Quarter-final';
    return 'Round of ' + matches * 2;
  }

  function drawTwist(game, isFinal, rng) {
    const { twists, twistRate } = game.opts;
    if (!twists.length || !twistRate) return null;
    if (game.history.length === 0 && twistRate < 1) return null; // let chat learn the basics first
    if (rng() >= twistRate) return null;
    const m = game.match;
    const hasVideo = [m.a, m.b].some(i => game.songs[i].src === 'yt');
    const pool = twists.filter(t =>
      !(isFinal && t === 'voteout') &&
      !(hasVideo && t === 'blind') &&       // a video gives itself away
      t !== game.lastTwist);
    if (!pool.length) return null;
    return game.lastTwist = pool[Math.floor(rng() * pool.length)];
  }

  /* Sets up game.match and returns it, or returns null when there is a champion. */
  function nextMatch(game, rng) {
    rng = rng || Math.random;
    game.match = null;
    let isFinal;
    if (game.format === 'king') {
      if (!game.queue.length) { game.champion = game.king; return null; }
      isFinal = game.queue.length === 1;
      const n = game.history.length + 1;
      game.match = { a: game.king, b: game.queue[0], label: `Challenger ${n} of ${game.songs.length - 1}` };
    } else {
      outer:
      for (let r = 0; r < game.rounds.length; r++) {
        const round = game.rounds[r];
        for (let i = 0; i < round.length; i++) {
          if (round[i].w !== null) continue;
          isFinal = round.length === 1;
          const name = roundName(round.length);
          game.match = { a: round[i].a, b: round[i].b, r, i,
                         label: isFinal ? name : `${name}, ${i + 1} of ${round.length}` };
          break outer;
        }
      }
      if (!game.match) { game.champion = game.rounds[game.rounds.length - 1][0].w; return null; }
    }
    game.match.isFinal = isFinal;
    game.match.twist = drawTwist(game, isFinal, rng);
    return game.match;
  }

  /* Which side survives, going by the count. null means a tie. */
  function survivor(tally, twist) {
    if (tally[0] === tally[1]) return null;
    const most = tally[0] > tally[1] ? 0 : 1;
    return twist === 'voteout' ? 1 - most : most;
  }

  function ear(game, uid, name) {
    const e = game.ears[uid] || (game.ears[uid] = { name, points: 0, streak: 0, right: 0, votes: 0 });
    e.name = name;
    return e;
  }

  /* Locks the result in: points, bracket, history. side = the surviving side. */
  function settle(game, ballot, side) {
    const m = game.match;
    const tally = ballot.tally();
    const crowd = tally[0] === tally[1] ? side : (tally[0] > tally[1] ? 0 : 1);
    const mult = m.twist === 'double' ? 2 : 1;
    for (const [uid, v] of ballot.votes) {
      const e = ear(game, uid, v.name);
      e.votes++;
      const stake = (v.allin ? ALLIN_WEIGHT : 1) * mult;
      if (v.side === crowd) {
        e.right++; e.streak++;
        e.points += stake + (e.streak % 3 === 0 ? 1 : 0);
      } else {
        e.streak = 0;
        if (v.allin) e.points = Math.max(0, e.points - stake);
      }
      if (v.allin) game.allins[uid] = true;
    }
    const winner = side === 0 ? m.a : m.b;
    const loser = side === 0 ? m.b : m.a;
    const by = game.songs[winner].by;
    if (by) ear(game, by.uid, by.name).points += BRINGER_POINTS;

    game.history.push({ winner, loser, tally, side, label: m.label, twist: m.twist, voters: ballot.size });
    if (game.format === 'king') {
      game.queue.shift();
      game.streak = winner === game.king ? game.streak + 1 : 1;
      game.king = winner;
    } else {
      advance(game, m.r, m.i, winner);
    }
    if (m.isFinal) {
      game.champion = winner;
      for (const [uid, p] of Object.entries(game.picks)) {
        if (p.song === winner) ear(game, uid, p.name).points += PICK_POINTS;
      }
    }
    game.match = null;
  }

  function leaderboard(game, n) {
    return Object.values(game.ears)
      .filter(e => e.points > 0)
      .sort((a, b) => b.points - a.points || b.right - a.right || a.name.localeCompare(b.name))
      .slice(0, n);
  }

  function rematchNeeded(voters) { return Math.max(2, Math.ceil(voters * 0.4)); }

  /* Turns a chat line into something the game understands, or null. */
  const LINK = /(?:https?:\/\/|www\.)\S+|(?:youtu\.be|(?:music\.|m\.)?youtube\.com|(?:www\.)?deezer\.com|music\.apple\.com|open\.spotify\.com)\/\S+/i;
  function parseChat(raw) {
    // Chat apps add invisible characters so people can send the same line twice.
    const text = raw.replace(/[\u{E0000}-\u{E007F}\u200B-\u200D\u2060\u034F\uFEFF]/gu, '').trim();
    let m;
    if ((m = /^(?:(1+)|(2+))$/.exec(text))) return { type: 'vote', side: m[1] ? 0 : 1 };
    if ((m = /^!?(left|right)$/i.exec(text))) return { type: 'vote', side: /left/i.test(m[1]) ? 0 : 1 };
    if ((m = /^!all-?in\s+([12])$/i.exec(text))) return { type: 'vote', side: m[1] - 1, allin: true };
    if ((m = /^!pick\s+#?(\d{1,2})$/i.exec(text))) return { type: 'pick', n: +m[1] };
    if (/^!rematch$/i.test(text)) return { type: 'rematch' };
    if (/^!next$/i.test(text)) return { type: 'next' };
    const link = LINK.exec(text);
    if ((m = /^!song\s+(.{2,300})$/i.exec(text))) return { type: 'song', query: link ? link[0] : m[1].trim() };
    // A bare link counts too, whatever is written around it.
    if ((m = link) && /(youtu\.?be|deezer|apple|spotify)\./i.test(m[0].replace('youtu.be', 'youtube.'))) return { type: 'song', query: m[0] };
    return null;
  }

  const api = { TWISTS, ALLIN_WEIGHT, PICK_POINTS, BRINGER_POINTS, Ballot, createGame, nextMatch,
                survivor, settle, leaderboard, rematchNeeded, roundName, parseChat, shuffle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Game = api;
})(this);
