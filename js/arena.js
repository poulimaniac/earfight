/* The 3D layer: two boxing gloves fight over the logo's ear. It is a see-through canvas laid over a .ring,
   and it follows the page: the ear sits wherever CSS puts the picture inside .ref. If WebGL is missing, .ref shows the flat logo. */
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
  const ease = t => t * t * (3 - 2 * t);
  const rand = (a, b) => a + Math.random() * (b - a);

  class Arena {
    constructor(ring) {
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'arena';
      this.canvas.setAttribute('aria-hidden', 'true');
      this.gl = new T.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true }); // throws without WebGL
      this.gl.toneMapping = T.NoToneMapping;
      this.scene = new T.Scene();
      this.cam = new T.PerspectiveCamera(28, 1, 10, 9000);
      const pm = new T.PMREMGenerator(this.gl);
      this.scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.55;
      const sun = new T.DirectionalLight(0xffffff, 1.7); sun.position.set(-0.5, 1.2, 1.4);
      this.scene.add(sun, new T.HemisphereLight(0xffffff, 0x777777, 1.1));

      const shiny = () => new T.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.9, clearcoatRoughness: 0.18 });
      this.earMat = shiny();
      this.ink = [shiny(), shiny()];      // glove leather, per side
      this.trim = [shiny(), shiny()];     // cuffs
      this.models = { ear: shape(root.MODELS.ear), fist: shape(root.MODELS.fist) };
      this.cuff = new T.LatheGeometry([[0, -1.62], [0.5, -1.62], [0.57, -1.55], [0.55, -1.02], [0.5, -0.92], [0, -0.92]].map(p => new T.Vector2(...p)), 32).rotateZ(-Math.PI / 2);

      this.mark = new T.Group();
      this.ear = new T.Mesh(this.models.ear, this.earMat);
      this.mark.add(this.ear);
      this.gloves = [0, 1].map(side => {
        const g = this.glove(side);
        this.mark.add(g);
        return { g, side, t: 9, power: 1, high: 0, hit: true };
      });
      this.big = [0, 1].map(side => { const g = this.glove(side); g.visible = false; this.scene.add(g); return g; });
      this.scene.add(this.mark);
      this.tilt = { x: spring(), y: spring(), z: spring(), push: spring(), squash: spring(1), size: spring(0) };
      this.tilt.size.to = 1;

      this.paper = this.flock(new T.PlaneGeometry(1, 0.62), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.7 }), 240);
      const wedge = new T.Shape();
      wedge.absarc(0, 0, 1, 0, 0.7, false); wedge.absarc(0, 0, 0.34, 0.7, 0, true);
      const slab = new T.ExtrudeGeometry(wedge, { depth: 0.05, bevelEnabled: false, curveSegments: 6 });
      this.shards = this.flock(slab, new T.MeshStandardMaterial({ roughness: 0.3, metalness: 0.2, side: T.DoubleSide }), 18);
      this.black = new T.Color('#141414');
      this.move(ring);
      this.last = performance.now();
      this.frame = this.frame.bind(this);
      this.gl.setAnimationLoop(this.frame);
    }

    glove(side) {
      const g = new T.Group();
      g.add(new T.Mesh(this.models.fist, this.ink[side]), new T.Mesh(this.cuff, this.trim[side]));
      return g;
    }
    /* The right glove is the left one mirrored, so both show the thumb. */
    face(g, dir, roll, size) { g.rotation.set(0.12, 0.3 * dir, roll * dir); g.scale.set(size * dir, size, size); }

    flock(geo, mat, n) {
      const mesh = new T.InstancedMesh(geo, mat, n);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      return { mesh, max: n, bits: [] };
    }

    /* Puts the canvas in another box, for example the winner's screen. */
    move(ring) {
      this.ring = ring;
      ring.append(this.canvas);
      this.recolor();
    }
    recolor() {
      const css = getComputedStyle(this.ring), v = n => css.getPropertyValue(n).trim();
      const [a, b] = [v('--a-ink') || '#093d2c', v('--b-ink') || '#ff9dbb'];
      this.ink[0].color.set(a); this.ink[1].color.set(b);
      this.trim[0].color.set(v('--cuff-a') || b); this.trim[1].color.set(v('--cuff-b') || '#ffffff');
      this.earMat.color.set(v('--ear') || '#efebe5');
      this.papers = [a, b, v('--a') || b, '#ffffff'].map(c => new T.Color(c));
      this.grain = +v('--grain') || 0; // Teletext draws in fat pixels
      this.w = 0;
    }
    fit() {
      const w = this.ring.clientWidth, H = this.ring.clientHeight;
      if (w === this.w && H === this.h) return;
      this.w = w; this.h = H;
      this.gl.setPixelRatio(this.grain ? 1 / Math.max(3, this.grain * Math.min(1, w / 1100)) : Math.min(1.5, devicePixelRatio || 1));
      this.gl.setSize(w, H, false);
      this.canvas.style.imageRendering = this.grain ? 'pixelated' : '';
      // One unit is one CSS pixel at depth 0.
      this.far = H / 2 / Math.tan(this.cam.fov * Math.PI / 360);
      this.cam.aspect = w / H; this.cam.position.z = this.far; this.cam.far = this.far * 3; this.cam.near = this.far / 20;
      this.cam.updateProjectionMatrix();
    }
    /* Centre and size of an element, in scene units */
    spot(el) {
      const r = el.getBoundingClientRect(), o = this.canvas.getBoundingClientRect();
      return { x: r.x + r.width / 2 - o.x - o.width / 2, y: o.y + o.height / 2 - r.y - r.height / 2, w: r.width, h: r.height };
    }

    /* A vote lands. Heavy ones (all in) hit harder. */
    punch(side, heavy) {
      const p = this.gloves[side];
      if (p.t < 0.13 && !heavy) { p.power = Math.min(1.5, p.power + 0.12); return; }
      p.t = 0; p.hit = false; p.heavy = !!heavy; p.power = heavy ? 2 : rand(0.85, 1.1); p.high = rand(-0.12, 0.16);
    }
    land(p) {
      const dir = p.side ? -1 : 1, k = p.power, t = this.tilt;
      t.push.v += dir * 1.5 * k; t.z.v -= dir * rand(3, 6) * k; t.y.v += dir * rand(5, 9) * k; t.x.v += p.high * 14 * k;
      t.squash.v -= 5 * k;
      if (p.heavy) { t.y.at -= dir * Math.PI * 2; this.burst(this.at.x, this.at.y, 26, this.at.w * 2.2); }
      if (this.onland) this.onland(p.side, p.heavy);
    }

    /* The deciding blow: a big glove flies into the losing record. Resolves on impact. */
    knockout(side, target) {
      if (calm) return Promise.resolve();
      this.ko = { side, target, t: 0, hit: false };
      return new Promise(r => { this.ko.done = r; setTimeout(r, 900); }); // the timer covers a hidden tab
    }
    hide(yes) { this.tilt.size.to = yes ? 0 : 1; }
    nervous(yes) { this.shaky = yes; }

    burst(x, y, n, force) {
      if (calm) return;
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2), f = force * rand(0.35, 1.3);
        this.add(this.paper, { x, y, z: rand(-30, 90), vx: Math.cos(a) * f, vy: Math.sin(a) * f + force * 0.6, vz: rand(-0.2, 0.7) * force, s: rand(9, 20) * this.scale(), drag: 1.7, fall: 620, c: this.papers[i % 4] });
      }
    }
    shatter(x, y, r) {
      if (calm) return;
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7, f = r * rand(2.2, 4.6);
        this.add(this.shards, { x, y, z: 20, rz: a, vx: Math.cos(a) * f, vy: Math.sin(a) * f + r * 2, vz: rand(0.5, 3) * r, s: r * rand(0.85, 1.05), drag: 0.5, fall: r * 9, c: this.black });
      }
    }
    /* Paper falling from above, for a winner */
    shower(seconds) { this.rain = calm ? 0 : seconds; }
    scale() { return Math.max(0.6, Math.min(1.7, this.h / 800)); }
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

    frame(now) {
      let dt = Math.min(0.04, (now - this.last) / 1000);
      this.last = now;
      if (!this.ring.clientWidth) return; // not on screen
      this.fit();
      this.time = (this.time || 0) + dt;
      if (this.freeze > 0) { this.freeze -= dt; dt = 0; } // everything stops for a moment on a big hit

      const ref = this.ring.querySelector('.ref :is(img, svg)'), t = this.tilt;
      this.mark.visible = !!ref;
      if (ref) {
        this.at = this.spot(ref);
        settle(t.push, dt, 260, 15); settle(t.x, dt, 170, 9); settle(t.y, dt, 120, 8); settle(t.z, dt, 170, 9); settle(t.squash, dt, 320, 14); settle(t.size, dt, 150, 15);
        const size = this.at.h * Math.max(0.0001, t.size.at);
        this.mark.position.set(this.at.x, this.at.y, 0);
        this.mark.scale.setScalar(size);
        this.ear.position.x = t.push.at * 0.6;
        this.ear.rotation.set(t.x.at, t.y.at + (calm ? 0 : Math.sin(this.time * 0.9) * 0.22), t.z.at);
        const q = Math.max(0.6, Math.min(1.35, t.squash.at));
        this.ear.scale.set(q, 1 + (1 - q) * 0.6, 1.5);
        for (const p of this.gloves) this.box(p, dt);
      }
      if (this.ko) this.knock(dt);
      if (this.rain > 0) {
        this.rain -= dt;
        for (let i = 0; i < 3; i++) if (Math.random() < dt * 32 * Math.min(1, this.w / 1300)) this.add(this.paper, { x: rand(-0.55, 0.55) * this.w, y: this.h * 0.56, z: rand(-90, 160), vx: rand(-60, 60), vy: -80, vz: 0, s: rand(12, 24) * this.scale(), drag: 1.6, fall: 420, c: this.papers[Math.floor(rand(0, 4))] });
      }
      this.fly(this.paper, dt); this.fly(this.shards, dt);
      this.gl.render(this.scene, this.cam);
    }

    box(p, dt) {
      const dir = p.side ? -1 : 1;
      p.t += dt;
      const reach = 0.07, back = 0.34;
      let k; // -0.25 pulled back, 0 at rest, 1 on the ear
      if (p.t < 0.05) k = -0.25 * (p.t / 0.05);
      else if (p.t < 0.05 + reach) k = mix(-0.25, 1, ((p.t - 0.05) / reach) ** 2);
      else {
        if (!p.hit) { p.hit = true; this.land(p); }
        k = 1 - ease(Math.min(1, Math.max(0, (p.t - 0.15) / back)));
      }
      const s = p.side, idle = calm ? 0 : Math.sin(this.time * 3.1 + s * 2.4), jit = this.shaky && !calm ? Math.sin(this.time * 47 + s) * 0.012 : 0;
      p.g.position.set(-dir * mix(0.78, 0.4, k) + jit, (p.high || 0) * Math.max(0, k) + idle * 0.022 * (1 - Math.max(0, k)) - 0.02, 0.1 + 0.12 * Math.max(0, k));
      this.face(p.g, dir, -0.1 * idle + 0.22 * Math.max(0, k), 0.27 * (1 + (p.power - 1) * 0.45 * Math.max(0, k)));
    }

    knock(dt) {
      const o = this.ko, dir = o.side ? -1 : 1, g = this.big[o.side], end = this.spot(o.target);
      o.t += dt;
      const fly = 0.42, size = Math.max(end.h, this.h * 0.2) * 0.62;
      const from = { x: -dir * (this.w / 2 + size * 1.7), y: end.y - this.h * 0.12 };
      const stop = end.x - dir * size * 0.75;
      let k = Math.min(1, o.t / fly) ** 2.4;
      if (o.t >= fly && !o.hit) {
        o.hit = true; this.freeze = 0.09;
        this.shatter(end.x, end.y, end.h * 0.5);
        this.burst(end.x, end.y, 110, this.h * 1.1);
        o.done();
      }
      if (o.hit) k = 1 - ease(Math.min(1, Math.max(0, o.t - fly - 0.12) / 0.4));
      g.visible = true;
      g.position.set(mix(from.x, stop, k), mix(from.y, end.y, k), mix(size * 0.4, size * 0.9, k));
      this.face(g, dir, 0.12, size * (o.hit ? 1 : mix(0.8, 1, k)));
      if (o.t > fly + 0.55) { g.visible = false; this.ko = null; }
    }
  }

  /* One arena per page. Gives back null where 3D can't run. */
  let one;
  root.Arena = {
    on(ring) {
      if (one === undefined) {
        try { one = new Arena(ring); document.documentElement.classList.add('has-3d'); } catch (e) { one = null; }
      } else if (one && one.ring !== ring) one.move(ring);
      return one;
    },
    calm,
  };
})(window);
