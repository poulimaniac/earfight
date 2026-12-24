/* Two album covers in boxing gloves. The covers are ordinary page elements that this file bounces around;
   arms, legs, gloves and confetti are 3D, on a see-through canvas above them. Without WebGL the covers still box, just without limbs. */
(function (root) {
  'use strict';
  const T = root.THREE;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function shape(m) {
    const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(Float32Array.from(new Int16Array(bytes(m.v)), n => n / 32767 * m.s), 3));
    g.setIndex(new T.BufferAttribute(new Uint16Array(bytes(m.i)), 1));
    g.computeVertexNormals();
    return g;
  }
  const spring = (at = 0) => ({ at, v: 0, to: at });
  function settle(s, dt, stiff, damp) { s.v += ((s.to - s.at) * stiff - s.v * damp) * dt; s.at += s.v * dt; }
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = t => Math.min(1, Math.max(0, t));
  const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
  const rand = (a, b) => a + Math.random() * (b - a);

  const GUARD = 1.25; // how far a resting glove points up

  /* A bendy limb: a tube along a curve, with its points moved every frame */
  const RINGS = 12, ROUND = 9;
  class Hose {
    constructor(mat) {
      const g = new T.BufferGeometry(), n = (RINGS + 1) * ROUND, idx = [];
      this.pos = new T.BufferAttribute(new Float32Array(n * 3), 3); this.nor = new T.BufferAttribute(new Float32Array(n * 3), 3);
      g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor);
      for (let i = 0; i < RINGS; i++) for (let j = 0; j < ROUND; j++) {
        const a = i * ROUND + j, b = i * ROUND + (j + 1) % ROUND;
        idx.push(a, b, a + ROUND, b, b + ROUND, a + ROUND);
      }
      g.setIndex(idx);
      this.mesh = new T.Mesh(g, mat);
      this.mesh.frustumCulled = false;
    }
    /* From a to b, sagging by `bend` (a vector) when there is slack. Stretches when b is out of reach. */
    set(a, b, length, bx, by, r) {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1;
      const slack = Math.sqrt(Math.max(0, length * length - d * d)) * 0.95;
      const c = { x: (a.x + b.x) / 2 + bx * slack, y: (a.y + b.y) / 2 + by * slack, z: (a.z + b.z) / 2 };
      const thin = r * Math.max(0.6, Math.min(1, length / d));
      let k = 0;
      for (let i = 0; i <= RINGS; i++) {
        const t = i / RINGS, u = 1 - t;
        const x = u * u * a.x + 2 * u * t * c.x + t * t * b.x, y = u * u * a.y + 2 * u * t * c.y + t * t * b.y, z = mix(a.z, b.z, t);
        let tx = u * (c.x - a.x) + t * (b.x - c.x), ty = u * (c.y - a.y) + t * (b.y - c.y);
        const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        for (let j = 0; j < ROUND; j++, k++) {
          const w = j / ROUND * Math.PI * 2, s = Math.sin(w), q = Math.cos(w);
          this.nor.setXYZ(k, -ty * q, tx * q, s);
          this.pos.setXYZ(k, x - ty * q * thin, y + tx * q * thin, z + s * thin);
        }
      }
      this.pos.needsUpdate = this.nor.needsUpdate = true;
    }
  }

  class Fighters {
    constructor() {
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'arena';
      this.canvas.setAttribute('aria-hidden', 'true');
      try { this.setup(); } catch (e) { this.gl = null; }
      this.lead = 0;
      this.last = performance.now();
      this.frame = this.frame.bind(this);
      requestAnimationFrame(this.frame);
    }
    setup() {
      const gl = new T.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true }); // throws without WebGL
      gl.toneMapping = T.NoToneMapping;
      this.world = new T.Scene();
      this.cam = new T.PerspectiveCamera(22, 1, 10, 9000);
      this.world.environment = new T.PMREMGenerator(gl).fromScene(new T.RoomEnvironment(), 0.04).texture;
      this.world.environmentIntensity = 0.55;
      const sun = new T.DirectionalLight(0xffffff, 1.7); sun.position.set(-0.4, 1.3, 1.2);
      this.world.add(sun, new T.HemisphereLight(0xffffff, 0x777777, 1.1));
      const shiny = () => new T.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.9, clearcoatRoughness: 0.18 });
      this.fist = shape(root.MODELS.fist);
      this.cuff = new T.LatheGeometry([[0, -1.62], [0.5, -1.62], [0.57, -1.55], [0.55, -1.02], [0.5, -0.92], [0, -0.92]].map(p => new T.Vector2(...p)), 28).rotateZ(-Math.PI / 2);
      this.ball = new T.SphereGeometry(1, 28, 18);
      this.white = shiny();
      this.gold = new T.MeshStandardMaterial({ color: 0xf5b81c, metalness: 0.85, roughness: 0.28 });
      this.dark = new T.MeshStandardMaterial({ color: 0x15131a, roughness: 0.5 });
      this.kits = [0, 1].map(side => {
        const leather = shiny(), limb = new T.MeshStandardMaterial({ roughness: 0.55 }), g = new T.Group();
        const kit = { g, leather, limb, hoses: [0, 1, 2, 3].map(() => new Hose(limb)), gloves: [], shoes: [] };
        for (const x of kit.hoses) g.add(x.mesh);
        for (let i = 0; i < 2; i++) {
          const glove = new T.Group(); glove.add(new T.Mesh(this.fist, leather), new T.Mesh(this.cuff, this.white));
          const shoe = new T.Group(), part = (m, sx, sy, sz, x, y) => { const e = new T.Mesh(this.ball, m); e.scale.set(sx, sy, sz); e.position.set(x, y, 0); shoe.add(e); };
          part(leather, 1.25, 0.72, 0.78, 0.4, 0.05); part(leather, 0.62, 0.95, 0.62, -0.2, 0.55); part(this.white, 1.36, 0.26, 0.86, 0.38, -0.42);
          g.add(glove, shoe); kit.gloves.push(glove); kit.shoes.push(shoe);
        }
        kit.shade = new T.Mesh(this.ball, new T.MeshBasicMaterial({ color: 0x05071a, transparent: true, opacity: 0.2, depthWrite: false }));
        this.world.add(g, kit.shade);
        return kit;
      });
      // The champion's belt
      this.belt = new T.Group();
      const add = (geo, m, x, z) => { const e = new T.Mesh(geo, m); e.position.set(x, 0, z); this.belt.add(e); };
      add(new T.BoxGeometry(1.1, 0.15, 0.04), this.dark, 0, 0.02);
      const plate = r => new T.LatheGeometry([[0, 0.05], [r * 0.55, 0.05], [r * 0.6, 0.075], [r * 0.7, 0.05], [r * 0.9, 0.045], [r, 0.02], [r, 0]].reverse().map(p => new T.Vector2(...p)), 40).rotateX(Math.PI / 2);
      add(plate(0.21), this.gold, 0, 0.04); add(plate(0.1), this.gold, 0.36, 0.04); add(plate(0.1), this.gold, -0.36, 0.04);
      this.belt.visible = false;
      this.world.add(this.belt);

      this.paper = this.flock(new T.PlaneGeometry(1, 0.62), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.7 }), 260);
      const wedge = new T.Shape(); wedge.absarc(0, 0, 1, 0, 0.7, false); wedge.absarc(0, 0, 0.34, 0.7, 0, true);
      this.shards = this.flock(new T.ExtrudeGeometry(wedge, { depth: 0.05, bevelEnabled: false, curveSegments: 6 }), new T.MeshStandardMaterial({ roughness: 0.3, metalness: 0.2, side: T.DoubleSide }), 18);
      this.gl = gl;
    }
    flock(geo, mat, n) {
      const mesh = new T.InstancedMesh(geo, mat, n);
      mesh.frustumCulled = false; mesh.count = 0;
      this.world.add(mesh);
      return { mesh, max: n, bits: [] };
    }

    /* Moves in to a scene. Each scene has one or two .fighter elements. */
    move(scene) {
      this.scene = scene;
      [...scene.querySelectorAll('.fighter')].pop().after(this.canvas); // in front of the covers, behind the score
      this.men = [...scene.querySelectorAll('.fighter')].map((el, side) => ({
        el, side, dir: side ? -1 : 1, body: el.querySelector('.body'), pose: 'guard',
        x: spring(), hop: spring(), lean: spring(), squash: spring(1),
        hands: [0, 1].map(() => ({ t: 9, hit: true, y: 0 })), fall: 0, came: 9,
      }));
      this.lead = 0; this.ko = null; this.rain = 0;
      this.recolor();
    }
    recolor() {
      const css = getComputedStyle(this.scene), v = (n, d) => css.getPropertyValue(n).trim() || d;
      const a = v('--a', '#e32b1e'), b = v('--b', '#1c3fd6');
      this.w = 0;
      this.grain = +v('--grain', 0); // Teletext draws in fat pixels
      if (!this.gl) return;
      this.kits[0].leather.color.set(v('--glove-a', a)); this.kits[1].leather.color.set(v('--glove-b', b));
      for (const k of this.kits) k.limb.color.set(v('--limb', '#1a1d33'));
      this.white.color.set(v('--trim', '#ffffff'));
      this.papers = [a, b, v('--pop', '#ffd21a'), '#ffffff'].map(c => new T.Color(c));
      this.black = new T.Color('#141414');
    }
    fit() {
      const w = this.scene.clientWidth, H = this.scene.clientHeight;
      if (w === this.w && H === this.h) return;
      this.w = w; this.h = H;
      if (!this.gl) return;
      this.gl.setPixelRatio(this.grain ? 1 / Math.max(3, this.grain * Math.min(1, w / 1100)) : Math.min(1.6, devicePixelRatio || 1));
      this.gl.setSize(w, H, false);
      this.canvas.style.imageRendering = this.grain ? 'pixelated' : '';
      // One unit is one CSS pixel at depth 0.
      this.far = H / 2 / Math.tan(this.cam.fov * Math.PI / 360);
      this.cam.aspect = w / H; this.cam.position.z = this.far; this.cam.far = this.far * 3; this.cam.near = this.far / 20;
      this.cam.updateProjectionMatrix();
    }
    /* An element's place before this file moves it, in scene units with y up */
    spot(el, o) {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2 - o.x - o.width / 2, y: o.y + o.height / 2 - r.y - r.height / 2, w: r.width, h: r.height };
    }

    /* ---- What the game asks for ---- */
    enter() {
      for (const m of this.men) { m.pose = 'guard'; m.came = 0; m.fall = 0; m.lean.at = m.hop.at = m.x.at = 0; m.squash.at = 1; m.hands.forEach(k => { k.t = 9; k.hit = true; }); }
      this.ko = null; this.lead = 0;
    }
    punch(side, heavy) {
      const m = this.men[side];
      if (!m || m.pose !== 'guard' || this.ko) return;
      const k = m.hands[0]; // the arm nearest the other boxer
      if (k.t < 0.3 && !heavy) return; // a busy chat lands as many as one fist can
      Object.assign(k, { t: 0, hit: false, heavy: !!heavy, big: heavy ? 1.9 : 1, y: rand(-0.22, 0.3) });
    }
    /* Resolves when the glove lands. The loser goes down, the winner celebrates. */
    knockout(side) {
      if (calm) { this.men[side].pose = 'win'; this.men[1 - side].pose = 'down'; this.men[1 - side].fall = 9; return Promise.resolve(); }
      return new Promise(done => {
        this.ko = { side, t: 0, done };
        setTimeout(() => { if (this.ko && this.ko.done === done) this.floor(); }, 1100); // covers a hidden tab
      });
    }
    floor() {
      const { side, done } = this.ko, win = this.men[side], out = this.men[1 - side];
      this.ko = null; this.freeze = 0.11;
      out.pose = 'down'; out.fall = 0; win.pose = 'win'; win.hop.v = 0; win.after = 0;
      if (out.at) { this.shatter(out.at.x, out.at.y + out.at.h * 0.5, out.at.h * 0.42); this.burst(out.at.x, out.at.y, 110, this.h * 1.1); }
      done();
    }
    champion() { const m = this.men[0]; m.pose = 'win'; m.champ = true; m.came = 0; m.after = 0; }
    dance(side) { this.men.forEach((m, i) => { m.dancing = i === side; }); }
    nervous(yes) { this.shaky = yes; }
    shower(seconds) { this.rain = calm ? 0 : seconds; }

    /* ---- Bits in the air ---- */
    burst(x, y, n, force) {
      if (calm || !this.gl) return;
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2), f = force * rand(0.35, 1.3);
        this.add(this.paper, { x, y, z: rand(-30, 90), vx: Math.cos(a) * f, vy: Math.sin(a) * f + force * 0.6, vz: rand(-0.2, 0.7) * force, s: rand(9, 20) * this.bit(), drag: 1.7, fall: 620, c: this.papers[i % 4] });
      }
    }
    shatter(x, y, r) {
      if (calm || !this.gl) return;
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7, f = r * rand(2.2, 4.6);
        this.add(this.shards, { x, y, z: 20, rz: a, vx: Math.cos(a) * f, vy: Math.sin(a) * f + r * 3, vz: rand(0.5, 3) * r, s: r * rand(0.85, 1.05), drag: 0.5, fall: r * 9, c: this.black });
      }
    }
    bit() { return Math.max(0.6, Math.min(1.7, this.h / 800)); }
    add(flock, b) {
      if (flock.bits.length >= flock.max) flock.bits.shift();
      flock.bits.push(Object.assign({ rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6), wx: rand(-7, 7), wy: rand(-7, 7), wz: rand(-4, 4) }, b));
    }
    fly(flock, dt) {
      const o = this.dummy || (this.dummy = new T.Object3D());
      flock.bits = flock.bits.filter(b => b.y > -this.h * 0.75);
      flock.bits.forEach((b, i) => {
        const k = Math.exp(-b.drag * dt);
        b.vx *= k; b.vz *= k; b.vy = b.vy * k - b.fall * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z = Math.min(this.far * 0.6, b.z + b.vz * dt);
        b.rx += b.wx * dt; b.ry += b.wy * dt; b.rz += b.wz * dt;
        o.position.set(b.x, b.y, b.z); o.rotation.set(b.rx, b.ry, b.rz); o.scale.setScalar(b.s); o.updateMatrix();
        flock.mesh.setMatrixAt(i, o.matrix); flock.mesh.setColorAt(i, b.c);
      });
      flock.mesh.count = flock.bits.length;
      flock.mesh.instanceMatrix.needsUpdate = true;
      if (flock.mesh.instanceColor) flock.mesh.instanceColor.needsUpdate = true;
    }

    /* ---- Every frame ---- */
    frame(now) {
      requestAnimationFrame(this.frame);
      let dt = Math.min(0.04, (now - this.last) / 1000);
      this.last = now;
      if (!this.scene || !this.scene.clientWidth) return; // not on screen
      this.fit();
      if (this.freeze > 0) { this.freeze -= dt; dt = 0; } // everything stops for a moment on a big hit
      this.time = (this.time || 0) + dt;
      const o = this.scene.getBoundingClientRect(), ground = this.spot(this.scene.querySelector('.ground'), o).y;
      this.men.forEach(m => { m.at = this.spot(m.el, o); });
      if (this.ko) { this.ko.t += dt; if (this.ko.t > 0.46) this.floor(); }
      this.men.forEach(m => this.stand(m, ground, dt));
      if (!this.gl) return;
      this.men.forEach(m => this.limbs(m, ground, dt));
      if (this.men.length < 2) this.kits[1].g.visible = this.kits[1].shade.visible = false;
      else this.kits[1].g.visible = this.kits[1].shade.visible = true;
      if (this.rain > 0) {
        this.rain -= dt;
        for (let i = 0; i < 3; i++) if (Math.random() < dt * 32 * Math.min(1, this.w / 1000)) this.add(this.paper, { x: rand(-0.55, 0.55) * this.w, y: this.h * 0.56, z: rand(-90, 160), vx: rand(-60, 60), vy: -80, vz: 0, s: rand(12, 24) * this.bit(), drag: 1.6, fall: 420, c: this.papers[Math.floor(rand(0, 4))] });
      }
      this.fly(this.paper, dt); this.fly(this.shards, dt);
      this.gl.render(this.world, this.cam);
    }

    /* Where the cover is and how it leans */
    stand(m, ground, dt) {
      const { at, dir } = m, s = at.h, beat = this.time * (m.dancing ? 7.4 : 3.4) + m.side * 1.7;
      settle(m.x, dt, 130, 11); m.x.at = Math.max(-0.4, Math.min(0.4, m.x.at)); m.lean.at = Math.max(-0.5, Math.min(0.5, m.lean.at)); settle(m.lean, dt, 150, 9); settle(m.squash, dt, 300, 13);
      m.came += dt;
      let x = m.x.at * s + (this.men.length > 1 ? this.lead * s * (this.w < this.h ? 0.2 : 0.55) : 0), y = 0, lean = m.lean.at, sq = m.squash.at, back = 0;
      if (!calm) { y += Math.abs(Math.sin(beat)) * s * (m.dancing ? 0.055 : 0.028); lean += Math.sin(beat) * (m.dancing ? 0.07 : 0.025); }
      if (this.shaky && !calm && m.pose === 'guard') x += Math.sin(this.time * 47 + m.side) * s * 0.008;
      const c = calm ? 1 : m.came / 0.55;
      if (c < 1) { x -= dir * (1 - ease(c)) * (this.w * 0.5 + s); y += Math.sin(clamp(c) * Math.PI) * s * 0.35; } // jumps in over the ropes
      if (this.ko && this.ko.side === m.side) { const w = ease(this.ko.t / 0.3); lean += dir * 0.3 * w * (this.ko.t < 0.34 ? 1 : -1.2); sq = 1 - 0.12 * w; }
      if (m.pose === 'win') { m.after += dt; const j = calm ? 0 : Math.abs(Math.sin(m.after * 4.4)); y += j * s * 0.16; sq = 1 + (j - 0.5) * 0.08; lean = Math.sin(m.after * 4.4) * (calm ? 0 : 0.07); }
      if (m.pose === 'down') {
        m.fall += dt;
        const k = ease(m.fall / 0.62), rest = ground + s * 0.1 - at.y;
        x -= dir * (this.w < this.h ? 0.02 : 0.32) * s * k; y = mix(y, rest, k) + Math.sin(k * Math.PI) * s * 0.75; lean = dir * Math.PI * 2 * k; back = k * 76; sq = 1;
      }
      m.p = { x: at.x + x, y: at.y + y, lean, sq, back };
      m.body.style.transform = `translate(${x.toFixed(1)}px,${(-y).toFixed(1)}px) rotate(${(-lean).toFixed(4)}rad) perspective(${Math.round(s * 4)}px) rotateX(${back.toFixed(1)}deg) rotateY(${m.pose === 'guard' ? dir * -14 : 0}deg) scale(${sq.toFixed(3)},${(2 - sq).toFixed(3)})`;
    }
    /* A point on the cover: x and y from its middle, in pixels */
    on(m, x, y, z = 0) {
      const { p } = m, c = Math.cos(p.lean), s = Math.sin(p.lean);
      x *= p.sq; y *= (2 - p.sq) * Math.cos(p.back * Math.PI / 180);
      return { x: p.x + x * c - y * s, y: p.y + x * s + y * c, z };
    }

    limbs(m, ground, dt) {
      const kit = this.kits[m.side], { at, dir, p } = m, s = Math.min(at.h, at.w), W = at.w, foe = this.men[1 - m.side];
      const air = Math.max(0, p.y - at.y), down = m.pose === 'down', limp = down ? ease(m.fall / 0.62) : 0;

      for (const i of [0, 1]) { // legs
        const out = i ? 1 : -1, hip = this.on(m, out * W * 0.24, -at.h * 0.5, i ? 6 : -6);
        const step = calm || down ? 0 : Math.max(0, Math.sin(this.time * (m.dancing ? 7.4 : 3.4) + i * Math.PI)) * s * 0.05;
        const foot = { x: p.x * 0.55 + (at.x + (p.x - at.x) * 0.2) * 0.45 + out * W * 0.3, y: ground + step + (m.pose === 'win' || m.came < 0.55 ? air * 0.8 : 0), z: i ? 14 : -14 };
        if (down) { // flat on its back with its feet in the air
          foot.x = mix(foot.x, p.x + out * s * 0.24, limp); foot.y = mix(foot.y + air * 0.8, p.y + s * (0.46 + Math.sin(this.time * 5 + i * 2) * 0.025), limp);
        }
        const r = s * 0.12, ankle = { x: foot.x, y: foot.y + r * (down ? mix(1, -0.6, limp) : 1), z: foot.z };
        kit.hoses[i].set(hip, ankle, s * 0.42, dir * 0.75, 0, s * 0.036);
        kit.shoes[i].position.set(foot.x, foot.y + r * 0.62, foot.z);
        kit.shoes[i].rotation.set(0, 0, dir * (down ? limp * 1.35 : step / s * -4));
        kit.shoes[i].scale.set(r * dir, r, r);
      }

      const size = s * 0.155;
      for (const i of [0, 1]) { // arms
        const k = m.hands[i], idle = calm ? 0 : Math.sin(this.time * 3.4 + i * 2.2 + m.side);
        k.t += dt;
        const out = i ? -dir : dir; // the front arm is on the side of the other boxer, the back arm on the far side
        const from = this.on(m, out * W * 0.49, at.h * 0.02, 6);
        const rest = this.on(m, out * (W * 0.5 + s * 0.2), at.h * 0.2 + idle * s * 0.02, 16);
        let hand = rest, grow = 1, roll = GUARD;
        if (m.pose === 'win') {
          const w = ease(m.after / 0.3), up = this.on(m, out * (W * 0.5 + s * 0.14), at.h * 0.72 + idle * s * 0.05, 20);
          const a = this.on(m, out * W * 0.49, at.h * 0.12, 6);
          from.x = mix(from.x, a.x, w); from.y = mix(from.y, a.y, w);
          hand = { x: mix(rest.x, up.x, w), y: mix(rest.y, up.y, w), z: 20 }; roll = mix(GUARD, 1.5, w);
        } else if (down) {
          const l = this.on(m, 0, 0, 0), side = out;
          from.x = mix(from.x, l.x + side * W * 0.44, limp); from.y = mix(from.y, l.y, limp);
          hand = { x: mix(rest.x, l.x + side * (W * 0.5 + s * 0.34), limp), y: mix(rest.y, ground + s * 0.1, limp), z: 10 }; roll = mix(GUARD, -0.1, limp);
        } else if (this.ko && this.ko.side === m.side && i === 0 && foe) { // the wind-up, then the big one
          const w = ease(this.ko.t / 0.3), go = clamp((this.ko.t - 0.34) / 0.12) ** 2;
          const pull = { x: p.x - dir * s * 0.72, y: p.y - s * 0.1 }, aim = { x: foe.p.x - dir * foe.at.w * 0.3, y: foe.p.y + foe.at.h * 0.05 };
          hand = { x: mix(mix(rest.x, pull.x, w), aim.x, go), y: mix(mix(rest.y, pull.y, w), aim.y, go), z: s * 0.5 }; grow = 1 + 2.2 * w; roll = mix(GUARD, 0.1, w);
        } else if (foe && k.t < 0.42) {
          const reach = k.t < 0.1 ? (k.t / 0.1) ** 1.6 : 1 - ease((k.t - 0.13) / 0.29);
          const aim = { x: foe.p.x - dir * (foe.at.w * 0.5 + size * 0.55), y: foe.p.y + foe.at.h * k.y };
          hand = { x: mix(rest.x, aim.x, reach), y: mix(rest.y, aim.y, reach), z: s * 0.3 }; grow = 1 + (k.big - 1 + 0.35) * reach; roll = mix(GUARD, 0.05, Math.min(1, reach * 1.6));
          if (k.t >= 0.1 && !k.hit) { k.hit = true; this.land(m, foe, k); }
        }
        const g = kit.gloves[i], face = out;
        g.position.set(hand.x, hand.y, hand.z);
        g.rotation.set(0.12, 0.3 * face, roll * face);
        g.scale.set(size * grow * face, size * grow, size * grow);
        const c = size * grow * 1.45, a = roll * face;
        kit.hoses[2 + i].set(from, { x: hand.x - face * Math.cos(a) * c, y: hand.y - face * Math.sin(a) * c, z: hand.z }, s * 0.36, out * 0.5, m.pose === 'win' ? 0 : -0.75, s * 0.034);
      }
      const high = clamp(air / s);
      kit.shade.position.set(p.x, ground - s * 0.03, -40);
      kit.shade.scale.set(W * 0.62 * (1 - high * 0.4), s * 0.075 * (1 - high * 0.4), 1);

      if (m.side === 0) {
        this.belt.visible = !!m.champ;
        if (m.champ) { const b = this.on(m, 0, -at.h * 0.32, 14); this.belt.position.set(b.x, b.y, b.z); this.belt.rotation.z = p.lean; this.belt.scale.setScalar(W); }
      }
    }
    land(m, foe, k) {
      const f = k.big;
      foe.x.v += m.dir * 1.5 * f; foe.lean.v -= m.dir * rand(1.6, 3) * f; foe.squash.v -= 2.4 * f;
      if (k.heavy) this.burst(foe.p.x - m.dir * foe.at.w * 0.5, foe.p.y, 28, this.h * 0.7);
    }
  }

  /* One set of boxers per page; it moves between scenes. */
  let one;
  root.Fighters = { on(scene) { one = one || new Fighters(); one.move(scene); return one; }, calm };
})(window);
