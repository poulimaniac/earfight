/* The Twitch connection, against a pretend Twitch. Run with: node --test test/chat.test.js */
const test = require('node:test'), assert = require('node:assert');
const Chat = require('../js/chat.js');

let lines = [];
class FakeSocket {
  constructor() { lines.push(this); this.readyState = 0; this.sent = []; }
  open() { this.readyState = 1; this.onopen && this.onopen(); }
  send(t) { this.sent.push(t); }
  close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose && this.onclose(); }
  say(t) { this.onmessage && this.onmessage({ data: t + '\r\n' }); }
}
globalThis.WebSocket = FakeSocket;
const chatLine = (name, text, tags = '') => `@badge-info=;badges=;display-name=${name};id=1;mod=0;${tags}user-id=77 :${name.toLowerCase()}!x@x.tmi.twitch.tv PRIVMSG #chan :${text}`;
function start(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  lines = [];
  const got = [], states = [], chat = new Chat.TwitchChat(m => got.push(m), s => states.push(s));
  chat.connect('chan');
  t.after(() => chat.disconnect());
  return { chat, got, states, tick: ms => t.mock.timers.tick(ms) };
}
const live = s => { s.open(); s.say('@room-id=1 :tmi.twitch.tv ROOMSTATE #chan'); };

test('joins without a login and hears votes', t => {
  const { got, states } = start(t);
  live(lines[0]);
  assert.match(lines[0].sent[1], /^NICK justinfan\d+$/);
  assert.equal(lines[0].sent[2], 'JOIN #chan');
  assert.equal(states.at(-1), 'live');
  lines[0].say(chatLine('Maria', '1') + '\r\n' + chatLine('Νίκος', 'το 2 : καλύτερο'));
  assert.deepEqual(got.map(m => [m.name, m.text]), [['Maria', '1'], ['Νίκος', 'το 2 : καλύτερο']]);
});
test('knows the streamer and moderators', t => {
  const { got } = start(t);
  live(lines[0]);
  lines[0].say('@badges=broadcaster/1;display-name=Boss;mod=0;user-id=1 :boss!b@b PRIVMSG #chan :!next');
  assert.equal(got[0].mod, true);
});
test('answers Twitch when it asks if we are there', t => {
  start(t); live(lines[0]);
  lines[0].say('PING :tmi.twitch.tv');
  assert.equal(lines[0].sent.at(-1), 'PONG :tmi.twitch.tv');
});
test('says so when the channel does not exist', t => {
  const { states, tick } = start(t);
  lines[0].open(); tick(8001);
  assert.equal(states.at(-1), 'missing');
});
test('comes back by itself after a lost connection', t => {
  const { got, states, tick } = start(t);
  live(lines[0]); lines[0].close();
  assert.equal(states.at(-1), 'lost');
  tick(1001); live(lines[1]);
  assert.equal(states.at(-1), 'live');
  lines[1].say(chatLine('Maria', '2'));
  assert.equal(got.length, 1);
});
test('back from another app: replaces a line that went dead silently', t => {
  const { chat, got, tick } = start(t);
  live(lines[0]);
  chat.check(); tick(3001);
  assert.equal(lines.length, 2);
  live(lines[1]); lines[1].say(chatLine('Maria', '1'));
  assert.equal(got.length, 1);
});
test('back from another app: keeps a line that still works', t => {
  const { chat, tick } = start(t);
  live(lines[0]);
  chat.check(); lines[0].say(':tmi.twitch.tv PONG tmi.twitch.tv :earfight'); tick(3001);
  assert.equal(lines.length, 1);
});
test('back from another app: reopens at once if the phone closed the line', t => {
  const { chat, states, tick } = start(t);
  live(lines[0]); lines[0].close();
  chat.check();
  assert.equal(lines.length, 2);
  live(lines[1]); tick(20000);
  assert.equal(lines.length, 2); // and the old retry doesn't open a third
  assert.equal(states.at(-1), 'live');
});
test('accepts a channel name in any form', () => {
  for (const x of ['Poul_Maniac', '@poul_maniac', 'https://www.twitch.tv/poul_maniac?x=1', ' poul_maniac ']) assert.equal(Chat.cleanChannel(x), 'poul_maniac');
  assert.equal(Chat.cleanChannel('two words'), null);
});
