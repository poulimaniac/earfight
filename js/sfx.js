/* Sound effects, made on the spot so there are no files to load. */
(function (root) {
  'use strict';
  let ctx, out, level = 0.7, hiss;
  function ready() {
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      out = ctx.createGain(); out.connect(ctx.destination);
      hiss = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    out.gain.value = level * 0.55;
    return sfx.enabled && level > 0 && ctx.state !== 'closed';
  }
  function tone(type, from, to, secs, vol, wait = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + wait;
    o.type = type;
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + secs);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
    o.connect(g).connect(out); o.start(t); o.stop(t + secs + 0.02);
  }
  function noise(freq, secs, vol, pan = 0) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = hiss; f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
    s.connect(f).connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(out); } else g.connect(out);
    s.start(t, Math.random() * 0.2, secs);
  }
  function bell(wait) { [[1, 0.5], [2.76, 0.28], [5.4, 0.14], [1.51, 0.16]].forEach(([k, v]) => tone('sine', 620 * k, 616 * k, 1.5 / Math.sqrt(k), v, wait)); }
  /* A big hall: noise that dies away, used as an echo */
  let hall;
  function room() {
    if (hall) return hall;
    const n = ctx.sampleRate * 2.6, b = ctx.createBuffer(2, n, ctx.sampleRate), wet = ctx.createGain();
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let low = 0; for (let i = 0; i < n; i++) { low += (Math.random() * 2 - 1 - low) * .45; d[i] = low * Math.pow(1 - i / n, 3.2); } }
    hall = ctx.createConvolver(); hall.buffer = b; wet.gain.value = .5; hall.connect(wet).connect(out);
    return hall;
  }
  /* Brass from slightly detuned saws. The tone opens up and closes again, like players leaning into the note. */
  function brass(notes, wait, secs, vol) {
    const t = ctx.currentTime + wait, f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.Q.value = .6;
    f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(2300, t + .09); f.frequency.exponentialRampToValueAtTime(420, t + secs);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol / notes.length, t + .035); g.gain.setValueAtTime(vol / notes.length, t + secs * .45); g.gain.exponentialRampToValueAtTime(.0001, t + secs);
    f.connect(g); g.connect(out); g.connect(room());
    for (const n of notes) for (const cents of [-7, 6]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 440 * 2 ** ((n - 69) / 12); o.detune.value = cents;
      o.connect(f); o.start(t); o.stop(t + secs + .05);
    }
  }
  /* The hit under it: a drum you feel, and a cymbal that rings on */
  function hit(wait, vol, ring) {
    const t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(41, t + .28);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + 1);
    o.connect(g); g.connect(out); g.connect(room()); o.start(t); o.stop(t + 1.05);
    if (!ring) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), k = ctx.createGain();
    s.buffer = hiss; s.loop = true; f.type = 'highpass'; f.frequency.value = 5200;
    k.gain.setValueAtTime(.0001, t); k.gain.exponentialRampToValueAtTime(.2 * vol, t + .008); k.gain.exponentialRampToValueAtTime(.0001, t + ring);
    s.connect(f).connect(k); k.connect(out); k.connect(room()); s.start(t); s.stop(t + ring + .05);
  }
  let last = 0;
  const sfx = {
    enabled: true,
    volume(v) { level = v; if (out) out.gain.value = v * 0.55; },
    /* A ball landing: a wooden plop. A busy chat would turn into a drum roll, so they keep a little distance. */
    ball(side, heavy) {
      const now = performance.now();
      if ((!heavy && now - last < 90) || !ready()) return;
      last = now;
      const note = [1, 1.125, 1.25, 1.5, 1.667][Math.floor(Math.random() * 5)] * (side ? 1.19 : 1);
      if (heavy) { noise(900, 0.2, 0.8); tone('sine', 150, 45, 0.4, 0.9); return; }
      tone('sine', 520 * note, 430 * note, 0.09, 0.3); tone('triangle', 1040 * note, 900 * note, 0.04, 0.1); noise(2200, 0.02, 0.12, side ? 0.4 : -0.4);
    },
    bell(times) { if (ready()) for (let i = 0; i < times; i++) bell(i * 0.24); },
    tick() { if (ready()) tone('triangle', 900, 700, 0.06, 0.4); },
    knockout() { if (ready()) { tone('triangle', 130, 820, 0.5, 0.5); noise(2600, 0.32, 1); tone('sine', 150, 32, 0.75, 1); tone('triangle', 90, 40, 0.4, 0.6); } },
    /* A round is won: one hit, one chord */
    win() { if (ready()) { hit(0, .9, 1.7); brass([38, 50, 57, 62, 66, 69], 0, 1.7, .62); } },
    /* The game is won: three chords climbing home */
    champion() {
      if (!ready()) return;
      hit(0, .8, 1); brass([34, 46, 53, 58, 62, 65], 0, .62, .6);
      hit(.6, .8, 1); brass([36, 48, 55, 60, 64, 67], .6, .62, .62);
      hit(1.2, 1, 3); hit(1.34, .5); brass([26, 38, 50, 57, 62, 66, 69, 74], 1.2, 3.2, .78);
    },
  };
  root.Sfx = sfx;
})(window);
