/* Draws the fight: owns the camera, the picture quality, and turns what happens in the sim into something you can see. */
import * as T from '../vendor/three.min.js';
import { World } from './world.js';
import { Fx } from './fx.js';
import { makeMonster } from './monsters.js';
import { Puppet } from './anim.js';
import { SEAT_COLORS, C } from './config.js';
import { HALF } from './city.js';

const V = new T.Vector3(), W = new T.Vector3(), R = Math.random, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* From best to simplest. A slow computer steps down until it runs smoothly. */
const QUALITY = [{ px: 1.75, msaa: 4, shadow: 2048, bloom: 1 }, { px: 1.25, msaa: 4, shadow: 2048, bloom: 1 }, { px: 1, msaa: 2, shadow: 1024, bloom: 1 }, { px: 0.8, msaa: 0, shadow: 1024, bloom: 1 }, { px: 0.65, msaa: 0, shadow: 512, bloom: 0 }, { px: 0.5, msaa: 0, shadow: 0, bloom: 0 }];

const GRADE = { uniforms: { tDiffuse: { value: null }, hurt: { value: 0 }, flash: { value: 0 }, tint: { value: new T.Color('#fff') }, split: { value: 0 }, bars: { value: 0 } },
  vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float hurt, flash, split, bars; uniform vec3 tint; varying vec2 u; void main() { vec2 d = u - .5; vec3 c; if (split > .001) { vec2 o = d * split * .012; c = vec3(texture2D(tDiffuse, u - o).r, texture2D(tDiffuse, u).g, texture2D(tDiffuse, u + o).b); } else c = texture2D(tDiffuse, u).rgb;
    c = mix(c, c * c * (3. - 2. * c), .18); float v = dot(d, d); c *= 1. - v * .75; c += tint * flash; c = mix(c, vec3(.8, .03, .02), hurt * v * 1.3); c *= step(bars, u.y) * step(u.y, 1. - bars); gl_FragColor = vec4(c, 1.); }` };

export class View {
  constructor(canvas) {
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 0.95; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(36, 1.7, 1, 1400); this.cam.position.set(0, 40, 80);
    this.world = new World(this.scene, r); this.fx = new Fx(this.scene); this.list = [null, null]; this.moods = [null, null];
    this.auras = [0, 1].map(() => { const l = new T.PointLight('#fff', 0, 34, 1.7); this.scene.add(l); return l; });
    this.discs = SEAT_COLORS.map((c) => { const m = new T.Mesh(new T.RingGeometry(3.1, 3.5, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(1.7), transparent: true, opacity: 0.85, depthWrite: false, fog: false })); m.renderOrder = 10; this.scene.add(m); return m; });
    this.shake = 0; this.kickX = 0; this.look = new T.Vector3(0, 3, 0); this.dist = 80; this.pan = null; this.t = 0; this.hurt = 0; this.flash = 0; this.split = 0; this.calm = false; this.held = [null, null]; this.steps = []; this.onFoot = null; this.bars = 0;
    this.level = 1; this.slowFor = 0; this.fastFor = 0; this.frames = [];
    this.build(); addEventListener('resize', () => this.size());
  }
  build() {
    const q = QUALITY[this.level], r = this.r; this.composer?.dispose(); this.bloom?.dispose();
    r.shadowMap.enabled = q.shadow > 0; const sun = this.world.sun; sun.castShadow = q.shadow > 0; if (q.shadow && sun.shadow.mapSize.x !== q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    const target = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: q.msaa }); this.composer = new T.EffectComposer(r, target); this.composer.addPass(new T.RenderPass(this.scene, this.cam));
    if (q.bloom) { this.bloom = new T.UnrealBloomPass(new T.Vector2(256, 256), 0.3, 0.5, 1.0); this.composer.addPass(this.bloom); } else this.bloom = null;
    this.composer.addPass(new T.OutputPass()); this.grade = new T.ShaderPass(GRADE); this.composer.addPass(this.grade); this.size();
  }
  size() { const q = QUALITY[this.level], w = innerWidth, h = innerHeight, cap = Math.min(1, Math.sqrt(3.2e6 / (w * h * q.px * q.px))); const px = Math.min(q.px, (devicePixelRatio || 1) * (q.px > 1 ? 1 : q.px)) * cap; this.r.setPixelRatio(px); this.r.setSize(w, h, false); this.composer.setPixelRatio(px); this.composer.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  /* Steps the picture quality down when frames come slowly, and up again when there is room. */
  watch(ms) {
    if (this.fixed || document.hidden || ms > 400) return; this.avg = (this.avg || 16) * 0.96 + ms * 0.04; this.since = (this.since || 0) + ms; if (this.since < 2500) return;
    if (this.avg > 23 && this.level < QUALITY.length - 1) { this.level++; this.since = 0; this.avg = 16; this.wentDown = this.level; this.build(); }
    else if (this.avg < 12 && this.level > 0 && this.level - 1 !== (this.wentDown ?? -9) - 1 && this.since > 8000) { this.level--; this.since = 0; this.build(); }
  }

  setMonster(i, kind) {
    const old = this.list[i]; if (old?.kind === kind) return; if (old) { this.scene.remove(old.m.mesh, old.ghost); old.m.mesh.material.dispose(); old.m.mesh.skeleton.dispose(); }
    const m = makeMonster(kind), pup = new Puppet(m); m.mesh.renderOrder = 2; m.u.uRim.value.set(SEAT_COLORS[i]);
    // When a building hides you, a see-through shape in your colour shows where you are.
    const ghost = new T.SkinnedMesh(m.mesh.geometry, new T.MeshBasicMaterial({ color: new T.Color(SEAT_COLORS[i]).multiplyScalar(0.2), depthFunc: T.GreaterDepth, depthWrite: false, blending: T.AdditiveBlending, fog: false })); ghost.bind(m.mesh.skeleton, m.mesh.bindMatrix); ghost.renderOrder = 1; ghost.frustumCulled = false; ghost.matrixAutoUpdate = false;
    pup.onStep = (p, side) => this.foot(p, side); this.scene.add(m.mesh, ghost); this.list[i] = { kind, m, pup, ghost, glow: 0.4, flash: 0 };
  }
  foot(p, side) {
    const x = p.x + Math.cos(p.face) * side * 1.6, z = p.z - Math.sin(p.face) * side * 1.6; this.fx.dustPuff(x, 0.2, z, 3, 1.5, 4, 0.9); this.world.kick(x, z, 2.9, 7); this.bump(0.1, x, z); this.onFoot?.(p.i, x);
  }
  bump(n) { this.shake = Math.min(this.calm ? 0.35 : 1.7, this.shake + n * (this.calm ? 0.3 : 1)); }
  newRound(fight, look) { this.world.load(fight.city); this.world.look(look); this.fx.clear(); const d = this.world.fog.color; this.fx.setDust([d.r * 0.55 + 0.26, d.g * 0.55 + 0.24, d.b * 0.5 + 0.22]); fight.p.forEach((p, i) => { this.setMonster(i, p.kind); this.dropHeld(i); this.list[i].pup.face = null; }); this.danger = 0; this.pan = null; }
  dropHeld(i) { const h = this.held[i]; if (h) { this.scene.remove(h); this.held[i] = null; } }

  /* ---------- reactions ---------- */
  react(e, f) {
    const fx = this.fx, w = this.world, p = e.i == null ? null : f.p[e.i], d = p?.def, quiet = this.calm ? 0.35 : 1;
    switch (e.type) {
      case 'break': {
        const n = e.hit.length + e.fell.length; w.shatter(e, this.level > 3 ? 0.5 : 1); const m = Math.min(n, 9); for (let i = 0; i < m; i++) { const c = i < e.hit.length ? e.hit[Math.floor(R() * e.hit.length)] : e.fell[Math.floor(R() * e.fell.length)] || e.hit[0]; fx.dustPuff(c.x, c.y, c.z, 2, 2.6, 5); }
        if (R() < 0.5) fx.sparks(e.x, e.y + 1, e.z, 5, '#ffb45a', 14, 0.14); if (e.fell.length > 5) { const c = e.fell[0]; fx.dustPuff(c.b.x, 1, c.b.z, 12, 5, 13); this.bump(0.35); } this.bump(Math.min(0.3, n * 0.012)); if (e.force > 0.9) w.kick(e.x, e.z, 6, 9 * e.force); break;
      }
      case 'hurt': {
        const o = this.list[e.i]; o.flash = e.how === 'beam' ? 0.4 : 1; const c = e.by == null ? '#ffb43a' : f.p[e.by].def.color, x = e.x - Math.sin(e.a) * 1.6, z = e.z - Math.cos(e.a) * 1.6;
        if (e.how === 'beam') { fx.sparks(x, e.y, z, 5, c, 20, 0.22, e.a); fx.fire(e.x, e.y - 1, e.z, 2, 2, 6); this.bump(0.06); break; }
        fx.impact(x, e.y + 0.5, z + 1.5, e.big ? 7.5 : 4.6, c, this.cam); fx.sparks(x, e.y, z, e.big ? 34 : 16, c, e.big ? 40 : 26, 0.24, e.a); fx.light(x, e.y + 2, z + 3, c, e.big ? 1100 : 520, 0.2); this.bump(e.big ? 0.75 : 0.34); this.split = Math.max(this.split, (e.big ? 0.8 : 0.35) * quiet); if (e.big) fx.ring(e.x, e.z, 9, '#ffffff', 0.35, e.y); break;
      }
      case 'strike': if (e.step === 2) { fx.dustPuff(e.x, 0.3, e.z, 9, 2.6, 13); fx.ring(e.x, e.z, 7.5, d.color, 0.32); w.scar(e.x, e.z, 3.2, 7); w.kick(e.x, e.z, 7.5, 13); this.bump(0.45); } break;
      case 'dash': fx.dustPuff(e.x, 0.3, e.z, 8, 2.2, 9); fx.ring(e.x, e.z, 4.5, d.color, 0.25); break;
      case 'rip': fx.dustPuff(e.x, 0.5, e.z, 9, 2.4, 8); if (e.what === 'road') { w.scar(e.x, e.z, 3, 6); for (let i = 0; i < 9; i++) w.crumb(e.x, 1, e.z, (R() - 0.5) * 14, 8 + R() * 10, (R() - 0.5) * 14, 0.5 + R() * 0.7, '#4a4a54'); } this.bump(0.3); break;
      case 'caught': fx.ring(e.x, e.z, 5, d.color, 0.3, 4); this.bump(0.2); break;
      case 'return': fx.impact(e.x, e.y, e.z, 9, '#ffffff', this.cam); fx.sparks(e.x, e.y, e.z, 34, d.color, 42, 0.26, e.a); this.bump(0.6); break;
      case 'burst': if (e.sea) { fx.water(e.x, e.z, 40, 7); break; } fx.dustPuff(e.x, e.y, e.z, 18, 3.4, 15); fx.sparks(e.x, e.y, e.z, 14, '#ffd9a0', 24, 0.2); for (let i = 0; i < 22; i++) w.crumb(e.x, e.y + R() * 2, e.z, Math.sin(e.a) * 12 + (R() - 0.5) * 26, R() * 20, Math.cos(e.a) * 12 + (R() - 0.5) * 26, 0.6 + R() * 1.1); w.kick(e.x, e.z, 8, 14); this.bump(0.55); break;
      case 'land': fx.dustPuff(e.x, 0.3, e.z, 14, 3, 14); fx.ring(e.x, e.z, 8, '#d8c8b8', 0.35); w.scar(e.x, e.z, 3.6, 8); w.kick(e.x, e.z, 8, 11); this.bump(0.5); break;
      case 'slam': fx.impact(e.x, e.y, e.z + 2, 5, '#fff2d0', this.cam); this.bump(0.3); break;
      case 'sea': fx.water(e.x, e.z, 70, 11); this.bump(0.6); break;
      case 'surface': fx.water(e.x, e.z, 46, 9); break;
      case 'boom': w.putTank(e.n, false); fx.explode(e.x, 1.5, e.z, 9); fx.explode(e.x + 1, 4, e.z, 5); w.scar(e.x, e.z, 8.5, 12); w.kick(e.x, e.z, 17, 24); this.flash = 0.12 * quiet; this.bump(1.1); this.split = quiet; break;
      case 'meteor': fx.explode(e.x, 0.5, e.z, 6.5, '#ff7a2a'); w.scar(e.x, e.z, 6, 11); w.kick(e.x, e.z, 11, 18); this.bump(0.65); break;
      case 'splashdown': fx.water(e.x, e.z, 46, 7.5); fx.ring(e.x, e.z, e.r * 1.25, '#1fe6d2', 0.4); fx.light(e.x, 4, e.z, '#1fe6d2', 2400, 0.3); w.kick(e.x, e.z, 9, 14); w.scar(e.x, e.z, 3, 0); this.bump(0.45); break;
      case 'special': fx.ring(e.x, e.z, 13, d.color, 0.5); fx.ring(e.x, e.z, 8, d.hot, 0.35, 5); fx.light(e.x, 8, e.z, d.color, 5200, 0.6); fx.sparks(e.x, 5, e.z, 34, d.color, 30, 0.26); w.kick(e.x, e.z, 9, 10); this.bump(0.5); break;
      case 'leap': fx.dustPuff(e.x, 0.3, e.z, 20, 3.6, 18); w.scar(e.x, e.z, 5, 9); for (let i = 0; i < 4; i++) fx.bolt([e.x + (R() - 0.5) * 8, 0, e.z + (R() - 0.5) * 8], [e.x, 26, e.z], d.color, 0.25, 0.3); this.bump(0.5); break;
      case 'thunder': for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; fx.bolt([e.x, 2, e.z], [e.x + Math.cos(a) * 17, 0.6, e.z + Math.sin(a) * 17], i % 2 ? d.color : d.hot, 0.3 + R() * 0.2, 0.4, 5); } fx.bolt([e.x + 6, 80, e.z - 10], [e.x, 0, e.z], d.color, 0.4, 0.5, 9); fx.glow(e.x, 3, e.z, 15, d.color, 0.25, 0.35); fx.light(e.x, 9, e.z, d.color, 4200, 0.5); fx.dustPuff(e.x, 0.4, e.z, 18, 4, 26); fx.ring(e.x, e.z, 26, d.color, 0.55); w.scar(e.x, e.z, 10, 16); w.kick(e.x, e.z, 20, 24); this.flash = 0.07 * quiet; this.bump(1.5); this.split = quiet; break;
      case 'bonk': fx.impact(e.x, 4, e.z, 7, d.color, this.cam); fx.water(e.x, e.z, 16, 5); this.bump(0.5); break;
      case 'spit': this.bone(e.i, 'jaw', 2.6); fx.water(V.x, V.z, 3, 3); for (let i = 0; i < 9; i++) fx.p.add({ x: V.x, y: V.y + 1, z: V.z, vx: (R() - 0.5) * 6, vy: 42 + R() * 14, vz: (R() - 0.5) * 6, size: 0.9, life: 0.5, color: [0.2, 2.2, 2], glow: 1, spot: 1, streak: 0.06 }); fx.light(V.x, V.y + 2, V.z, d.color, 1300, 0.15); break;
      case 'clash': fx.impact(e.x, 6, e.z + 2, 11, '#ffffff', this.cam); fx.ring(e.x, e.z, 15, '#ffffff', 0.5, 5); fx.light(e.x, 8, e.z, '#ffffff', 5000, 0.4); w.kick(e.x, e.z, 14, 15); this.bump(1); this.flash = 0.1 * quiet; break;
      case 'clashwon': fx.explode(e.x, 3, e.z, 7, d.color); this.bump(1); break;
      case 'core': fx.ring(e.x, e.z, 14, '#59c8ff', 0.7); break;
      case 'gotcore': fx.ring(e.x, e.z, 16, '#59c8ff', 0.6); fx.ring(e.x, e.z, 9, '#ffffff', 0.4, 5); fx.sparks(e.x, 5, e.z, 50, '#59c8ff', 34, 0.3); fx.light(e.x, 6, e.z, '#59c8ff', 5000, 0.5); this.bump(0.3); break;
      case 'ko': fx.impact(e.x, 6, e.z + 2, 15, '#ffffff', this.cam); fx.explode(e.x, 3, e.z, 8, e.by == null ? '#ffb43a' : f.p[e.by].def.color); this.bump(1.7); this.flash = 0.22 * quiet; this.split = 1.6 * quiet; break;
      case 'regrow': w.regrow(e.list); break;
      case 'tankback': w.putTank(e.n, true); break;
      case 'swap': this.setMonster(e.i, p.kind); fx.ring(p.x, p.z, 9, d.color, 0.4); fx.glow(p.x, 5, p.z, 9, d.color, 0.3, 1.6); fx.dustPuff(p.x, 0.3, p.z, 12, 3, 10); fx.light(p.x, 6, p.z, d.color, 3000, 0.4); break;
    }
  }
  bone(i, name, ahead = 0) { const o = this.list[i], b = o.m.bones[name]; b.getWorldPosition(V); if (ahead) { const p = o.last; V.x += Math.sin(p.face) * ahead; V.z += Math.cos(p.face) * ahead; } return V; }

  /* ---------- every frame ---------- */
  update(f, dt, real) {
    this.t += real; const fx = this.fx, w = this.world;
    f.p.forEach((p, i) => {
      const o = this.list[i], d = p.def; o.last = p; o.pup.update(p, f, dt, this.moods[i]);
      const full = p.meter >= 100, busy = p.state === 'special', want = p.state === 'ko' ? 0.02 : busy ? 1.5 : full ? 0.95 + Math.sin(this.t * 7) * 0.25 : 0.22 + p.meter * 0.0045; o.glow += (want - o.glow) * Math.min(1, dt * 8); o.flash = Math.max(0, o.flash - real * 7.5);
      o.m.u.uGlow.value = o.glow; o.m.u.uFlash.value = o.flash > 0.5 ? 0.5 : o.flash * 0.35; o.m.u.uTime.value = this.t;
      if (p.safe > 0.05 && ['up', 'free'].includes(p.state) && this.t % 0.12 < 0.05) o.m.u.uFlash.value = 0.25;
      o.m.mesh.updateMatrixWorld(true); o.ghost.matrix.copy(o.m.mesh.matrixWorld); o.ghost.matrixWorld.copy(o.m.mesh.matrixWorld); o.ghost.visible = p.state !== 'ko';
      const a = this.auras[i]; a.color.set(d.color); a.position.set(p.x + Math.sin(p.face) * 3, p.y + 3.2, p.z + Math.cos(p.face) * 3 + 3); a.intensity = o.glow * (busy ? 90 : 30);
      this.discs[i].position.set(p.x, 0.25, p.z); this.discs[i].visible = p.state !== 'ko' && p.state !== 'sea'; this.discs[i].material.opacity = p.y > 1 ? 0.35 : 0.8;
      if ((full || busy) && R() < dt * 34) { const n = ['chest', 'spine', 'head', 'handL', 'handR'][Math.floor(R() * 5)]; this.bone(i, n); fx.p.add({ x: V.x + (R() - 0.5) * 4, y: V.y + R(), z: V.z + (R() - 0.5) * 4, vy: 4 + R() * 6, size: 0.18 + R() * 0.2, life: 0.7, color: [...new T.Color(d.color).multiplyScalar(3)], glow: 1, spot: 1 }); if (p.kind === 'voltusk' && R() < 0.4) { this.bone(i, 'chest'); fx.bolt([V.x, V.y + 2, V.z], [V.x + (R() - 0.5) * 9, V.y - 3 + R() * 6, V.z + (R() - 0.5) * 9], d.hot, 0.12, 0.13, 2); } }

      // fists leave a streak while swinging
      const swing = p.state === 'attack' && p.st > C.COMBO[p.step].hit * 0.45 && p.st < C.COMBO[p.step].hit + 0.1, hand = p.step === 1 ? 'handL' : 'handR'; o.m.bones[hand].getWorldPosition(V); o.m.bones[hand.replace('hand', 'fore')].getWorldPosition(W); fx.trails[i].update(swing, V.addScaledVector(W.clone().sub(V), -0.45), W, d.color, dt);

      // what it is holding
      if (p.hold?.rock && !this.held[i]) { const g = new T.Group(); fx.fillRock(g, p.hold.rock); this.scene.add(g); this.held[i] = g; } if (!p.hold?.rock) this.dropHeld(i);
      if (this.held[i]) { this.bone(i, 'handL'); W.copy(V); this.bone(i, 'handR'); W.add(V).multiplyScalar(0.5); this.held[i].position.set(W.x, W.y + 1.4, W.z); this.held[i].rotation.y = p.face; if (R() < dt * 14) fx.dustPuff(W.x, W.y, W.z, 1, 1.2, 2); }

      // specials
      const beam = busy && p.kind === 'magmaw' && p.st > 0.55; o.m.bones.jaw.getWorldPosition(V); V.x += Math.sin(p.face) * 2.6; V.z += Math.cos(p.face) * 2.6; V.y -= 0.4; fx.beam(i, beam, V, p.face, p.beam || 1, d, dt);
      if (beam) { this.bump(dt * 2.2); const L = p.beam || 1; for (let k = 0; k < 3; k++) { const q = R() * L; fx.fire(p.x + Math.sin(p.face) * (q + 4), V.y - 0.1 * q + (R() - 0.5) * 2, p.z + Math.cos(p.face) * (q + 4), 1, 1.7, 5); } if (R() < dt * 26) { const q = 5 + R() * (L - 5); w.scar(p.x + Math.sin(p.face) * q, p.z + Math.cos(p.face) * q, 2.6); } const ex = p.x + Math.sin(p.face) * (L + 2), ez = p.z + Math.cos(p.face) * (L + 2); if (R() < dt * 30) { fx.sparks(ex, 2, ez, 7, d.hot, 26, 0.24); fx.light(p.x + Math.sin(p.face) * L * 0.5, 7, p.z + Math.cos(p.face) * L * 0.5, d.color, 1500, 0.16); } }
      else if (busy && p.kind === 'magmaw') { fx.light(V.x, V.y, V.z, d.color, 900 * p.st * 3, 0.1); for (let k = 0; k < 2; k++) { const a = R() * 6.28, s = 5; fx.p.add({ x: V.x + Math.cos(a) * s, y: V.y + (R() - 0.5) * s, z: V.z + Math.sin(a) * s, vx: -Math.cos(a) * 16, vz: -Math.sin(a) * 16, size: 0.3, life: 0.28, color: [2, 0.9, 0.2], glow: 1, spot: 1, streak: 0.06 }); } }
      if (busy && p.kind === 'thornback' && p.st > 0.4) { this.bump(dt * 2); if (R() < dt * 40) fx.dustPuff(p.x, 0.3, p.z, 2, 2.6, 6); if (R() < dt * 30) fx.sparks(p.x, 0.6, p.z, 4, d.color, 22, 0.2, p.face + Math.PI); if (R() < dt * 14) w.scar(p.x, p.z, 2.6); w.kick(p.x, p.z, 5.5, 14); }
      if (busy && p.kind === 'voltusk' && p.st > 0.3) { if (R() < dt * 30) fx.bolt([p.x, p.y + 5, p.z], [p.x + (R() - 0.5) * 12, p.y + R() * 12, p.z + (R() - 0.5) * 12], d.color, 0.14, 0.18, 3); fx.mark(`leap${i}`, p.to.x, p.to.z, 7.5, d.color, Math.min(1, (p.st - 0.3) / 0.85)); }
      if (p.state === 'dash' && R() < dt * 60) fx.dustPuff(p.x, 0.3, p.z, 1, 2, 3);
      if (p.state === 'clash' && i === 0 && f.clash) { const k = f.clash; fx.sparks(k.x, 6, k.z, 4, R() < 0.5 ? f.p[0].def.color : f.p[1].def.color, 26, 0.24); this.bump(dt * 3); if (R() < dt * 20) fx.light(k.x, 7, k.z + 2, R() < 0.5 ? f.p[0].def.color : f.p[1].def.color, 2600, 0.12); }
      if (p.hp < C.HP * 0.28 && p.state !== 'ko' && R() < dt * 7) { this.bone(i, 'chest'); fx.smoke(V.x, V.y, V.z, 1, 1.4, 5, 0.12); }
    });
    for (const r of f.rocks) { fx.rock(r); if (R() < dt * 50) fx.dustPuff(r.x, r.y, r.z, 1, 1.5, 1.5); if (r.back) fx.sparks(r.x, r.y, r.z, 2, f.p[r.by].def.color, 8, 0.3); }
    for (const d of f.drops) { const k = 1 - d.t / d.full, tide = d.kind === 'tide'; fx.mark(`d${d.id}`, d.x, d.z, d.r, tide ? '#1fe6d2' : '#ff4a1a', k); const h = d.t / d.full, y = tide ? h * 60 : h * 110, off = tide ? 0 : h * 55; for (let n = 0; n < 2; n++) fx.p.add({ x: d.x - off + (R() - 0.5), y: y + R() * 2, z: d.z - off * 0.5 + (R() - 0.5), vy: 5, size: tide ? 1.3 : 2.3, grow: tide ? -0.6 : 1, life: tide ? 0.22 : 0.5, color: tide ? [0.15, 1.2, 1.2] : [1.6, 0.7, 0.15], end: tide ? null : [0.5, 0.06, 0.01], glow: 0.6, spot: n }); }
    for (const r of f.rings) for (let k = 0; k < 9; k++) { const a = R() * 6.28; fx.p.add({ x: r.x + Math.cos(a) * r.r, y: 0.5 + R() * 2, z: r.z + Math.sin(a) * r.r, vy: 9 + R() * 8, size: 0.5 + R() * 0.7, life: 0.3, color: R() < 0.5 ? [0.9, 0.7, 2.2] : [1.4, 1.6, 2], glow: 1, spot: 1, streak: 0.09 }); }
    const c = fx.core; c.g.visible = !!f.core; if (f.core) { c.g.position.set(f.core.x, 0, f.core.z); const y = 4.5 + Math.sin(this.t * 2.4) * 0.6; c.ball.position.y = c.shell.position.y = y; c.shell.rotation.set(this.t, this.t * 1.4, 0); c.pillar.material.uniforms.uTime.value = this.t; if (R() < dt * 20) fx.sparks(f.core.x, y, f.core.z, 1, '#59c8ff', 9, 0.2); }
    if (f.storming) { this.danger = Math.min(1, (this.danger || 0) + real * 0.5); w.setDanger(this.danger); if (R() < dt * 26) fx.p.add({ x: (R() - 0.5) * 120, y: 26 + R() * 20, z: (R() - 0.5) * 110, vx: 6, vy: -7, vz: 3, size: 0.13 + R() * 0.14, life: 4, color: [4, 1.2, 0.2], glow: 1, spot: 1 }); }
    w.update(dt, this.cam.position, (q, sea, big) => { if (sea) fx.water(q.x, q.z, 5, 2.4); else if (big) { fx.dustPuff(q.x, 0.4, q.z, 3, 2.3, 6); for (let k = 0; k < 2; k++) w.crumb(q.x, 0.8, q.z, (R() - 0.5) * 11, 4 + R() * 7, (R() - 0.5) * 11, 0.5 + R() * 0.8); this.bump(0.03); } else if (R() < 0.4) fx.sparks(q.x, 0.4, q.z, 4, '#ffd28a', 10, 0.12); });
    fx.update(dt); this.camera(f, real); w.u.uEye.value.copy(this.cam.position); f.p.forEach((p, i) => w.u.uSee.value[i].set(p.x, p.y + 4.5, p.z));
  }

  camera(f, dt) {
    const [a, b] = f.p, cam = this.cam, wide = cam.aspect; let x, y, z, dist, high = 0.66, yaw = 0, rate = 4.2;
    if (this.pan) { ({ x, y, z, dist, high, yaw = 0, rate = 3 } = this.pan(this.t)); }
    else {
      const pts = [a, b]; if (f.core && f.core.t < 2.2) pts.push(f.core);
      const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), z0 = Math.min(...pts.map((p) => p.z)), z1 = Math.max(...pts.map((p) => p.z)); x = (x0 + x1) / 2; z = (z0 + z1) / 2 + 1; y = 3.2;
      const half = Math.tan(cam.fov * Math.PI / 360), free = this.side ? wide * (1 - this.side) : wide; dist = Math.max((x1 - x0 + 19) / (2 * half * free), ((z1 - z0) * 0.72 + 17) / (2 * half)) * 0.98; dist = clamp(dist, 36, 150); high = 0.47 + clamp((dist - 36) / 100, 0, 1) * 0.3;
      if (f.clash) { dist = 30; high = 0.34; yaw = Math.sin(this.t * 0.8) * 0.25; y = 5.5; rate = 7; }
      x = clamp(x, -46, 46);
    }
    const k = this.snap ? 1 : 1 - Math.exp(-rate * dt); this.snap = false; this.look.lerp(V.set(x, y, z), k); this.dist += (dist - this.dist) * k; this.high = (this.high ?? high) + (high - (this.high ?? high)) * k; this.yaw = (this.yaw || 0) + (yaw - (this.yaw || 0)) * k;
    this.shake = Math.max(0, this.shake - dt * (1.5 + this.shake * 3.2)); const s = this.shake * this.shake * 1.15 + this.shake * 0.22, t = this.t * 31, c = Math.cos(this.high) * this.dist;
    cam.position.set(this.look.x + Math.sin(this.yaw) * c, this.look.y + Math.sin(this.high) * this.dist, this.look.z + Math.cos(this.yaw) * c); cam.lookAt(this.look); if (this.side && !this.pan) cam.translateX(-Math.tan(cam.fov * Math.PI / 360) * wide * this.dist * this.side * 0.95);
    cam.position.x += Math.sin(t * 1.1) * s; cam.position.y += Math.sin(t * 1.37 + 2) * s * 0.8; cam.rotateZ(Math.sin(t * 0.9 + 1) * s * 0.012);
    this.hurt = Math.max(0, this.hurt - dt * 2); this.flash = Math.max(0, this.flash - dt * 2.4); this.split = Math.max(0, this.split - dt * 4); void HALF;
  }
  /* Where a monster's head is on the screen, 0..1. */
  spot(p, up = 12.5) { V.set(p.x, p.y + up, p.z).project(this.cam); return { x: V.x * 0.5 + 0.5, y: 0.5 - V.y * 0.5 }; }
  draw() { const u = this.grade.uniforms; u.hurt.value = this.hurt; u.flash.value = this.flash; u.split.value = this.split; this.bars += ((this.film ? 0.085 : 0) - this.bars) * 0.09; u.bars.value = this.bars < 0.002 ? 0 : this.bars; this.composer.render(); }
}
