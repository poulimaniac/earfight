const test = require('node:test');
const assert = require('node:assert');
const G = require('../js/game.js');
const C = require('../js/chat.js');

const songs = n => Array.from({ length: n }, (_, i) => ({ src: 'dz', id: String(i), title: 'S' + i, artist: 'A' }));
const opts = o => ({ format: 'bracket', twists: [], twistRate: 0, ...o });

for (const format of ['bracket', 'king']) {
  test(`${format}: every size from 2 to 64 crowns one song after n-1 matches`, () => {
    for (let n = 2; n <= 64; n++) {
      const g = G.createGame(songs(n), opts({ format }));
      const out = new Set();
      while (G.nextMatch(g)) {
        const { a, b } = g.match;
        assert.ok(a !== b && a !== null && b !== null && !out.has(a) && !out.has(b));
        const side = Math.random() < .5 ? 0 : 1;
        out.add(side ? a : b);
        const last = g.match.isFinal;
        G.settle(g, new G.Ballot(), side);
        assert.strictEqual(g.champion !== null, last);
      }
      assert.strictEqual(out.size, n - 1);
      assert.ok(!out.has(g.champion));
    }
  });
}

test('one vote each, changes count, all in is locked and worth three', () => {
  const b = new G.Ballot();
  b.cast('u', 'U', 0); b.cast('u', 'U', 0); b.cast('u', 'U', 1);
  assert.deepStrictEqual(b.tally(), [0, 1]);
  b.cast('u', 'U', 1, true);
  assert.strictEqual(b.cast('u', 'U', 0), false);
  assert.deepStrictEqual(b.tally(), [0, 3]);
});

test('vote it out flips the winner, ties have none', () => {
  assert.strictEqual(G.survivor([5, 2], null), 0);
  assert.strictEqual(G.survivor([5, 2], 'voteout'), 1);
  assert.strictEqual(G.survivor([2, 2], 'voteout'), null);
});

test('points: majority, all in, double, song bringer, champion pick', () => {
  const list = songs(2);
  const g = G.createGame(list, opts());
  G.nextMatch(g);
  g.match.twist = 'double';
  list[g.match.a].by = { uid: 'dj', name: 'DJ' };
  g.picks.p = { song: g.match.a, name: 'P' };
  const b = new G.Ballot();
  b.cast('x', 'X', 0, true); b.cast('y', 'Y', 0); b.cast('z', 'Z', 1);
  G.settle(g, b, 0);
  assert.strictEqual(g.ears.x.points, 6);
  assert.strictEqual(g.ears.y.points, 2);
  assert.strictEqual(g.ears.z.points, 0);
  assert.strictEqual(g.ears.dj.points, 2);
  assert.strictEqual(g.ears.p.points, 5);
  assert.ok(g.allins.x);
});

test('blind is never drawn for videos, vote it out never in the final', () => {
  const list = songs(2); list[0].src = 'yt';
  for (let i = 0; i < 300; i++) {
    const g = G.createGame(list, opts({ twists: ['blind', 'voteout', 'secret'], twistRate: 1 }));
    assert.strictEqual(G.nextMatch(g).twist, 'secret');
  }
});

test('chat lines', () => {
  const p = G.parseChat;
  assert.deepStrictEqual(p('1'), { type: 'vote', side: 0 });
  assert.deepStrictEqual(p('222 \u{E0000}'), { type: 'vote', side: 1 });
  assert.strictEqual(p('12'), null);
  assert.strictEqual(p('2 songs left'), null);
  assert.deepStrictEqual(p('!allin 2'), { type: 'vote', side: 1, allin: true });
  assert.deepStrictEqual(p('!pick 7'), { type: 'pick', n: 7 });
  assert.strictEqual(p('!song Τρύπες Γιορτή').query, 'Τρύπες Γιορτή');
});

test('twitch lines and channel names', () => {
  const m = C.parseLine('@badges=broadcaster/1;display-name=Kos;mod=0;user-id=9 :kos!kos@kos.tmi.twitch.tv PRIVMSG #chan :1 :) ok');
  assert.strictEqual(m.cmd, 'PRIVMSG'); assert.strictEqual(m.trail, '1 :) ok'); assert.strictEqual(m.tags['user-id'], '9');
  assert.strictEqual(C.cleanChannel('https://www.twitch.tv/Some_One?x=1'), 'some_one');
  assert.strictEqual(C.cleanChannel('bad name!'), null);
});

test('one vote per battle when votes are final', () => {
  const b = new G.Ballot(true);
  assert.equal(b.cast('a', 'A', 0, false), true);
  assert.equal(b.cast('a', 'A', 1, false), false);
  assert.equal(b.cast('a', 'A', 1, true), false);
  assert.deepEqual(b.tally(), [1, 0]);
  assert.equal(b.cast('a', 'A', 0, true), true);
  assert.deepEqual(b.tally(), [3, 0]);
  b.clear(); // the next battle
  assert.equal(b.cast('a', 'A', 1, false), true);
  assert.deepEqual(b.tally(), [0, 1]);
});

test('songs from chat: a name, a link, or a link in a sentence', () => {
  const p = G.parseChat, song = q => ({ type: 'song', query: q });
  assert.deepEqual(p('!song toto africa'), song('toto africa'));
  assert.deepEqual(p('!song https://youtu.be/dQw4w9WgXcQ please'), song('https://youtu.be/dQw4w9WgXcQ'));
  assert.deepEqual(p('!song my song www.youtube.com/watch?v=dQw4w9WgXcQ'), song('www.youtube.com/watch?v=dQw4w9WgXcQ'));
  assert.deepEqual(p('!song Africa #dz3129775'), song('Africa #dz3129775')); // the line song.html writes
  for (const l of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtu.be/dQw4w9WgXcQ', 'https://www.deezer.com/track/3135553', 'https://music.apple.com/us/album/x/1?i=2', 'https://open.spotify.com/intl-el/track/4cOdK2wGLETKBW3PvgPWqT?si=a']) {
    assert.deepEqual(p(l), song(l)); assert.deepEqual(p(`play this ${l} please`), song(l));
  }
  for (const x of ['https://example.com/a', 'i love youtube', '1 youtube']) assert.equal(p(x), null);
});
