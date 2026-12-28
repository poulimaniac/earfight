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
  };
  root.Sfx = sfx;
})(window);
