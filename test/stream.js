/* Plays a whole 32-song game the way a busy stream would, in a real browser with a stand-in for Twitch,
   and checks every count and every winner against its own sums.

   npm install --no-save playwright ws && node test/stream.js [seed]
   Songs are looked up on Deezer and YouTube for real, so it needs the internet. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { WebSocketServer } = require('ws');

let seed = +process.argv[2] || 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const began = Date.now();
let checks = 0; const wrong = [];
const check = (ok, what) => { checks++; if (!ok) { wrong.push(what); console.log('WRONG:', what); } };

/* The site */
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const site = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});

/* Twitch */
const irc = new WebSocketServer({ port: 0 }), lines = new Set();
let joins = 0;
irc.on('connection', s => {
  s.on('message', m => { if (/^JOIN/.test(m)) { joins++; lines.add(s); s.send('@room-id=1 :tmi.twitch.tv ROOMSTATE #chan\r\n'); } });
  s.on('close', () => lines.delete(s));
});
const line = (who, text) => `@display-name=${who};mod=0;user-id=id_${who} :${who.toLowerCase()}!u@u.tmi.twitch.tv PRIVMSG #chan :${text}\r\n`;
const say = (who, text) => lines.forEach(s => s.send(line(who, text)));
const flood = all => { for (let i = 0; i < all.length; i += 7) { const part = all.slice(i, i + 7).map(a => line(...a)).join(''); lines.forEach(s => s.send(part)); } }; // Twitch bundles lines too

(async () => {
  await new Promise(r => site.listen(0, r));
  const url = `http://localhost:${site.address().port}/play.html`;
  const browser = await chromium.launch({ args: ['--disable-3d-apis', '--autoplay-policy=no-user-gesture-required'] });
  // This checks the counting, not the picture, so no 3D. Reduced motion leaves out the knockout pauses, so 31 battles take a minute instead of half an hour.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(p => { window.EARFIGHT_IRC = 'ws://localhost:' + p; }, irc.address().port);
  const page = await ctx.newPage();
  page.on('pageerror', e => check(false, 'page error: ' + e.message));
  page.on('dialog', d => d.accept());
  const phase = p => page.waitForFunction(p => p.includes(document.querySelector('#match').dataset.phase), [].concat(p), { timeout: 15000 });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('earfight.game')));
  const counts = () => page.$$eval('#match .votes', v => v.map(e => parseInt(e.textContent)));
  const go = () => page.click('#go');

  /* 1. Forty viewers send songs for 32 places, some of them twice */
  await page.goto(url + '#channel=chan');
  await page.waitForFunction(() => /^Connected/.test(document.querySelector('#chat-status').textContent));
  const ids = await page.evaluate(async () => (await Sources.deezerPlaylist('867825522')).map(s => s.id));
  const links = ids.slice(0, 38).map((id, i) => (i % 3 ? '' : '!song ') + `https://www.deezer.com/track/${id}`);
  links.splice(4, 0, 'https://youtu.be/dQw4w9WgXcQ', '!song https://www.youtube.com/watch?v=9bZkp7q19f0');
  await page.click('#tab-2');
  for (const [i, l] of links.entries()) {
    say('fan' + i, l);
    if (i % 5 === 0) say('fan' + i, `https://www.deezer.com/track/${ids[39]}`); // second song: over the limit
    await sleep(60);
  }
  await page.waitForFunction(() => document.querySelector('#lineup-count').textContent === '32/32', null, { timeout: 40000 });
  await sleep(1500);
  let list = await page.evaluate(() => JSON.parse(localStorage.getItem('earfight.songs')));
  check(list.length === 32, `lineup holds ${list.length}, not 32`);
  check(new Set(list.map(s => s.by.uid)).size === 32, 'someone got two songs in');
  check(new Set(list.map(s => s.src + s.id)).size === 32, 'a song is in twice');
  check(list.every(s => links[+s.by.name.slice(3)].includes(s.id)), 'a song is under the wrong name');
  console.log('Songs: 32 in, from 32 different viewers. The rest were turned away.');

  /* 2. The knockout: 16, 8, 4, 2, 1 */
  await page.click('#tab-3'); await page.click('#start'); await page.click('#first');
  const crowd = Array.from({ length: 300 }, (_, i) => 'viewer' + i), allinUsed = new Set(), out = new Set(), rounds = {}, twists = {};
  let slowest = 0, votes = 0;
  for (let n = 1; n <= 31; n++) {
    await phase(['play1']); await go(); await phase(['play2']); await go(); await phase(['vote']);
    await page.waitForFunction(() => !/stays in/.test(document.querySelector('.says').textContent)); // the last battle's words are gone
    const says = await page.textContent('.says');
    let against = says.includes('Vote it out'), secret = says.includes('Secret ballot');
    const tw = (/^([^.]+)\./.exec(says) || [])[1]; if (tw) twists[tw] = (twists[tw] || 0) + 1;
    await page.waitForFunction(() => document.querySelector('#match .round').textContent);
    const label = await page.textContent('#match .round'); const r = label.split(' · ')[0]; rounds[r] = (rounds[r] || 0) + 1;

    const lean = 0.25 + rnd() * 0.5, tie = n === 5 || n === 20, sum = [0, 0], box = [];
    const here = crowd.filter(() => rnd() < 0.8); if (here.length % 2) here.pop();
    here.forEach((who, i) => {
      const side = tie ? i % 2 : rnd() < lean ? 0 : 1, all = !tie && !allinUsed.has(who) && rnd() < 0.03;
      if (all) allinUsed.add(who);
      sum[side] += all ? 3 : 1; votes++;
      box.push([who, all ? `!allin ${side + 1}` : ['1', '2'][side].repeat(1 + (i % 9 === 0) * 2)]); // "111" counts as 1
      if (rnd() < 0.3) box.push([who, String(2 - side)]);          // changes their mind: not allowed
      if (rnd() < 0.3) box.push([who, String(side + 1)]);          // votes again
      if (rnd() < 0.3) box.push([who, ['lol', '12', '3', '1 love this', 'https://youtu.be/dQw4w9WgXcQ', '!pick 4', '😂'][i % 7]]);
    });
    const cut = n === 9 || n === 23;                               // Twitch hangs up in the middle of a vote
    const t0 = Date.now();
    if (cut) {
      const half = box.length >> 1, j = joins;
      flood(box.slice(0, half)); await sleep(150);
      lines.forEach(s => s.terminate());
      while (joins === j) await sleep(50);
      flood(box.slice(half));
    } else flood(box);
    if (!secret) {
      await page.waitForFunction(s => [...document.querySelectorAll('#match .votes')].map(e => parseInt(e.textContent)).join() === s, sum.join(), { timeout: 5000 }).catch(() => {});
      check((await counts()).join() === sum.join(), `battle ${n}: screen says ${await counts()}, really ${sum}`);
      if (!cut) slowest = Math.max(slowest, Date.now() - t0);
    } else await sleep(400);

    if (sum[0] === sum[1]) {
      await go(); await phase('overtime');
      sum[0] = sum[1] = 0; const again = here.slice(0, 101).map((who, i) => { const s = i % 5 < 2 ? 0 : 1; sum[s]++; return [who, String(s + 1)]; });
      flood(again); await sleep(400);
    }
    if (n === 13) { // the browser is reloaded halfway: same battle, nothing lost
      await page.reload(); await page.click('#carry-on'); await phase(['play1']);
      while (!lines.size) await sleep(50);
      await go(); await phase('play2'); await go(); await phase('vote');
      await sleep(300); // the words are redrawn a moment after the clock starts
      against = (await page.textContent('.says')).includes('Vote it out'); // twists are drawn again
      sum[0] = 3; sum[1] = 1; flood([['a', '1'], ['b', '1'], ['c', '1'], ['d', '2']]); await sleep(400);
    }
    await go(); await phase('result');
    await page.waitForFunction(s => [...document.querySelectorAll('#match .votes')].map(e => parseInt(e.textContent)).join() === s, sum.join(), { timeout: 3000 }).catch(() => {});
    const won = (sum[0] > sum[1] ? 0 : 1) ^ against;
    check((await counts()).join() === sum.join(), `battle ${n}: final count ${await counts()}, really ${sum}`);
    const was = await saved();
    const at = was.rounds.findIndex(r => r.some(x => x.w === null)), spot = was.rounds[at].findIndex(x => x.w === null);
    const m = { ...was.rounds[at][spot], r: at, i: spot }; // the first battle without a winner
    check((await page.textContent('#match .scene')).toLowerCase().includes(was.songs[m.a].title.toLowerCase()), `battle ${n}: the screen shows another song`);
    const [winner, loser] = won ? [m.b, m.a] : [m.a, m.b];
    check(!out.has(m.a) && !out.has(m.b), `battle ${n}: a beaten song came back`);
    out.add(loser);
    await go();
    await page.waitForFunction(k => { const g = JSON.parse(localStorage.getItem('earfight.game')); return !g || g.champion != null || (g.history || []).length >= k; }, n);
    const now = await saved();
    if (now) check(now.rounds[m.r][m.i].w === winner, `battle ${n}: the wrong song went through`);
    if (n === 31) {
      await page.waitForSelector('#final:not([hidden])');
      check((await page.textContent('#final')).includes(was.songs[winner].title), 'the final screen names another winner');
      console.log('Winner:', was.songs[winner].title, '- sent by', was.songs[winner].by.name);
    }
  }
  check(Object.values(rounds).join() === '16,8,4,2,1', 'rounds were ' + JSON.stringify(rounds));
  check(out.size === 31, `${out.size} songs went out, not 31`);
  console.log('Battles per round:', rounds, '\nTwists that came up:', twists);
  console.log(`${votes} viewers' votes counted. Slowest count after a flood: ${slowest} ms. Hang-ups: 2. Reloads: 1.`);
  console.log(wrong.length ? `${wrong.length} of ${checks} checks FAILED` : `All ${checks} checks passed.`, `${Math.round((Date.now() - began) / 1000)} seconds.`);
  await browser.close(); process.exit(wrong.length ? 1 : 0);
})().catch(e => { console.log('STOPPED:', e.message); process.exit(1); });
