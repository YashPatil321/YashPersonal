/* Smoke, fire, sparks, shockwaves, beams, lightning, flashes of light. All of it is drawn by the graphics card from a few pools. */
import * as T from '../vendor/three.min.js';

const R = Math.random, tmpC = new T.Color();
export const rgb = (c, k = 1) => { tmpC.set(c); return [tmpC.r * k, tmpC.g * k, tmpC.b * k]; };
const NOISE = `float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`;

function puffTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  // left half: a lumpy cloud. right half: a clean glow.
  for (let i = 0; i < 70; i++) { const a = R() * 6.28, d = Math.sqrt(R()) * 34, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 10 + R() * 17, k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, 'rgba(255,255,255,.2)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2); }
  const k = g.createRadialGradient(192, 64, 0, 192, 64, 62); k.addColorStop(0, '#fff'); k.addColorStop(0.25, 'rgba(255,255,255,.65)'); k.addColorStop(0.6, 'rgba(255,255,255,.16)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(128, 0, 128, 128);
  return new T.CanvasTexture(c);
}

class Particles {
  constructor(scene, max) {
    this.max = max; this.at = 0; this.p = Array.from({ length: max }, () => ({ on: false }));
    const g = this.g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = this.attr('pos', 4); this.b = this.attr('col', 4); this.c = this.attr('ext', 4); // pos.xyz size / colour, alpha / glow, cloud or spot, turn, stretch
    this.d = this.attr('vel', 3);
    this.mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, uniforms: { map: { value: puffTexture() }, fogc: { value: new T.Color() } },
      vertexShader: `attribute vec4 pos, col, ext; attribute vec3 vel; varying vec4 vCol; varying vec2 vUv, vExt; varying float vFar; void main() { vec4 v = viewMatrix * vec4(pos.xyz, 1.); vec2 q = position.xy;
        if (ext.w > 0.) { vec2 d = (viewMatrix * vec4(vel, 0.)).xy; float l = length(d); d = l > .01 ? d / l : vec2(0., 1.); q = vec2(-d.y, d.x) * q.x + d * q.y * (1. + ext.w * l); } else { float s = sin(ext.z), c = cos(ext.z); q = mat2(c, s, -s, c) * q; }
        v.xy += q * pos.w; vUv = position.xy * .5 + .5; vCol = col; vExt = ext.xy; vFar = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 fogc; varying vec4 vCol; varying vec2 vUv, vExt; varying float vFar; void main() { float a = texture2D(map, vec2((vUv.x + vExt.y) * .5, vUv.y)).a * vCol.a; vec3 c = vCol.rgb; if (vExt.x < .5) c *= .72 + .5 * vUv.y; gl_FragColor = vec4(c * a, a * (1. - vExt.x)); if (gl_FragColor.a + a < .004) discard; }` });
    const m = this.mesh = new T.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 20; scene.add(m);
  }
  attr(n, k) { const a = new T.InstancedBufferAttribute(new Float32Array(this.max * k), k); a.setUsage(T.DynamicDrawUsage); this.g.setAttribute(n, a); return a; }
  /* o: x y z, vx vy vz, size, grow, life, color [r,g,b], end (colour to fade to), alpha, glow 0..1, spot (clean glow), drag, fall, streak */
  add(o) { const p = this.p[this.at]; this.at = (this.at + 1) % this.max; Object.assign(p, { on: true, t: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 0, life: 1, alpha: 1, glow: 0, spot: 0, drag: 0, fall: 0, streak: 0, end: null, turn: R() * 6.28, spin: (R() - 0.5) * 1.4 }, o); }
  step(dt) {
    let n = 0; const A = this.a.array, B = this.b.array, C = this.c.array, D = this.d.array;
    for (const p of this.p) {
      if (!p.on) continue; p.t += dt; const k = p.t / p.life; if (k >= 1) { p.on = false; continue; }
      const d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.fall * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.fall > 0 && p.y < 0.1) { p.y = 0.1; p.vy *= -0.4; p.vx *= 0.7; p.vz *= 0.7; }
      const i4 = n * 4, s = p.size + p.grow * (1 - (1 - k) ** 2.4), e = p.end, m = Math.min(1, k * 1.6), fade = p.glow ? 1 - k * k : Math.min(1, k * 9) * (1 - k) ** 1.3;
      A[i4] = p.x; A[i4 + 1] = p.y; A[i4 + 2] = p.z; A[i4 + 3] = s; const c = p.color;
      B[i4] = e ? c[0] + (e[0] - c[0]) * m : c[0]; B[i4 + 1] = e ? c[1] + (e[1] - c[1]) * m : c[1]; B[i4 + 2] = e ? c[2] + (e[2] - c[2]) * m : c[2]; B[i4 + 3] = p.alpha * fade;
      C[i4] = p.glow; C[i4 + 1] = p.spot; C[i4 + 2] = p.turn + p.spin * p.t; C[i4 + 3] = p.streak; D[n * 3] = p.vx; D[n * 3 + 1] = p.vy; D[n * 3 + 2] = p.vz; n++;
    }
    this.g.instanceCount = n; for (const a of [this.a, this.b, this.c, this.d]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } this.count = n;
  }
}

const flat = (frag, uniforms, extra = {}) => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { uTime: { value: 0 }, k: { value: 0 }, color: { value: new T.Color() }, hot: { value: new T.Color('#fff') }, ...uniforms }, vertexShader: 'varying vec2 u; varying vec3 q; void main() { u = uv; q = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 u; varying vec3 q; uniform float uTime, k; uniform vec3 color, hot; ${NOISE}\nvoid main() { ${frag} }`, ...extra });

export class Fx {
  constructor(scene) {
    this.scene = scene; this.time = 0; this.p = new Particles(scene, 3200); this.temp = []; this.dust = [0.6, 0.5, 0.45];
    this.lights = Array.from({ length: 4 }, () => { const l = new T.PointLight('#fff', 0, 60, 1.6); l.position.y = -50; scene.add(l); return { l, t: 0, life: 1, power: 0 }; });
    this.quad = new T.PlaneGeometry(2, 2); this.quad.rotateX(-Math.PI / 2);
    this.marks = new Map(); this.beams = [this.makeBeam(), this.makeBeam()]; this.trails = [new Trail(scene), new Trail(scene)];
    this.rocks = new Map(); this.core = this.makeCore();
  }
  setDust(c) { this.dust = c; }

  /* ---------- recipes ---------- */
  dustPuff(x, y, z, n, size, speed = 6, tone = 1) { const d = this.dust; for (let i = 0; i < n; i++) { const a = R() * 6.28, s = speed * (0.4 + R()), t = tone * (0.75 + R() * 0.45); this.p.add({ x: x + Math.cos(a), y: y + R() * 0.8, z: z + Math.sin(a), vx: Math.cos(a) * s, vy: 0.8 + R() * 3, vz: Math.sin(a) * s, size: size * (0.5 + R() * 0.5), grow: size * (0.8 + R()), life: 0.8 + R() * 1.3, color: [d[0] * t, d[1] * t, d[2] * t], alpha: 0.3, drag: 2.6 }); } }
  sparks(x, y, z, n, color, speed = 24, size = 0.2, a = null) { const c = rgb(color, 2.2); for (let i = 0; i < n; i++) { const b = a == null ? R() * 6.28 : a + (R() - 0.5) * 1.9, s = speed * (0.3 + R()); this.p.add({ x, y, z, vx: Math.sin(b) * s, vy: (R() - 0.15) * speed * 0.8, vz: Math.cos(b) * s, size: size * (0.5 + R()), life: 0.3 + R() * 0.6, color: c, glow: 1, spot: 1, drag: 1.4, fall: 34, streak: 0.12 }); } }
  fire(x, y, z, n, size, speed = 10, hot = [1.15, 0.5, 0.1], cool = [0.5, 0.05, 0.01]) { for (let i = 0; i < n; i++) { const a = R() * 6.28, s = speed * (0.3 + R()); this.p.add({ x: x + Math.cos(a) * size * 0.3, y: y + R() * size * 0.5, z: z + Math.sin(a) * size * 0.3, vx: Math.cos(a) * s, vy: R() * speed * 0.9, vz: Math.sin(a) * s, size: size * (0.4 + R() * 0.5), grow: size * 0.7, life: 0.3 + R() * 0.45, color: hot, end: cool, glow: 0.55, alpha: 0.75, drag: 3.5 }); } }
  smoke(x, y, z, n, size, rise = 6, tone = 0.09) { for (let i = 0; i < n; i++) this.p.add({ x: x + (R() - 0.5) * size, y: y + R() * size, z: z + (R() - 0.5) * size, vx: (R() - 0.5) * 5, vy: rise * (0.5 + R()), vz: (R() - 0.5) * 5, size: size * (0.5 + R() * 0.4), grow: size * 1.3, life: 1.4 + R() * 1.6, color: [tone, tone * 0.9, tone * 0.95], alpha: 0.55, drag: 1.3 }); }
  glow(x, y, z, size, color, life = 0.2, k = 0.8) { this.p.add({ x, y, z, size, grow: size * 0.6, life, color: rgb(color, k), glow: 1, spot: 1 }); }
  water(x, z, n, size) { for (let i = 0; i < n; i++) { const a = R() * 6.28, s = R() * size * 1.6; this.p.add({ x: x + Math.cos(a) * size * 0.3, y: 0, z: z + Math.sin(a) * size * 0.3, vx: Math.cos(a) * s, vy: size * (1.5 + R() * 3.4), vz: Math.sin(a) * s, size: size * (0.1 + R() * 0.16), grow: size * 0.22, life: 0.6 + R() * 0.6, color: [0.75, 0.95, 1.1], alpha: 0.6, fall: 40, drag: 0.6 }); } }
  light(x, y, z, color, power, life = 0.3) { const o = this.lights.reduce((a, b) => (a.power * (1 - a.t / a.life) < b.power * (1 - b.t / b.life) ? a : b)); o.l.position.set(x, y, z); o.l.color.set(color); o.t = 0; o.life = life; o.power = power * 0.13; }
  explode(x, y, z, size, hot = '#ffb43a') { this.glow(x, y + 1, z, size * 2.3, hot, 0.26, 0.9); this.fire(x, y, z, 30, size * 0.62, size * 2.3); this.smoke(x, y + 1, z, 16, size * 0.55, 9); this.sparks(x, y + 2, z, 44, hot, size * 5, 0.3); this.light(x, y + 5, z, hot, 5200, 0.5); this.ring(x, z, size * 1.7, hot, 0.42); }

  /* Things that play once and vanish: draw(object, 0..1). */
  once(obj, life, draw) { this.scene.add(obj); this.temp.push({ obj, t: 0, life, draw }); draw(obj, 0); return obj; }
  ring(x, z, r, color, life = 0.5, y = 0.35) {
    const m = new T.Mesh(this.quad, flat(`float d = length(u - .5) * 2.; float w = mix(.32, .05, k); float a = smoothstep(1. - w * 2., 1. - w * .3, d) * smoothstep(1., 1. - w * .3, d) * (1. - k); gl_FragColor = vec4(mix(color, hot, a * .3) * a * 1.1, 1.);`)); m.material.uniforms.color.value.set(color); m.position.set(x, y, z); m.renderOrder = 12;
    this.once(m, life, (o, k) => { const s = r * (1 - (1 - k) ** 2.2) + 0.1; o.scale.set(s, 1, s); o.material.uniforms.k.value = k; });
  }
  /* A flash shaped like a claw swipe or a burst where a hit lands. */
  impact(x, y, z, size, color, cam) {
    const n = 9, cuts = Array.from({ length: n }, () => (0.45 + R() * 0.55).toFixed(2));
    const m = new T.Mesh(new T.PlaneGeometry(2, 2), flat(`vec2 p = (u - .5) * 2.; float a = atan(p.y, p.x) / 6.283 * ${n}. + .5, d = length(p); float i = mod(floor(a), ${n}.), f = abs(fract(a) - .5) * 2.; float len = i < 1. ? ${cuts[0]} : i < 2. ? ${cuts[1]} : i < 3. ? ${cuts[2]} : i < 4. ? ${cuts[3]} : i < 5. ? ${cuts[4]} : i < 6. ? ${cuts[5]} : i < 7. ? ${cuts[6]} : i < 8. ? ${cuts[7]} : ${cuts[8]};
      float ray = smoothstep(1., .2, f + d / len) * step(k * .9, d + .25); float core = smoothstep(.42, .0, d) * (1. - k); float s = ray * (1. - k) + core; gl_FragColor = vec4(mix(color, hot, s * s * .8) * s * 1.35, 1.);`, {}, { depthTest: false })); m.material.uniforms.color.value.set(color); m.position.set(x, y, z); m.quaternion.copy(cam.quaternion); m.rotateZ(R() * 6); m.renderOrder = 25;
    this.once(m, 0.2, (o, k) => { const s = size * (0.75 + k * 0.6); o.scale.set(s, s, 1); o.material.uniforms.k.value = k; });
  }
  bolt(a, b, color, life = 0.2, wide = 0.35, wild = 3) { // lightning between two points
    const n = 12, pts = []; for (let i = 0; i <= n; i++) { const t = i / n, w = Math.sin(t * Math.PI) * wild; pts.push([a[0] + (b[0] - a[0]) * t + (R() - 0.5) * w, a[1] + (b[1] - a[1]) * t + (R() - 0.5) * w, a[2] + (b[2] - a[2]) * t + (R() - 0.5) * w]); }
    const pos = [], idx = []; for (const s of [0, 1]) for (let i = 0; i <= n; i++) { const w = wide * (1 - i / n * 0.6), p = pts[i], o = pos.length / 3; if (s) pos.push(p[0], p[1] - w, p[2], p[0], p[1] + w, p[2]); else pos.push(p[0] - w, p[1], p[2], p[0] + w, p[1], p[2]); if (i < n) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: new T.Color(...rgb(color, 1.7)), side: T.DoubleSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); m.renderOrder = 22; m.userData.own = true;
    this.once(m, life, (o, k) => { o.material.opacity = (1 - k) * (R() < 0.8 ? 1 : 0.3); });
  }

  /* ---------- things that follow the fight ---------- */
  makeBeam() {
    const g = new T.CylinderGeometry(1, 1, 1, 20, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5);
    const mat = (w, s) => flat(`float a = u.x * 6.283, n = vn(vec2(a * ${s}., u.y * 14. - uTime * 26.)); float tip = smoothstep(0., .04, u.y); gl_FragColor = vec4(mix(color, hot, ${w}) * (${w} * 1.05 + n * .75 - .1) * tip * k, 1.);`);
    const core = new T.Mesh(g, mat('.7', 2)), out = new T.Mesh(g, mat('.25', 3)); core.renderOrder = 21; out.renderOrder = 22; const o = new T.Group(); o.add(out, core); o.visible = false; this.scene.add(o); return { o, core, out, k: 0 };
  }
  beam(i, on, from, face, len, d, dt) {
    const b = this.beams[i]; b.k += ((on ? 1 : 0) - b.k) * Math.min(1, dt * (on ? 18 : 12)); b.o.visible = b.k > 0.03; if (!b.o.visible) return;
    if (on) { b.o.position.copy(from); b.o.rotation.set(0.1, face, 0, 'YXZ'); b.len = len; }
    const j = 1 + Math.sin(this.time * 71) * 0.08, w = b.k * j; b.core.scale.set(0.75 * w, 0.75 * w, b.len || 1); b.out.scale.set(1.9 * w, 1.9 * w, b.len || 1);
    for (const m of [b.core, b.out]) { m.material.uniforms.uTime.value = this.time; m.material.uniforms.k.value = b.k; m.material.uniforms.color.value.set(d.color); m.material.uniforms.hot.value.set(d.hot); }
  }
  makeCore() {
    const g = new T.Group(), ball = new T.Mesh(new T.IcosahedronGeometry(1.5, 1), new T.MeshBasicMaterial({ color: new T.Color(2.2, 2.6, 3.4), fog: false })), shell = new T.Mesh(new T.IcosahedronGeometry(2.2, 0), new T.MeshBasicMaterial({ color: new T.Color(0.7, 2, 3.2), wireframe: true, fog: false }));
    const pillar = new T.Mesh(new T.CylinderGeometry(0.8, 0.8, 70, 18, 1, true).translate(0, 35, 0), flat('float a = pow(1. - u.y, 2.2) * (.55 + .45 * vn(vec2(u.x * 18., u.y * 9. - uTime * 2.2))); gl_FragColor = vec4(color * a * 1.5, 1.);')); pillar.material.uniforms.color.value.set('#59c8ff'); g.add(ball, shell, pillar); g.visible = false; this.scene.add(g); return { g, ball, shell, pillar };
  }
  mark(key, x, z, r, color, k) { // a warning circle on the ground that fills up
    let m = this.marks.get(key);
    if (!m) { m = new T.Mesh(this.quad, flat(`float d = length(u - .5) * 2.; float edge = smoothstep(.86, .93, d) * smoothstep(1., .95, d); float fill = step(d, k) * (.28 + .3 * d); float dash = step(.35, fract(atan(u.y - .5, u.x - .5) * 2.546 + uTime * 1.6)); gl_FragColor = vec4(color * (edge * (1.4 + dash * 1.4) + fill * step(d, .9)) * (1.1 + .3 * sin(uTime * 24.)), 1.);`)); m.material.uniforms.color.value.set(color); m.renderOrder = 11; this.scene.add(m); this.marks.set(key, m); }
    m.position.set(x, 0.4, z); m.scale.set(r, 1, r); m.material.uniforms.k.value = k; m.material.uniforms.uTime.value = this.time; m.userData.seen = this.time;
  }
  rock(r) {
    let m = this.rocks.get(r.id);
    if (!m) { m = new T.Group(); this.fillRock(m, r.what); this.scene.add(m); this.rocks.set(r.id, m); }
    m.position.set(r.x, r.y, r.z); m.rotation.set(r.life * 7, r.a, r.life * 3); m.userData.seen = this.time;
  }
  fillRock(g, what) { // a lump of building, or a slab of road
    const c = what === 'wall' ? '#8e8078' : '#4a4a54', mat = new T.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true });
    if (what === 'wall') { for (const [x, y, z, s] of [[0, 0, 0, 3.2], [1.6, 0.8, 0.4, 2.1], [-1.4, 0.6, -0.8, 2.2], [0.3, 1.7, -0.6, 1.9]]) { const m = new T.Mesh(new T.BoxGeometry(s, s, s), mat); m.position.set(x, y, z); m.rotation.set(x, y, z); m.castShadow = true; g.add(m); } const w = new T.Mesh(new T.BoxGeometry(3.3, 0.5, 3.3), new T.MeshBasicMaterial({ color: new T.Color(1.6, 0.95, 0.4) })); w.position.y = 0.5; g.add(w); }
    else { const m = new T.Mesh(new T.DodecahedronGeometry(2.5, 0), mat); m.scale.set(1.25, 0.6, 1.05); m.castShadow = true; g.add(m); const top = new T.Mesh(new T.BoxGeometry(0.3, 0.2, 3.4), new T.MeshStandardMaterial({ color: '#e8b52c' })); top.position.y = 1.35; g.add(top); }
  }

  update(dt) {
    this.time += dt; this.p.step(dt);
    for (const o of this.lights) { o.t += dt; const k = Math.min(1, o.t / o.life); o.l.intensity = o.power * (1 - k) ** 2; }
    this.temp = this.temp.filter((o) => { o.t += dt; if (o.t < o.life) { o.draw(o.obj, o.t / o.life); return true; } this.scene.remove(o.obj); o.obj.material.dispose(); if (o.obj.userData.own) o.obj.geometry.dispose(); return false; });
    for (const [k, m] of this.marks) if (m.userData.seen < this.time - dt * 1.5 - 0.001) { this.scene.remove(m); m.material.dispose(); this.marks.delete(k); }
    for (const [k, m] of this.rocks) if (m.userData.seen < this.time - dt * 1.5 - 0.001) { this.scene.remove(m); m.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.rocks.delete(k); }
  }
  clear() { for (const p of this.p.p) p.on = false; for (const o of this.temp) o.t = 1e9; for (const m of [...this.marks.values(), ...this.rocks.values()]) m.userData.seen = -9; for (const t of this.trails) t.clear(); }
}

/* A ribbon that follows a fist. */
class Trail {
  constructor(scene) {
    this.n = 16; this.pts = []; const g = this.g = new T.BufferGeometry(), idx = []; g.setAttribute('position', new T.BufferAttribute(new Float32Array(this.n * 6), 3)); g.setAttribute('fade', new T.BufferAttribute(new Float32Array(this.n * 2), 1)); for (let i = 0; i < this.n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx);
    this.m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { color: { value: new T.Color() } }, vertexShader: 'attribute float fade; varying float f; void main() { f = fade; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float f; uniform vec3 color; void main() { gl_FragColor = vec4(color * f * f * 2.2, 1.); }' })); this.m.frustumCulled = false; this.m.renderOrder = 19; scene.add(this.m);
  }
  clear() { this.pts.length = 0; this.m.visible = false; }
  update(on, tip, root, color, dt) {
    if (on) this.pts.unshift({ a: tip.clone(), b: root.clone(), t: 0 }); for (const p of this.pts) p.t += dt; this.pts = this.pts.filter((p) => p.t < 0.16).slice(0, this.n); this.m.visible = this.pts.length > 1; if (!this.m.visible) return;
    this.m.material.uniforms.color.value.set(color); const P = this.g.attributes.position, F = this.g.attributes.fade;
    for (let i = 0; i < this.n; i++) { const p = this.pts[Math.min(i, this.pts.length - 1)], f = i < this.pts.length ? 1 - p.t / 0.16 : 0; P.setXYZ(i * 2, p.a.x, p.a.y, p.a.z); P.setXYZ(i * 2 + 1, p.b.x, p.b.y, p.b.z); F.setX(i * 2, f); F.setX(i * 2 + 1, f * 0.1); } P.needsUpdate = F.needsUpdate = true;
  }
}
