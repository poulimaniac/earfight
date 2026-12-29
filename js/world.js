/* The stage: a giant balance with a song on each end, in front of a real place at night. A ring of screens carries the lineup, and the
   light show grows as the game goes on. Every vote is a ball that drops onto a side. The covers, the videos and the signs are ordinary
   page elements lying *under* a see-through canvas; the 3D scene leaves holes where they are, so things can pass in front of a playing
   video. Without WebGL the same elements are laid out flat by css/style.css (.world.flat). */
(function (root) {
  'use strict';
  const T = root.THREE, { h } = root.UI;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (t, a = 0, b = 1) => Math.min(b, Math.max(a, t));
  const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
  const back = t => { t = clamp(t) - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; }; // overshoots, then settles
  const rand = (a, b) => a + Math.random() * (b - a);
  const spring = at => ({ at, v: 0, to: at });
  const pull = (s, dt, stiff, damp) => { s.v += ((s.to - s.at) * stiff - s.v * damp) * dt; s.at += s.v * dt; };

  const RED = '#ff5a1f', BLUE = '#2f6bff', GOLD = '#ffb84a', PALE = '#f4f1ea', BLACK = '#0b0d13', STEEL = '#a3abbd';

  /* The places. Stage is the streamer's own picture, the rest are photographs from Poly Haven (CC0): bg is what the camera sees, env is what the steel and the floor reflect. */
  const PLACES = {
    stage: { name: 'Stage', gravity: 15, lo: -1.5, hi: 40, span: 100, dim: 1.25, mirror: 1.5, haze: '#0a0c14', floor: '#07080c', warm: '#ffe8cf', rigged: true }, // has its own trusses
    theatre: { name: 'Theatre', gravity: 15, lo: -10, hi: 48, dim: .5, mirror: .5, haze: '#2a0f1a', floor: '#0a0608', warm: '#ffe6cc' },
    hall: { name: 'Concert hall', gravity: 15, lo: -8, hi: 50, dim: .8, mirror: .6, haze: '#24161c', floor: '#090708', warm: '#ffe8cc' },
    sunset: { name: 'Sunset', gravity: 15, lo: -4, hi: 46, dim: .85, haze: '#2a1c3c', floor: '#08070d', warm: '#ffe0d0' },
    city: { name: 'City', gravity: 15, lo: -4, hi: 46, dim: .74, haze: '#241f4a', floor: '#07070f', warm: '#ffe2c0' },
    arena: { name: 'Arena', gravity: 15, lo: -12, hi: 50, dim: .55, mirror: .45, haze: '#2a1530', floor: '#08060b', warm: '#fff0dc' },
    desert: { name: 'Desert', gravity: 15, lo: -6, hi: 46, dim: 1.15, haze: '#1c1a2a', floor: '#080808', warm: '#e6ecff' },
  };

  /* ---------- Shapes: everything that never moves on its own is painted and melted into one mesh ---------- */
  const m4 = () => new T.Matrix4();
  const at = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => {
    const k = Array.isArray(s) ? s : [s, s, s];
    return m4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(...k));
  };
  function paint(g, color, m) {
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute('uv'); g.deleteAttribute('uv1');
    if (m) g.applyMatrix4(m);
    const n = g.attributes.position.count, c = new Float32Array(n * 3), one = new T.Color();
    for (let i = 0; i < n; i++) { one.set(typeof color === 'function' ? color(g.attributes.position, i) : color); c.set([one.r, one.g, one.b], i * 3); }
    g.setAttribute('color', new T.BufferAttribute(c, 3));
    return g;
  }
  const melt = list => T.mergeGeometries(list, false);
  const box = (w, hh, d, r = .08) => new T.RoundedBoxGeometry(w, hh, d, 3, Math.min(r, w / 2.01, hh / 2.01, d / 2.01));
  const rod = (a, b, r, n = 10) => {
    const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), g = new T.CylinderGeometry(r, r, d.length(), n);
    g.applyMatrix4(m4().compose(A.add(B).multiplyScalar(.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1)));
    return g;
  };
  /* A lighting truss: four tubes and the zigzag between them */
  function truss(a, b, s = .3) {
    const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), len = d.length(), n = Math.round(len / (s * 2.4));
    const M = m4().compose(A, new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1)), l = [], c = [[-s, -s], [s, -s], [s, s], [-s, s]];
    for (const [x, z] of c) l.push(rod([x, 0, z], [x, len, z], .045, 8));
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4], y = i / n * len, y2 = (i + 1) / n * len; l.push(rod([p[0], i % 2 ? y : y2, p[1]], [q[0], i % 2 ? y2 : y, q[1]], .02, 5)); }
    return l.map(g => paint(g, STEEL, M));
  }

  const BEAM = 2.05, SKIRT = 1.3, DECK = .42; // heights, in metres or so
  const RING = { x: 0, y: 5.9, z: -7.5, r: 5.1 }; // the ring of screens

  function build() {
    const el = h('div.world'), planes = h('div.planes'), tags = h('div.tags', { 'aria-hidden': 'true' });
    const screens = [0, 1].map(i => h('div.fighter', { 'data-side': i }, h('div.cover')));
    const plates = [0, 1].map(i => h('section.plate', { 'data-side': i }, h('p.votes', {}, h('b', {}, '0'), h('small')), h('div.what', {}, h('h2'), h('p.artist'))));
    const clock = h('div.clock', { hidden: '' }), champ = h('div.fighter.champ', {}, h('div.cover'));
    planes.append(...screens, ...plates, h('div.clockface', {}, clock), champ);
    el.append(planes);

    const w = {
      el, screens, plates, clock, champ, calm, lead: 0,
      drop() {}, dance() {}, nervous() {}, enter() {}, knockout: () => Promise.resolve(), party() {}, time() {}, place() {}, wheel() {}, view() {}, advance() {},
      wide(i, on) { (i === 2 ? champ : screens[i]).classList.toggle('wide', !!on); },
      mount(host) { host.prepend(el); },
    };
    let gl;
    try { gl = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' }); }
    catch (e) { el.classList.add('flat'); w.flat = true; return w; }
    gl.domElement.setAttribute('aria-hidden', 'true');
    el.append(gl.domElement, tags);
    gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15;
    gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap;

    const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .5, 600);
    cam.layers.enable(1); // 1: what the floor must not reflect
    const pm = new T.PMREMGenerator(gl); scene.environment = pm.fromScene(new T.RoomEnvironment(), .04).texture;
    const load = new T.TextureLoader();

    /* Light: a warm key from the front, and each side's colour from behind it */
    const lamp = (c, x, y, z, tx, ty, power, angle) => { const l = new T.SpotLight(c, power, 0, angle, .7, 1); l.position.set(x, y, z); l.target.position.set(tx, ty, 0); scene.add(l, l.target); return l; };
    const key = lamp('#fff', 5, 13, 17, 0, 3, 52, .5), fill = new T.HemisphereLight('#aab4d8', '#1a1410', .5); scene.add(fill);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 4; key.shadow.bias = -.0004; key.shadow.normalBias = .03; key.shadow.camera.near = 5; key.shadow.camera.far = 40;
    const rims = [lamp(RED, -9, 8, -5, -4, 2.6, 110, .6), lamp(BLUE, 9, 8, -5, 4, 2.6, 160, .6)];

    const metal = (c, rough = .32, m = .85) => new T.MeshStandardMaterial({ color: c, metalness: m, roughness: rough });
    const dark = metal('#2a2f3c', .34, .6), painted = new T.MeshStandardMaterial({ vertexColors: true, metalness: .55, roughness: .45 });
    const led = (c, k = 1.7) => { const m = new T.MeshBasicMaterial({ toneMapped: false, fog: false }); m.color.set(c).multiplyScalar(k); return m; };
    const add = (g, m, parent = scene, shade = true) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = shade; parent.add(o); return o; };
    /* A hole in the 3D picture, to see the page element behind it. The floor reflects a lit panel there instead. */
    const nothing = new T.MeshBasicMaterial({ color: 0, transparent: false, opacity: 0, blending: T.NoBlending, toneMapped: false, fog: false });
    const hole = (parent, ww, hh, tint) => {
      const o = add(new T.PlaneGeometry(1, 1), nothing, parent, false); o.scale.set(ww, hh, 1); o.layers.set(1);
      if (tint) { const p = add(o.geometry, led(tint, 1), o, false); p.layers.set(2); }
      return o;
    };
    /* Soft light with nothing around it: glows, pools on the floor, smoke */
    const softShape = new T.PlaneGeometry(1, 1);
    const soft = (c, k, add_ = true) => new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: add_ ? T.AdditiveBlending : undefined, uniforms: { c: { value: new T.Color(c) }, k: { value: k } },
      vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; uniform float k; varying vec2 u; void main(){ float d=max(0.,1.-length(u)); gl_FragColor=linearToOutputTexel(vec4(c,k*d*d)); }',
    });

    /* Light fanning out from behind a winner */
    const beams = c => new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { c: { value: new T.Color(c) }, k: { value: 0 }, t: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; uniform float k,t; varying vec2 u; void main(){ float a=atan(u.y,u.x), d=max(0.,1.-length(u)); float r=.5+.5*sin(a*9.+t*.5); r*=.55+.45*sin(a*14.-t*.33); gl_FragColor=linearToOutputTexel(vec4(c,k*d*d*(.25+r*r*1.5))); }',
    });

    /* The same with a picture: smoke in the red and green of sprites.jpg, a lamp's flare in its blue. Fades out just above the floor. */
    const sprites = { value: load.load('img/sprites.jpg') };
    const sprite = (c, k, which, add_ = true) => new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: add_ ? T.AdditiveBlending : undefined, uniforms: { c: { value: new T.Color(c) }, k: { value: k }, map: sprites, which: { value: new T.Vector3(...which) } },
      vertexShader: 'varying vec2 u; varying float y; void main(){ u=uv; y=(modelMatrix*vec4(position,1.)).y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 c,which; uniform float k; varying vec2 u; varying float y; void main(){ gl_FragColor=linearToOutputTexel(vec4(c,k*dot(texture2D(map,u).rgb,which)*smoothstep(0.,1.4,y))); }',
    });

    /* ---------- The place ---------- */
    const view = add(new T.SphereGeometry(300, 48, 24, Math.PI / 2 - 65 / 180 * Math.PI + Math.PI, 130 / 180 * Math.PI, 0, 1), new T.MeshBasicMaterial({ side: T.BackSide, toneMapped: false, fog: false, depthWrite: false }), scene, false);
    view.renderOrder = -2; view.frustumCulled = false; view.position.y = 4.4;
    scene.fog = new T.Fog('#000', 26, 90);

    const floor = new T.Reflector(new T.PlaneGeometry(420, 260), { textureWidth: 1024, textureHeight: 576, clipBias: .003, multisample: 0, shader: {
      name: 'Floor',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, rough: { value: null }, base: { value: new T.Color() }, warm: { value: new T.Color() } },
      vertexShader: 'uniform mat4 textureMatrix; varying vec4 r; varying vec3 w; void main(){ r=textureMatrix*vec4(position,1.); w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D tDiffuse,rough; uniform vec3 base,warm; varying vec4 r; varying vec3 w;
        void main(){ float g=texture2D(rough,w.xz*.11).r, h=texture2D(rough,w.xz*.37+.3).r; vec2 q=r.xy/r.w; float far=smoothstep(12.,70.,-w.z);
          float s=mix(.0016+.0075*g*g,.0012,far); q+=(vec2(h,g)-.5)*.006*(1.-far); vec3 c=vec3(0.); float n=0.;
          for(int i=-3;i<=3;i++){ float k=1.-abs(float(i))*.22; c+=k*texture2D(tDiffuse,q+vec2(s*.35*float(i),s*float(i)*1.5)).rgb; c+=k*texture2D(tDiffuse,q+vec2(-s*.5*float(i),s*float(i))).rgb; n+=2.*k; }
          c/=n; float d=length(w.xz-vec2(0.,1.)); float shine=mix(.62,.26,g*(1.-far));
          vec3 o=base*(.6+.8*h)+warm*.05*(.5+.7*h)*smoothstep(11.,1.,d)+min(c,vec3(3.))*shine;
          gl_FragColor=vec4(o,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` } });
    floor.rotation.x = -Math.PI / 2; floor.position.z = -90; floor.getReflectionCamera(cam).layers.mask = 1 | 4; scene.add(floor);
    load.load('img/floor.jpg', t => { t.wrapS = t.wrapT = T.RepeatWrapping; floor.material.uniforms.rough.value = t; });
    const dry = add(new T.PlaneGeometry(420, 260), new T.MeshStandardMaterial({ color: '#0a0b10', roughness: 1, envMapIntensity: .05 }), scene, false); dry.rotation.x = -Math.PI / 2; dry.position.z = -90; dry.visible = false; // for slow machines

    /* ---------- The rig: trusses, speakers, the tower with the clock ---------- */
    let trusses, feet;
    const rig = new T.Group(), ground = new T.Group(); scene.add(rig, ground);
    { const l = [], f = [], TOP = 10.2, Z = -4.4;
      l.push(...truss([-9.2, -5, Z], [-9.2, TOP + .3, Z]), ...truss([9.2, -5, Z], [9.2, TOP + .3, Z]), ...truss([-9.5, TOP, Z], [9.5, TOP, Z]));
      for (const s of [-1, 1]) { f.push(paint(box(1.3, .16, 1.3, .04), STEEL, at(s * 9.2, .08, Z)));
        for (let i = 0; i < 7; i++) l.push(paint(box(1.15, .42, .6, .04), '#2b303c', at(s * 7.55, 8.9 - i * .44 + .012 * i * i, Z + .012 * i * i, -.05 * i))); // hanging speakers
        for (let i = 0; i < 2; i++) f.push(paint(box(1.7, 1.05, 1, .05), '#2b303c', at(s * 7.1, .53 + i * 1.07, -4.6))); }
      trusses = add(melt(l), painted, rig); feet = add(melt(f), painted, ground); }
    const saw = new T.Group(); scene.add(saw);
    const tower = box(1.25, 5.2, .55, .08), CLOCK = { y: 5.65, z: -.33 };
    add(tower, dark, saw).position.set(0, 2.6, -.85);
    add(box(2.3, .22, 1.7, .06), dark, saw).position.set(0, .11, -.5);
    for (const s of [-1, 1]) add(box(.045, 4.6, .03, .01), led(PALE, .9), saw, false).position.set(s * .5, 2.5, -.565);
    add(new T.CylinderGeometry(1.3, 1.3, .42, 64).rotateX(Math.PI / 2), dark, saw).position.set(0, CLOCK.y, -.58);
    const clockRing = add(new T.TorusGeometry(1.12, .05, 12, 72), led(PALE, 1.5), saw, false); clockRing.position.set(0, CLOCK.y, -.33);
    const stageRing = add(new T.TorusGeometry(8.3, .045, 8, 140), led(PALE, 1.15), saw, false); stageRing.rotation.x = Math.PI / 2; stageRing.position.set(0, .03, .2);

    /* Moving heads. Each beam is a cone that fades with distance and toward its edges, with haze drifting through. */
    const beamShape = new T.CylinderGeometry(.09, 1.25, 1, 40, 1, true); beamShape.translate(0, -.5, 0);
    const heads = [];
    function head(x, y, z, color, len, aim) {
      const m = new T.ShaderMaterial({
        transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { c: { value: new T.Color(color) }, k: { value: 0 }, t: { value: 0 } },
        vertexShader: 'varying vec3 n,e,w; varying float v; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); e=normalize(-p.xyz); w=(modelMatrix*vec4(position,1.)).xyz; v=uv.y; gl_Position=projectionMatrix*p; }',
        fragmentShader: `uniform vec3 c; uniform float k,t; varying vec3 n,e,w; varying float v;
          void main(){ float edge=pow(abs(dot(normalize(n),normalize(e))),2.4), haze=.72+.28*sin(w.x*.9+t*.35+sin(w.y*1.3-t*.5))*sin(w.y*.7+w.x*.4-t*.27);
            gl_FragColor=linearToOutputTexel(vec4(c,k*edge*haze*(.13+.87*pow(v,2.2))*smoothstep(0.,.12,v))); }`,
      });
      const o = add(beamShape, m, rig, false); o.position.set(x, y, z); o.scale.set(1, len, 1); o.renderOrder = 2;
      const lens = add(new T.SphereGeometry(.13, 16, 10), led(color, 2.4), rig, false); lens.position.set(x, y, z);
      const glow = add(softShape, sprite(color, .8, [0, 0, 1]), rig, false); glow.position.set(x, y, z + .2); glow.scale.setScalar(aim > 0 ? 2.6 : 3.2); glow.renderOrder = 3;
      const body = add(box(.34, .5, .34, .06), dark, aim > 0 ? ground : rig, false); body.position.set(x, y + (aim > 0 ? -.3 : .3), z); if (aim > 0) ground.add(o, lens, glow);
      heads.push({ o, m, lens, glow, x, aim, side: x < -1 ? 0 : x > 1 ? 1 : -1, at: 0, i: heads.length });
    }
    [-8, -5.7, -3.4, -1.1, 1.1, 3.4, 5.7, 8].forEach((x, i) => head(x, 9.55, -4.2, i < 4 ? '#ff6a2c' : '#3d78ff', 13, -1));
    [-11.5, -8.4, -5.2, 5.2, 8.4, 11.5].forEach((x, i) => head(x, .5, -10, i < 3 ? '#ff7a3a' : '#4a84ff', 24, 1));
    const pools = [RED, BLUE].map((c, i) => { const o = add(softShape, soft(c, .3), saw, false); o.rotation.x = -Math.PI / 2; o.position.set(i ? 4.2 : -4.2, .02, .4); o.scale.set(9, 7, 1); o.renderOrder = 1; o.layers.set(1); return o; });
    const DOWN = new T.Vector3(0, -1, 0), aimAt = new T.Vector3();
    function shine(dt) {
      const level = mix(.55, 1, hourNow), on = mode === 'game' || mode === 'demo' ? 1 : .75;
      for (const q of heads) {
        const s = calm ? 0 : clockT * (.3 + (q.i % 3) * .07) + q.i * 1.9, lit = winner >= 0 ? (q.side === winner ? 1.5 : .12) : focus >= 0 ? (q.side === focus ? 1.25 + heat * .5 : .4) : tense ? .75 : 1 + (q.side === (w.lead > 0 ? 0 : 1) ? Math.abs(w.lead) * .5 : 0);
        const from = q.aim > 0 && q.i % 2 && hourNow < .4 ? .35 : 1; // the last beams join in later in the game
        q.at += (lit * from * level * on - q.at) * Math.min(1, dt * 5);
        if (q.aim < 0) { if (winner >= 0) aimAt.set((winner ? 1 : -1) * ARM * .95 - q.x, -9, 3.2); else aimAt.set(Math.sin(s) * 2.6 - q.x * .1, -9, 1.5 + Math.cos(s * .8) * 1.6); }
        else aimAt.set(q.x * .62 + Math.sin(s) * 5, 15, -5 + Math.cos(s * .7) * 3);
        q.o.quaternion.setFromUnitVectors(DOWN, aimAt.normalize());
        q.m.uniforms.k.value = q.at * (q.aim < 0 ? .62 : .34); q.m.uniforms.t.value = calm ? 0 : clockT; q.glow.material.uniforms.k.value = .75 * q.at;
      }
      pools.forEach((o, i) => { o.material.uniforms.k.value = .26 * (winner >= 0 ? (winner === i ? 1.7 : .2) : focus === i ? 1.5 : 1); });
      rims.forEach((l, i) => { l.intensity = (i ? 160 : 110) * (winner >= 0 && winner !== i ? .3 : 1); });
    }

    /* ---------- The balance ---------- */
    const beam = new T.Group(); beam.position.set(0, BEAM, .15); saw.add(beam);
    let ARM = 3.75, SCREEN = 2.75, narrow = false, heat = 0;
    const half = [RED, BLUE].map((c, i) => { const o = add(box(1, .34, .5, .06), metal('#8d94a6', .26, 1), beam), s = add(box(1, .05, .03, .01), led(c, 1.5), beam, false); s.position.z = .262; o.strip = s; o.dir = i ? 1 : -1; return o; });
    add(new T.CylinderGeometry(.36, .36, .8, 48).rotateX(Math.PI / 2), metal('#aab0bf', .2, 1), beam);
    add(new T.TorusGeometry(.25, .025, 8, 40), led(PALE, 1.4), beam, false).position.z = .41;

    const DEPTH = 2.5;
    const ends = [0, 1].map(i => {
      const g = new T.Group(), c = i ? BLUE : RED; saw.add(g);
      const floor = add(box(4.6, .2, DEPTH, .04), dark, g); floor.position.y = -.1;
      const sign = add(box(4.6, SKIRT, .16, .05), dark, g); sign.position.set(0, -SKIRT / 2, DEPTH / 2);
      const signHole = hole(g, 4.3, SKIRT - .2, c); signHole.position.set(0, -SKIRT / 2, DEPTH / 2 + .082); signHole.children[0].material.color.multiplyScalar(.35);
      const glass = new T.MeshStandardMaterial({ color: '#cfd8ff', metalness: .2, transparent: true, opacity: .13, roughness: .04, depthWrite: false });
      const front = add(box(4.6, .85, .05, .02), glass, g, false); front.position.set(0, .42, DEPTH / 2 - .02);
      const rails = new T.Group(); g.add(rails);
      for (const s of [-1, 1]) { const o = add(box(.07, .95, DEPTH, .03), dark, rails); o.position.set(s * 2.24, .42, 0); o.s = s; }
      const lip = add(box(4.6, .045, .06, .02), led(c, 1.8), g, false); lip.position.set(0, .87, DEPTH / 2 - .02);
      const under = add(box(4.6, .05, .06, .02), led(c, 1.8), g, false); under.position.set(0, -SKIRT - .03, DEPTH / 2);
      const rig = new T.Group(); g.add(rig); // the screen; this is what gets launched
      const posts = [-1, 1].map(s => { const o = add(box(.09, 1.4, .09, .03), metal('#8d94a6', .3, 1), rig); o.s = s; return o; });
      const frame = add(box(1, 1, .16, .04), dark, rig), pane = hole(rig, 1, 1, c), edge = add(box(1, 1, .05, .03), led(c, 1.9), rig, false);
      const halo = add(softShape, soft(c, .5), rig, false); halo.renderOrder = -1;
      const rays = add(softShape, beams(GOLD), rig, false); rays.renderOrder = -1; rays.scale.setScalar(11); rays.visible = false; rays.layers.set(1);
      return { g, rig, posts, frame, pane, edge, halo, rays, plain: edge.material.color.clone(), won: 0, floor, sign, signHole, front, lip, under, rails, wide: false, sway: spring(0), y: 0, vy: 0, ay: 0, in: 1, out: null, pulse: 0, w: 1, h: 1 };
    });

    /* The piston under each end that launches the loser */
    const goldEdge = new T.Color(GOLD).multiplyScalar(2.1);
    const pistons = [0, 1].map(i => {
      const g = new T.Group(); scene.add(g); const c = i ? BLUE : RED;
      const f = add(new T.CylinderGeometry(.62, .62, .26, 48), metal('#c5cad6', .18, 1), g), ring = add(new T.TorusGeometry(.63, .04, 8, 48).rotateX(Math.PI / 2), led(c, 2), f, false);
      const rodd = add(new T.CylinderGeometry(.24, .24, 1, 32).translate(0, .5, 0), metal('#e6e9f0', .12, 1), g), sleeve = add(new T.CylinderGeometry(.44, .5, .7, 40).translate(0, .35, 0), dark, g);
      g.visible = false; return { g, f, c: rodd, t: -1 };
    });

    /* ---------- Balls ---------- */
    const MAX = 130, R = .2, TRAYX = 2.1, BACK = -.62, FRONT = DEPTH / 2 - .1;
    const ballMesh = new T.InstancedMesh(new T.SphereGeometry(1, 24, 16), new T.MeshStandardMaterial({ roughness: .2, metalness: 0, envMapIntensity: .42 }), MAX * 2 + 220);
    ballMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); ballMesh.castShadow = ballMesh.receiveShadow = true; ballMesh.frustumCulled = false; scene.add(ballMesh);
    const tray = [[], []], loose = [], queue = [];
    const shades = [['#ff4a12', '#ff6a24', '#e83408', '#ff8a3c', '#c92a06'], ['#1f56ff', '#3f7dff', '#143ad8', '#5a9bff', '#0f2fb4']].map(l => l.map(c => new T.Color(c)));
    let gravity = 15, slack = 1;
    function spawn(side, big, name) {
      const t = tray[side], r = big ? .5 : R * rand(.92, 1.08);
      if (t.length >= MAX) { const i = t.findIndex(b => b.r < .4 && b.y < .5); t.splice(Math.max(0, i), 1); }
      const b = { x: rand(-1, 1) * (narrow ? 1 : 1.6) * slack, y: 4.7 + rand(0, .8), z: rand(BACK + .5, FRONT - .5), vx: rand(-.6, .6), vy: big ? -7 : -3, vz: 0, r, c: big ? new T.Color(GOLD) : shades[side][Math.floor(rand(0, 5))], big, fresh: true, spin: rand(0, 6) };
      t.push(b);
      if (name) tag(side, b, name, big);
    }
    /* Names travel with their ball for a moment */
    const named = [];
    function tag(side, b, name, big) {
      const mine = named.filter(n => n.side === side);
      if (mine.length >= 3) { if (!big && mine[mine.length - 1].age < .22) return; const old = mine[0]; old.el.remove(); named.splice(named.indexOf(old), 1); }
      const e = h('u' + (big ? '.big' : ''), { 'data-side': side }, name); tags.append(e);
      named.push({ side, b, el: e, age: 0 });
    }
    function rollBalls(side, dt) {
      const e = ends[side], t = tray[side], n = t.length, wx = TRAYX * slack, g = Math.max(1.5, gravity + e.ay);
      for (const b of t) {
        b.px = b.x; b.py = b.y; b.pz = b.z;
        b.vy -= g * dt; b.vx -= e.sway.v * .4 * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.touch = false;
      }
      for (let k = 0; k < 4; k++) {
        for (let i = 0; i < n; i++) {
          const a = t[i];
          for (let j = i + 1; j < n; j++) {
            const b = t[j], dy = b.y - a.y, s = a.r + b.r;
            if (dy > s || dy < -s) continue;
            const dx = b.x - a.x; if (dx > s || dx < -s) continue;
            const dz = b.z - a.z, q = dx * dx + dy * dy + dz * dz;
            if (q >= s * s || q === 0) continue;
            const d = Math.sqrt(q), push = (s - d) / d, ma = b.r * b.r * b.r, mb = a.r * a.r * a.r, u = push * ma / (ma + mb), v = push - u;
            a.x -= dx * u; a.y -= dy * u; a.z -= dz * u; b.x += dx * v; b.y += dy * v; b.z += dz * v;
            a.touch = b.touch = true;
          }
        }
        for (const b of t) {
          if (b.y < b.r) { b.y = b.r; b.touch = true; }
          if (b.x > wx - b.r) b.x = wx - b.r; else if (b.x < b.r - wx) b.x = b.r - wx;
          if (b.z > FRONT - b.r) b.z = FRONT - b.r; else if (b.z < BACK + b.r) b.z = BACK + b.r;
        }
      }
      for (const b of t) {
        const f = b.touch ? .93 : 1;
        let vy = (b.y - b.py) / dt; b.vx = (b.x - b.px) / dt * f; b.vz = (b.z - b.pz) / dt * f;
        if (b.touch && b.fresh) { // first landing: a real bounce, and the whole end feels it
          b.fresh = false; vy = Math.min(4.5, -b.vy * .34); e.sway.v += b.x * (b.big ? .28 : .03); tilt.v += (side ? -1 : 1) * (b.big ? .5 : .035); if (b.big) shake = Math.max(shake, .35);
        }
        b.vy = clamp(vy, -16, 6) * f; b.spin += (b.vx + b.vz) * dt;
      }
    }

    /* ---------- Paper, sparks, smoke ---------- */
    const BITS = 700, bits = [], flakes = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ side: T.DoubleSide, fog: false, toneMapped: false }), BITS);
    flakes.instanceMatrix.setUsage(T.DynamicDrawUsage); flakes.frustumCulled = false; scene.add(flakes);
    const sparks = [], SPARKS = 700, sparkMesh = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshBasicMaterial({ toneMapped: false, fog: false }), SPARKS);
    sparkMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); sparkMesh.frustumCulled = false; scene.add(sparkMesh);
    const paper = [GOLD, PALE, '#ffd894', '#cfd6e6', GOLD, PALE].map(c => new T.Color(c));
    function burst(x, y, z, n, power, up = 1) {
      for (let i = 0; i < n && bits.length < BITS; i++) { const a = rand(0, 6.28), s = rand(.2, 1) * power; bits.push({ x, y, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rand(.3, 1) * power * up, c: paper[i % 6], a: rand(0, 6), b: rand(0, 6), s: rand(.06, .12), life: rand(2.6, 4.5) }); }
    }
    function firework(x, y, z) {
      const c = paper[Math.floor(rand(0, 5))], n = 70;
      for (let i = 0; i < n && sparks.length < SPARKS; i++) { const u = rand(-1, 1), a = rand(0, 6.28), q = Math.sqrt(1 - u * u), s = 7.5 * rand(.85, 1.05); sparks.push({ x, y, z, vx: Math.cos(a) * q * s, vy: u * s, vz: Math.sin(a) * q * s, c: i % 4 ? c : paper[5], life: 1, k: rand(.55, .85) }); }
    }
    let rockets = 0, nextRocket = 0, jets = 0, nextJet = 0;
    function fountain(x, y, z, n, up) { // stage pyro: a jet of gold sparks
      for (let i = 0; i < n && sparks.length < SPARKS; i++) { const a = rand(0, 6.28), s = rand(.2, 2.6); sparks.push({ x, y, z, vx: Math.cos(a) * s, vy: up * rand(.5, 1), vz: Math.sin(a) * s, c: i % 3 ? paper[0] : paper[1], life: 1, k: rand(.7, 1.3), heavy: 9 }); }
    }
    const smoke = Array.from({ length: 16 }, (_, i) => { const o = add(softShape, sprite('#aab0c4', 0, i % 2 ? [1, 0, 0] : [0, 1, 0], false), scene, false); o.visible = false; o.renderOrder = 4; o.t = 9; o.rotation.z = i; return o; });
    /* Haze rolling slowly behind the balance, in each side's light */
    const haze = Array.from({ length: 9 }, (_, i) => { const o = add(softShape, sprite('#fff', 0, i % 3 ? [1, 0, 0] : [0, 1, 0]), scene, false); o.layers.set(1); o.renderOrder = 1; o.position.set(0, .9 + (i % 3) * .5, -3 - (i % 4) * 1.3); o.scale.set(9 + i % 3 * 2, 5.5 + i % 2, 1); return o; });
    const warmHaze = new T.Color('#ff7a42'), coldHaze = new T.Color('#4a80ff');
    function drift() {
      haze.forEach((o, i) => {
        const x = ((i * 3.4 + clockT * (.22 + i % 3 * .07)) % 30) - 15, m = o.material.uniforms;
        o.position.x = x; o.rotation.z = Math.sin(clockT * .05 + i) * .35;
        m.c.value.copy(warmHaze).lerp(coldHaze, Math.min(1, Math.max(0, x / 9 + .5)));
        m.k.value = .3 * Math.min(1, (15 - Math.abs(x)) / 4);
        o.visible = mode === 'game' || mode === 'demo' || mode === 'final';
      });
    }
    function puff(x, y, z, n) { for (const o of smoke) { if (o.t < 2.4) continue; if (n-- <= 0) return; o.t = 0; o.position.set(x + rand(-1, 1), y, z + rand(-.6, .6)); o.v = [rand(-2.4, 2.4), rand(.3, 1.6), rand(0, 1.2)]; o.big = rand(2, 4); } }

    /* ---------- The ring of screens ---------- */
    const ring = new T.Group(); ring.position.set(RING.x, RING.y, RING.z); scene.add(ring);
    { const l = [], r = RING.r;
      for (const [d, z] of [[-.28, -.28], [.28, -.28], [-.28, .28], [.28, .28]]) l.push(paint(new T.TorusGeometry(r + d, .05, 8, 120), STEEL, at(0, 0, z - .35)));
      for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, b = (i + 1) / 72 * Math.PI * 2, p = (q, d, z) => [Math.cos(q) * (r + d), Math.sin(q) * (r + d), z - .35], s = i % 2 ? .28 : -.28; l.push(paint(rod(p(a, s, .28), p(b, -s, .28), .02, 5), STEEL), paint(rod(p(a, -.28, s), p(b, -.28, -s), .02, 5), STEEL)); }
      add(melt(l), painted, ring);
      for (const d of [-.42, .42]) add(new T.TorusGeometry(r + d, .028, 8, 160), led(PALE, 1.6), ring, false).position.z = -.2; }
    const SEATS = 64, seatMesh = new T.InstancedMesh(box(1, 1, .16, .03), metal('#39404f', .4, .5), SEATS), seatHole = new T.InstancedMesh(new T.PlaneGeometry(1, 1), nothing, SEATS);
    for (const o of [seatMesh, seatHole]) { o.frustumCulled = false; o.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(o); } seatHole.layers.set(1);
    let seats = [], spin = 0, seatSize = 1;

    /* The winner's stand */
    const stand = new T.Group(); scene.add(stand); stand.visible = false;
    for (const [r, y, hh] of [[3.2, .25, .5], [2.5, .72, .45], [1.8, 1.15, .4]]) { add(new T.CylinderGeometry(r, r, hh, 80), dark, stand).position.y = y; const o = add(new T.TorusGeometry(r, .03, 8, 110), led(GOLD, 1.7), stand, false); o.rotation.x = Math.PI / 2; o.position.y = y + hh / 2; }
    const cup = new T.Group(); stand.add(cup);
    const cupFrame = add(box(1, 1, .24, .04), metal('#ffb84a', .2, 1), cup), cupPane = hole(cup, 1, 1, GOLD), cupHalo = add(softShape, soft(GOLD, .5), cup, false); cupHalo.position.z = -.3; const cupRays = add(softShape, beams(GOLD), cup, false); cupRays.position.z = -.5; cupRays.scale.setScalar(16); cupRays.renderOrder = -1; cupRays.layers.set(1); cupRays.material.uniforms.k.value = .6; cupHalo.renderOrder = -1;
    let cupWide = false;

    /* ---------- State ---------- */
    let mode = 'game', focus = -1, tense = false, shake = 0, clockT = 0, place = '', hour = 0, hourNow = 0, winner = -1, W = 1, H = 1, ratio = 1, visible = true;
    const tilt = spring(0), eye = { x: spring(0), y: spring(4), z: spring(26), tx: spring(0), ty: spring(3.6), tz: spring(0) };

    /* Portrait screens bring the two ends closer and make the signs taller */
    function proportions() {
      narrow = W / H < .95;
      ARM = narrow ? 2.3 : 3.75;
      const width = narrow ? 4.1 : 4.6, k = width / 4.6;
      slack = k;
      for (const e of ends) {
        const sk = narrow ? 1.95 : SKIRT, dir = e === ends[0] ? -1 : 1;
        e.arm = ARM * dir; e.skirt = sk; e.width = width;
        e.floor.scale.x = e.front.scale.x = e.lip.scale.x = e.sign.scale.x = k; e.sign.scale.y = sk / SKIRT;
        e.sign.position.y = e.signHole.position.y = -sk / 2; e.signHole.scale.set(width - .3, sk - .2, 1);
        for (const r of e.rails.children) r.position.x = r.s * (width / 2 - .06);
        const high = narrow ? 2.6 : SCREEN;
        e.h = e.wide ? (narrow ? 2.15 : 2.45) : high; e.w = e.wide ? e.h * 16 / 9 : high;
        e.frame.scale.set(e.w + .16, e.h + .16, 1); e.pane.scale.set(e.w, e.h, 1); e.edge.scale.set(e.w + .24, e.h + .24, 1); e.halo.scale.set(e.w * 2.1, e.h * 2.1, 1);
        // The screen stands behind its sign, so seen from the middle it looked pushed inwards. Moving it out lines the two up.
        const far = Math.max((narrow ? 12.5 : 10.3) / 2, (narrow ? 9.1 : 13.4) / 2 / (W / H)) / Math.tan(cam.fov * Math.PI / 360) + 1.2;
        const x = e.arm * ((far + .9) / (far - 1.33) - 1), y = 1.12 + e.h / 2;
        e.frame.position.set(x, y, -.98); e.pane.position.set(x, y, -.896); e.edge.position.set(x, y, -1.03); e.halo.position.set(x, y, -1.2); e.rays.position.set(x, y, -1.4);
        for (const p of e.posts) p.position.set(x + p.s * e.w * .36, .6, -.98);
        e.under.scale.x = k; e.under.position.y = -sk - .03;
      }
      half.forEach(o => { o.scale.x = o.strip.scale.x = ARM; o.position.x = o.strip.position.x = o.dir * ARM / 2; });
      lift = narrow ? 1.1 : 0;
      const n = cupWide ? 2.9 : 3.6; cupFrame.scale.set((cupWide ? n * 16 / 9 : n) + .4, n + .4, 1); cupPane.scale.set(cupWide ? n * 16 / 9 : n, n, 1); cupPane.position.z = .126; cupHalo.scale.set(cupPane.scale.x * 2.2, n * 2.2, 1); cup.position.set(0, 1.4 + n / 2 + .2, 0);
    }
    let lift = 0;

    /* Where the camera wants to be */
    function shot() {
      const a = W / H, tan = Math.tan(cam.fov * Math.PI / 360);
      const fit = (ww, hh) => Math.max(hh / 2 / tan, ww / 2 / tan / a);
      if (mode === 'wheel' || mode === 'lobby') {
        const side = innerWidth > 860, part = side ? .44 : 1, d = side ? Math.max(fit(12.4 / part, 13), 20) : mode === 'lobby' ? fit(12.4, 27) : fit(13, 25);
        const x = RING.x - (side ? d * tan * a * .55 : 0), y = RING.y - (side ? 0 : d * tan * (mode === 'lobby' ? .42 : .3)); // the wheel sits beside, or above, the panel
        return { x, y: y - .3, z: RING.z + d, tx: x, ty: y + .1, tz: RING.z };
      }
      if (mode === 'final') {
        const side = innerWidth > 860, d = fit(side ? 17 : 9.4, 8.2), x = side ? d * tan * a * .42 : 0; // on a wide window the words stand beside the winner
        return { x: x + Math.sin(clockT * .22) * 1.6, y: 3.7, z: d + 1, tx: x, ty: 3.7, tz: 0 };
      }
      const wide = narrow ? 9.1 : 13.4, high = mode === 'demo' ? (narrow ? 14.5 : 11.9) : narrow ? 12.5 : 10.3, d = fit(wide, high);
      const mid = mode === 'demo' ? (narrow ? 5.4 : 5.15) : narrow ? 4.2 : 3.75; // the front page keeps room for its headline
      let s = { x: 0, y: mid + .6, z: d + 1.2, tx: 0, ty: mid, tz: 0 };
      const who = winner >= 0 ? winner : focus;
      if (who >= 0 && !calm) {
        const x = (who ? 1 : -1) * ARM, k = narrow ? .96 : .92;
        s = { x: x * .25, y: mid + .2, z: d * k, tx: x * (narrow ? .2 : .3), ty: mid + (winner >= 0 ? -.1 : .1), tz: 0 };
      } else if (tense && !calm) s.z *= .93;
      return s;
    }
    /* ---------- Placing page elements under the holes ---------- */
    const P = m4(), Q = m4(), L = m4(), v3 = new T.Vector3(), q4 = new T.Quaternion(), s3 = new T.Vector3(), c1 = new T.Color(), c2 = new T.Color();
    function lay(e, matrix, ww, hh, pw, ph, on = true) {
      if (!on) { if (e.style.visibility !== 'hidden') e.style.visibility = 'hidden'; return; }
      L.set(ww / pw, 0, 0, -ww / 2, 0, -hh / ph, 0, hh / 2, 0, 0, 1, 0, 0, 0, 0, 1);
      Q.multiplyMatrices(matrix, L).premultiply(P);
      if (Q.elements[15] < .1) { e.style.visibility = 'hidden'; return; }
      e.style.visibility = 'visible';
      if (e.pw !== pw || e.ph !== ph) { e.pw = pw; e.ph = ph; e.style.width = pw + 'px'; e.style.height = ph + 'px'; }
      e.style.transform = 'matrix3d(' + Q.elements.map(n => Math.abs(n) < 1e-7 ? 0 : +n.toPrecision(8)).join() + ')';
    }
    const unit = m4();
    const flat = (o) => { unit.copy(o.matrixWorld); return unit.scale(s3.set(1 / o.scale.x, 1 / o.scale.y, 1)); };

    /* ---------- The hour: the show starts dim and ends with everything on ---------- */
    function light() {
      const X = PLACES[place], k = mix(.8, 1.12, hourNow);
      view.material.color.setScalar(X.dim * k); fill.intensity = mix(.42, .6, hourNow); scene.environmentIntensity = mix(1.5, 1.9, hourNow) * (X.mirror || 1);
    }
    const photos = {};
    function dressPlace() {
      const X = PLACES[place], a = (90 - X.hi) / 180 * Math.PI, b = (X.hi - X.lo) / 180 * Math.PI, name = place, span = (X.span || 130) / 180 * Math.PI;
      view.geometry.dispose(); view.geometry = new T.SphereGeometry(300, 64, 24, Math.PI * 1.5 - span / 2, span, a, b); view.geometry.scale(-1, 1, 1);
      view.material.side = T.DoubleSide; key.color.set(X.warm); gravity = X.gravity; scene.fog.color.set(X.haze);
      floor.material.uniforms.base.value.set(X.floor); floor.material.uniforms.warm.value.set(X.warm);
      const show = p => { if (place !== name) return; view.material.map = p.bg; view.material.needsUpdate = true; view.visible = !!p.bg; if (p.env) scene.environment = p.env; };
      if (!photos[name]) {
        const p = photos[name] = {};
        load.load(`img/bg-${name}.webp`, t => { t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; p.bg = t; show(p); });
        load.load(`img/env-${name}.jpg`, t => { t.colorSpace = T.SRGBColorSpace; t.mapping = T.EquirectangularReflectionMapping; p.env = pm.fromEquirectangular(t).texture; t.dispose(); show(p); });
      }
      show(photos[name]); light();
    }

    /* ---------- One moment ---------- */
    const O = new T.Object3D();
    function put(mesh, i, x, y, z, s, rx = 0, ry = 0, rz = 0, c) { O.position.set(x, y, z); O.rotation.set(rx, ry, rz); if (typeof s === 'number') O.scale.setScalar(s); else O.scale.set(...s); O.updateMatrix(); mesh.setMatrixAt(i, O.matrix); if (c) mesh.setColorAt(i, c); }

    function live(dt) {
      clockT += dt;
      const game = mode === 'game' || mode === 'demo';
      hourNow += (hour - hourNow) * Math.min(1, dt * .8); if (Math.abs(hour - hourNow) > .0005 || !live.lit) { light(); live.lit = true; }
      saw.visible = game; rig.visible = ground.visible = mode !== 'wheel' && mode !== 'lobby'; rig.position.y = mode === 'demo' ? 5 : PLACES[place].rigged ? 3 : 0; trusses.visible = feet.visible = !PLACES[place].rigged; stand.visible = mode === 'final';

      // Votes waiting to fall: a flood comes down as rain, not as one lump
      let n = calm ? queue.length : Math.ceil(queue.length * dt * 5);
      while (n-- > 0 && queue.length) spawn(...queue.shift());

      // The beam leans to the heavier side
      tilt.to = clamp(w.lead * 1.25, -1, 1) * .24 * (narrow ? 1.25 : 1);
      const hit = pistons.find(g => g.t >= 0 && g.t < 1.4);
      if (hit) tilt.to = (pistons.indexOf(hit) ? 1 : -1) * .27;
      pull(tilt, dt, hit ? 190 : 34, hit ? 15 : 4.6); tilt.at = clamp(tilt.at, -.36, .36);
      beam.rotation.z = tilt.at; beam.position.y = BEAM + lift;
      ends.forEach((e, i) => {
        const y = BEAM + lift + DECK + Math.sin(tilt.at) * e.arm, v = (y - e.y) / dt; e.ay = clamp((v - e.vy) / dt, -40, 40); if (!e.y) e.ay = 0; e.vy = v; e.y = y;
        pull(e.sway, dt, 60, 5); e.sway.at = clamp(e.sway.at, -.1, .1);
        e.g.position.set(Math.cos(tilt.at) * e.arm, y, .15); e.g.rotation.z = e.sway.at + (tense && !calm ? Math.sin(clockT * 34 + i) * .006 : 0);
        // Arriving from the sky, being knocked into it, or just standing there bobbing to the music
        const r = e.rig;
        if (e.out) {
          const o = e.out; o.t += dt; o.vy -= 3.2 * dt;
          r.position.set(o.x += o.vx * dt, o.y += o.vy * dt, o.z += o.vz * dt); r.rotation.set(o.t * 3.1 * o.s, o.t * 1.6, o.t * 4.2 * o.s); r.visible = o.t < 2.1;
          r.scale.setScalar(clamp(1 - (o.t - 1.4) / .7));
          if (o.t > 2.05 && !o.gone) { o.gone = true; const p = v3.set(0, 1, 0).applyMatrix4(r.matrixWorld); firework(p.x, Math.min(p.y, 12), Math.max(p.z, -28)); }
        } else {
          if (e.in < 1) { const was = e.in; e.in = Math.min(1, e.in + dt / .85); if (was < .62 && e.in >= .62) { tilt.v += (i ? -1 : 1) * .5; shake = Math.max(shake, .22); puff(e.arm, y + .2, .6, 3); } }
          const fall = e.in < .62 ? 11 * (1 - (Math.max(0, e.in) / .62) ** 2) : 0, sq = .35 * (e.in >= .62 && e.in < 1 ? Math.sin((e.in - .62) / .38 * Math.PI * 2.5) * .14 * (1 - e.in) * 2.6 : 0);
          const beat = focus === i && !calm ? Math.abs(Math.sin(clockT * 6.2)) : 0; heat = Math.max(heat * (1 - dt * 3), beat); e.pulse += (beat - e.pulse) * Math.min(1, dt * 14);
          r.visible = true; r.position.set(0, fall, 0); r.rotation.set(0, 0, focus === i && !calm ? 0 : 0); r.scale.set(1 + sq * .6, 1 - sq + e.pulse * .008, 1);
          // The winner's screen comes forward, its frame turns gold and light opens behind it
          e.won += ((winner === i ? 1 : 0) - e.won) * (calm ? 1 : Math.min(1, dt * 5));
          r.scale.multiplyScalar(1 + e.won * .13);
          e.edge.material.color.copy(e.plain).lerp(goldEdge, e.won);
          e.rays.visible = e.won > .01; e.rays.material.uniforms.k.value = e.won * .8; e.rays.material.uniforms.t.value = calm ? 0 : clockT;
          e.halo.material.uniforms.k.value = .34 + e.pulse * .5 + e.won * .4;
        }
      });
      if (game) { let left = Math.min(dt, .05); while (left > 1e-4) { const s = Math.min(left, 1 / 60); rollBalls(0, s); rollBalls(1, s); left -= s; } }

      // The piston
      pistons.forEach((g, i) => {
        if (g.t < 0) return;
        const was = g.t; g.t += dt; const e = ends[i], under = e.y - 1.1;
        const reach = g.t < .16 ? mix(.1, under, ease(g.t / .16)) : g.t < 1.3 ? under + Math.sin(g.t * 26) * .13 * Math.exp(-(g.t - .16) * 5) : mix(under, -1.4, ease((g.t - 1.3) / .5));
        g.g.visible = g.t < 1.8; g.g.position.set(e.g.position.x, 0, .15); g.f.position.y = Math.max(.6, reach - .1); g.c.scale.y = Math.max(.05, reach - .1);
        if (was < .13 && g.t >= .13) smash(i);
        if (g.t > 1.8) g.t = -1;
      });

      // Balls: those in the trays, then the ones flying about
      let k = 0;
      for (const s of [0, 1]) for (const b of tray[s]) { if (!game) break; const e = ends[s], c = Math.cos(e.sway.at), q = Math.sin(e.sway.at); put(ballMesh, k++, e.g.position.x + b.x * c - b.y * q, e.g.position.y + b.y * c + b.x * q, .15 + b.z, b.r, 0, 0, 0, b.c); }
      for (let i = loose.length - 1; i >= 0; i--) {
        const b = loose[i]; b.life -= dt; b.vy -= gravity * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        const g = b.r;
        if (b.y < g) { b.y = g; b.vy = Math.abs(b.vy) * .55; b.vx *= .8; b.vz *= .8; }
        if (b.life < 0) { loose.splice(i, 1); continue; }
        if (game && k < ballMesh.instanceMatrix.count) put(ballMesh, k++, b.x, b.y, b.z, b.r * clamp(b.life * 2), 0, 0, 0, b.c);
      }
      ballMesh.count = k; ballMesh.instanceMatrix.needsUpdate = true; if (ballMesh.instanceColor) ballMesh.instanceColor.needsUpdate = true;

      // Paper, sparks, snow
      for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.life -= dt; if (b.life < 0) { bits.splice(i, 1); continue; } const d = Math.exp(-dt * 1.6); b.vx *= d; b.vz *= d; b.vy = b.vy * d - 5 * dt; b.vy = Math.max(b.vy, -1.9); b.x += (b.vx + Math.sin(clockT * 3 + b.a) * .4) * dt; b.y += b.vy * dt; b.z += b.vz * dt; }
      bits.forEach((b, i) => put(flakes, i, b.x, b.y, b.z, b.s * clamp(b.life * 3), b.a + clockT * 5, b.b + clockT * 3, 0, b.c)); flakes.count = bits.length; flakes.instanceMatrix.needsUpdate = true; if (flakes.instanceColor) flakes.instanceColor.needsUpdate = true;
      if (rockets > 0 && (nextRocket -= dt) < 0) { rockets--; nextRocket = rand(.25, .8); firework(rand(-11, 11), rand(8, 13), rand(-22, -12)); }
      for (let i = sparks.length - 1; i >= 0; i--) { const b = sparks[i]; b.life -= dt * b.k; if (b.life < 0) { sparks.splice(i, 1); continue; } const d = Math.exp(-dt * 1.9); b.vx *= d; b.vy = b.vy * d - (b.heavy || 1.6) * dt; b.vz *= d; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; }
      sparks.forEach((b, i) => put(sparkMesh, i, b.x, b.y, b.z, (b.heavy ? .05 : .085) * b.life, 0, 0, 0, b.c)); sparkMesh.count = sparks.length; sparkMesh.instanceMatrix.needsUpdate = true; if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
      drift();
      for (const o of smoke) { if (o.t >= 2.4) { o.visible = false; continue; } o.t += dt; const u = o.t / 2.4; o.visible = true; for (let i = 0; i < 3; i++) o.v[i] *= Math.exp(-dt * 1.4); o.position.x += o.v[0] * dt; o.position.y += o.v[1] * dt; o.position.z += o.v[2] * dt; o.scale.setScalar(o.big * (.6 + u * 1.6)); o.material.uniforms.k.value = .3 * (1 - u) * Math.min(1, u * 8); }

      // The ring turns; its screens stay upright. During a battle it is only a ring of light.
      if (!calm) spin += dt * .07;
      ring.rotation.z = spin;
      const big = seatSize, full = mode === 'wheel' || mode === 'lobby';
      ring.visible = full || mode === 'game';
      seats.forEach((s, i) => {
        const a = spin + Math.PI / 2 - i / seats.length * Math.PI * 2; s.age += dt;
        const pop = calm ? 1 : back(s.age / .7), x = RING.x + Math.cos(a) * RING.r, y = RING.y + Math.sin(a) * RING.r, z = RING.z + .25;
        put(seatMesh, i, x, y, z, full ? big : 0, 0, 0, 0);
        put(seatHole, i, x, y, z + big * .08 + .006, full && s.el && !s.out ? big * .92 * pop : 0, 0, 0, 0); seatHole.getMatrixAt(i, s.m);
      });
      for (const o of [seatMesh, seatHole]) { o.count = seats.length; o.instanceMatrix.needsUpdate = true; }
      if (!calm) { cup.rotation.y = Math.sin(clockT * .7) * .12; cupRays.material.uniforms.t.value = clockT; }
      if (jets > 0 && (nextJet -= dt) < 0) { jets--; nextJet = .6; for (const x of [-3.6, 3.6]) fountain(x, .2, 1.4, 70, 12); }
      shine(dt);

      // Camera
      const s = shot(), stiff = calm ? 0 : mode === 'wheel' || mode === 'lobby' ? 9 : 13;
      for (const c in eye) { eye[c].to = s[c]; if (calm || live.cut) { eye[c].at = s[c]; eye[c].v = 0; } else pull(eye[c], dt, stiff, 2 * Math.sqrt(stiff)); }
      live.cut = false;
      shake *= Math.exp(-dt * 5);
      const j = calm ? 0 : shake, idle = calm ? 0 : 1;
      cam.position.set(eye.x.at + Math.sin(clockT * .31) * .35 * idle + rand(-j, j), eye.y.at + Math.sin(clockT * .23) * .18 * idle + rand(-j, j), eye.z.at);
      cam.lookAt(eye.tx.at + rand(-j, j) * .4, eye.ty.at + rand(-j, j) * .4, eye.tz.at);
    }

    function smash(i) { // the piston connects
      const e = ends[i], dir = i ? 1 : -1, x = e.g.position.x; shake = 1;
      e.out = { t: 0, x: 0, y: 0, z: 0, vx: dir * 2.6, vy: 13.5, vz: -10, s: -dir };
      for (const b of tray[i]) if (loose.length < 215) loose.push({ x: x + b.x, y: e.y + b.y, z: .15 + b.z, vx: b.x * 2 + rand(-2, 2) + dir * 1.5, vy: rand(6, 13), vz: rand(-3, 6), r: b.r, c: b.c, life: rand(2.2, 4) });
      tray[i].length = 0; puff(x, e.y + .3, .6, 10); fountain(x, e.y + .3, .2, 150, 13);
    }

    function draw() {
      scene.updateMatrixWorld(); cam.updateMatrixWorld();
      P.set(W / 2, 0, 0, W / 2, 0, -H / 2, 0, H / 2, 0, 0, 1, 0, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      const game = saw.visible, px = H / (2 * Math.tan(cam.fov * Math.PI / 360)); // px: pixels per metre, one metre away
      const scale = Math.max(38, Math.round(px / shotZ() / 10) * 10); // page pixels per metre for the signs
      ends.forEach((e, i) => {
        const big = e.wide ? 720 : 480;
        lay(screens[i], flat(e.pane), e.w, e.h, big, big * e.h / e.w, game && e.rig.visible);
        const pw = e.width - .3, ph = e.skirt - .2; lay(plates[i], flat(e.signHole), pw, ph, Math.round(pw * scale), Math.round(ph * scale), game);
      });
      unit.makeTranslation(0, CLOCK.y, -.33); lay(clock.parentNode, unit, 2, 2, 200, 200, game);
      lay(champ, flat(cupPane), cupPane.scale.x, cupPane.scale.y, cupWide ? 720 : 480, cupWide ? 405 : 480, stand.visible);
      for (const s of seats) if (s.el) { unit.copy(s.m); const k = Math.max(.001, s3.setFromMatrixScale(unit).x); unit.scale(s3.set(1 / k, 1 / k, 1)); lay(s.el, unit, k, k, 120, 120, k > .02); }
      for (let i = named.length - 1; i >= 0; i--) {
        const n = named[i]; if (n.age > 1.5 || !game) { n.el.remove(); named.splice(i, 1); continue; }
        const e = ends[n.side]; v3.set(e.g.position.x + n.b.x, e.g.position.y + n.b.y + n.b.r + .28, .15 + n.b.z).project(cam);
        n.el.style.transform = `translate(${((v3.x + 1) / 2 * W).toFixed(1)}px,${((1 - v3.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%)`; n.el.style.opacity = clamp((1.5 - n.age) * 4);
      }
      gl.render(scene, cam);
    }
    const shotZ = () => { const k = [focus, winner]; focus = winner = -1; const z = shot().z; [focus, winner] = k; return z; };
    { const o = hole(saw, 1, 1); o.geometry = new T.CircleGeometry(1.08, 64); o.position.set(0, CLOCK.y, -.36); }

    /* ---------- The loop. Slower machines get fewer pixels, then no reflections and no shadows. ---------- */
    let last = 0, slow = 0, frames = 0;
    function tick(now) {
      requestAnimationFrame(tick);
      if (!visible || document.hidden || !W || !el.isConnected) { last = now; return; }
      const gap = (now - last) / 1000; last = now;
      if (gap > .5) return;
      frames++; if (frames > 40) { slow = slow * .96 + (gap > .026 ? .04 : 0); if (slow > .55 && ratio > .6) { ratio *= .8; slow = 0; frames = 0; if (ratio < .75) { key.castShadow = false; floor.visible = false; dry.visible = true; } size(); } }
      step(Math.min(gap, .05)); draw();
    }
    function step(dt) { for (const n of named) n.age += dt; live(dt); }
    function size() {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
      const turned = (W / H < .95) !== (r.width / r.height < .95) || W === 1; W = Math.round(r.width); H = Math.round(r.height);
      gl.setPixelRatio(Math.min(devicePixelRatio, 1.75) * ratio); gl.setSize(W, H, false);
      cam.aspect = W / H; cam.updateProjectionMatrix(); el.classList.toggle('narrow', W / H < .95);
      proportions(); if (turned) live.cut = true;
    }
    new ResizeObserver(size).observe(el);
    new IntersectionObserver(l => { visible = l[l.length - 1].isIntersecting; }).observe(el);

    /* ---------- What the rest of the page can ask for ---------- */
    Object.assign(w, {
      mount(host) { host.prepend(el); size(); },
      view(name, cut) { if (mode === name) return; mode = name; focus = winner = -1; tense = false; if (cut) live.cut = true; size(); },
      drop(side, big, name) { if (queue.length < 400) queue.push([side, big, name]); },
      dance(side) { focus = side; if (side >= 0) winner = -1; },
      nervous(on) { tense = on; },
      enter() { winner = focus = -1; tense = false; queue.length = 0; w.lead = 0; for (const [i, e] of ends.entries()) { e.out = null; e.in = calm ? 1 : i ? -.28 : 0; e.rig.scale.setScalar(1); for (const b of tray[i]) if (loose.length < 215) loose.push({ x: e.arm + b.x, y: e.y + b.y, z: .15 + b.z, vx: rand(-2, 2), vy: rand(2, 6), vz: rand(2, 6), r: b.r, c: b.c, life: rand(.8, 1.6) }); tray[i].length = 0; } },
      /* side is the winner. Resolves when the piston connects. */
      knockout(side) { while (queue.length) spawn(...queue.shift()); focus = -1; tense = false; const g = pistons[1 - side]; if (calm) { ends[1 - side].out = { t: 3, gone: true, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1 }; tray[1 - side].length = 0; return Promise.resolve(); } g.t = 0; setTimeout(() => { if (g.t >= 0 || ends[1 - side].out) { winner = side; burst(ends[side].arm, 8, 0, 70, 3, .4); fountain(ends[side].arm - 2.6, .1, 1.6, 90, 9); fountain(ends[side].arm + 2.6, .1, 1.6, 90, 9); } }, 1500); return new Promise(r => setTimeout(r, 170)); },
      party(n) { rockets = calm ? 0 : n; jets = calm ? 0 : 7; nextJet = 0; if (!calm) { burst(-4, 7, 1, 140, 6); burst(4, 7, 1, 140, 6); } },
      time(x, now) { hour = clamp(x); if (now || calm) { hourNow = hour; light(); } },
      place(name) { if (!PLACES[name] || name === place) return; place = name; dressPlace(); },
      wide(i, on) { (i === 2 ? champ : screens[i]).classList.toggle('wide', !!on); if (i === 2) cupWide = !!on; else ends[i].wide = !!on; proportions(); },
      /* list: one entry per seat, { key, src, out }, or null for an empty seat */
      wheel(list) {
        const old = new Map(seats.filter(s => s.el).map(s => [s.key, s]));
        seats = list.slice(0, SEATS).map(it => {
          if (!it) return { el: null, m: m4(), age: 9 };
          let s = old.get(it.key); if (s) old.delete(it.key); else { s = { key: it.key, m: m4(), age: 0, el: h('div.seat', {}, root.UI.img(it.src)) }; s.el.firstChild.loading = 'eager'; planes.prepend(s.el); }
          s.out = it.out; return s;
        });
        for (const s of old.values()) s.el.remove();
        seatSize = clamp(2 * Math.PI * RING.r / Math.max(8, seats.length) * .76, .4, 1.4);
      },
      advance(secs) { for (let t = 0; t < secs; t += 1 / 60) step(1 / 60); draw(); },
    });
    w.place('stage'); w.wheel(Array(16).fill(null)); proportions();
    requestAnimationFrame(tick);
    return w;
  }
  let one = null;
  /* There is one fairground per page, and it moves to wherever it is needed. */
  root.World = { get: () => one || (one = build()), calm, PLACES: Object.fromEntries(Object.entries(PLACES).map(([k, p]) => [k, p.name])) };
})(window);
