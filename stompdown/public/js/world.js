/* The place the fight happens: sky, sea, island, streets, buildings, cars and trees. */
import * as T from '../vendor/three.min.js';
import { CELL, HALF, PITCH, BLOCKS, random } from './city.js';

/* Every round has its own time of day. lit = how many windows have their lights on. */
export const LOOKS = {
  dusk: { top: '#1d2358', mid: '#8a3f78', low: '#ff8d4f', sun: '#ffb27a', power: 2.5, dir: [-0.75, 0.62, 0.45], sky: '#7f92e8', earth: '#5a4038', fill: 0.85, fog: '#7d4a78', lit: 0.34, sea: '#2a2f66', stars: 0.35 },
  night: { top: '#050a22', mid: '#142a5e', low: '#2f63a8', sun: '#b4ccff', power: 1.9, dir: [0.55, 0.8, 0.35], sky: '#5f7fe0', earth: '#1c2440', fill: 1.25, fog: '#16305e', lit: 0.55, sea: '#0a1c42', stars: 1 },
  dawn: { top: '#2f6fae', mid: '#7fb4d8', low: '#ffd9a6', sun: '#fff0d2', power: 2.9, dir: [0.7, 0.75, 0.5], sky: '#b4d4ff', earth: '#6a5a4a', fill: 0.85, fog: '#a9c4d4', lit: 0.08, sea: '#1f6d88', stars: 0 },
};

const NOISE = `float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 17.; a *= .5; } return s; }`;
const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(), E = new T.Euler();
const canvas = (size) => { const c = document.createElement('canvas'); c.width = c.height = size; return [c, c.getContext('2d')]; };

/* Lots of loose things (rubble, cars, trees) drawn in one go. Each can lie still or fly around. */
export class Loose {
  constructor(geo, mat, max, extra) {
    this.mesh = new T.InstancedMesh(geo, mat, max); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.max = max; this.at = 0; this.list = Array.from({ length: max }, () => ({ on: false, moving: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, q: new T.Quaternion(), ax: new T.Vector3(), w: 0, s: 1, sx: 1, sy: 1, sz: 1, life: 0, low: 0.3, burst: false }));
    M.makeScale(0, 0, 0); for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, M); this.extra = extra; this.dirty = true;
  }
  add(o) { const i = this.at, p = this.list[i]; this.at = (this.at + 1) % this.max; Object.assign(p, { on: true, moving: true, vx: 0, vy: 0, vz: 0, w: 0, s: 1, sx: 1, sy: 1, sz: 1, life: 1e9, low: 0.3, burst: false }, o); if (!o.q) p.q.identity(); this.put(i); return i; }
  put(i) { const p = this.list[i], s = p.on ? p.s : 0; M.compose(V.set(p.x, p.y, p.z), p.q, S.set(p.sx * s, p.sy * s, p.sz * s)); this.mesh.setMatrixAt(i, M); this.dirty = true; }
  clear() { this.list.forEach((p, i) => { if (p.on) { p.on = false; this.put(i); } }); this.at = 0; }
  step(dt, onLand) {
    for (let i = 0; i < this.max; i++) {
      const p = this.list[i]; if (!p.on) continue;
      p.life -= dt; if (p.life < 0) { p.on = false; this.put(i); continue; }
      if (p.life < 1) { p.s = Math.max(0.01, p.life); if (!p.moving) this.put(i); }
      if (!p.moving) continue;
      p.vy -= 42 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.w) { Q.setFromAxisAngle(p.ax, p.w * dt); p.q.premultiply(Q); }
      const sea = Math.abs(p.x) > HALF || Math.abs(p.z) > HALF;
      if (sea && p.y < -3) { onLand?.(p, true); p.on = false; } else if (!sea && p.y < p.low) {
        const hard = -p.vy; p.y = p.low; if (hard > 7) onLand?.(p, false);
        if (p.burst) p.on = false; else if (hard < 4) { p.moving = false; p.w = 0; } else { p.vy = hard * 0.32; p.vx *= 0.55; p.vz *= 0.55; p.w *= 0.5; }
      }
      this.put(i);
    }
    if (this.dirty) { this.mesh.instanceMatrix.needsUpdate = true; this.dirty = false; }
  }
}

/* Cuts a dotted hole in whatever stands between the camera and a monster. */
const CUT = `uniform vec3 uEye, uSee[2]; void cutaway(vec3 at) { for (int i = 0; i < 2; i++) { vec3 d = uSee[i] - uEye, r = at - uEye; float t = dot(r, d) / dot(d, d), o = length(r - d * t) / (6.6 + 2.2 * (1. - t));
  if (t < .955 && at.y > .9) { float dots = fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(.0671, .00584)))); if (dots > smoothstep(.74, 1.12, o)) discard; } } }`;
function seeThrough(mat, uniforms) {
  mat.onBeforeCompile = (s) => { s.uniforms.uEye = uniforms.uEye; s.uniforms.uSee = uniforms.uSee; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (instanceMatrix * vec4(position, 1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt; ${CUT}`).replace('#include <map_fragment>', 'cutaway(vAt);\n#include <map_fragment>'); };
  return mat;
}

function facade(uniforms) {
  const mat = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 info; attribute vec2 open; flat varying vec4 vInfo; flat varying vec2 vFace; varying vec2 vUv2; varying vec3 vPlace;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vInfo = info; vUv2 = uv; float side = normal.x > .5 ? 0. : normal.x < -.5 ? 1. : normal.y > .5 ? 2. : normal.y < -.5 ? 3. : normal.z > .5 ? 4. : 5.;
        vFace = vec2(side, mod(floor(open.x / pow(2., side) + .001), 2.)); vPlace = (instanceMatrix * vec4(position, 1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      flat varying vec4 vInfo; flat varying vec2 vFace; varying vec2 vUv2; varying vec3 vPlace; ${CUT} uniform float uLit, uTime; uniform vec3 uSky; vec3 gGlow; float gGlass; ${NOISE}
      vec3 wall(float i) { return i < 1. ? vec3(.82, .74, .6) : i < 2. ? vec3(.62, .2, .12) : i < 3. ? vec3(.13, .25, .42) : i < 4. ? vec3(.84, .85, .86) : i < 5. ? vec3(.27, .3, .4) : i < 6. ? vec3(.8, .5, .17) : i < 7. ? vec3(.12, .44, .43) : vec3(.8, .43, .38); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        cutaway(vPlace);
        float style = floor(vInfo.x + .5), seed = vInfo.w; vec2 uv = vUv2; vec3 base = wall(style) * (.8 + vInfo.y * .4); gGlow = vec3(0.); gGlass = 0.;
        float grime = fbm(uv * 3. + seed * 40.);
        if (vFace.y < .5) { // a broken inside: bare floors and torn rooms
          float slab = step(.86, fract(uv.y * 3.)), room = h21(floor(uv * vec2(2., 3.)) + seed * 91.);
          base = mix(vec3(.17, .15, .15) * (.6 + room * .9), vec3(.55, .52, .5), slab) * (.6 + grime * .8);
          if (room > .86 && slab < .5) gGlow = vec3(1., .42, .12) * .9 * (.6 + .4 * sin(uTime * 9. + seed * 60.));
        } else if (vFace.x > 1.5 && vFace.x < 2.5) { // roof
          vec2 e = abs(uv - .5); base = mix(vec3(.3, .3, .33), base, .35) * (.75 + grime * .5); base *= 1. - .35 * step(.42, max(e.x, e.y)) * step(max(e.x, e.y), .455); base += .1 * step(.455, max(e.x, e.y));
        } else {
          bool glassy = style == 2. || style == 6.; vec2 n = glassy ? vec2(4., 3.) : style == 4. ? vec2(2., 3.) : vec2(3., 3.), g = uv * n, c = floor(g), f = fract(g);
          vec2 m = glassy ? vec2(.05, .07) : style == 4. ? vec2(.04, .22) : vec2(.2, .2);
          float win = step(m.x, f.x) * step(f.x, 1. - m.x) * step(m.y, f.y) * step(f.y, 1. - m.y * .8), h = h21(c + seed * 173. + vFace.x * 7.), h2 = h21(c + seed * 57. + vFace.x * 3. + 5.);
          base *= .72 + grime * .5; base *= 1. - .25 * step(.95, uv.y);
          vec3 lamp = h2 < .5 ? vec3(1., .62, .28) : h2 < .8 ? vec3(1., .82, .55) : vec3(.55, .8, 1.);
          float lit = step(1. - uLit * (glassy ? .75 : .85), h) * win;
          base = mix(base, vec3(.035, .05, .075) + uSky * .16, win); gGlass = win * (1. - lit); gGlow = lamp * lit * (.55 + h2 * .9) * (.7 + .3 * f.y) * (.25 + uLit);
          if (vInfo.z < .5 && uv.y < .3) { // shops on the ground floor
            float w = h21(vec2(seed * 31., vFace.x)), glass = step(.06, fract(uv.x * 2.)) * step(uv.y, .22); vec3 neon = .5 + .5 * cos(6.28 * (w + vec3(0., .33, .67)));
            base = mix(vec3(.12), neon * .35, step(.22, uv.y)); gGlow = mix(vec3(1., .75, .45) * glass * .75, neon * 1.7, step(.235, uv.y) * step(uv.y, .285)) * (.12 + uLit); gGlass = 0.;
          }
          float sign = h21(vec2(seed * 77., vFace.x + 3.)); // tall neon signs down some corners
          if (vInfo.z > .5 && sign > .93 && uv.x > .8 && uv.x < .95) { vec3 neon = .5 + .5 * cos(6.28 * (sign * 14. + vec3(0., .33, .67))); float bar = step(.12, fract(uv.y * 4.)); base = vec3(.04); gGlow = neon * bar * 2.2 * (.12 + uLit); }
        }
        base *= mix(.62, 1., smoothstep(0., 5., vPlace.y)); gGlow += vec3(1., .55, .25) * uLit * .16 * exp(-max(0., vPlace.y) * .55) * base * 6.;
        diffuseColor.rgb = base;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(.85, .12, gGlass);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = gGlass * .55;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += gGlow;');
  };
  return mat;
}
const chunkGeo = () => new T.BoxGeometry(CELL * 0.995, CELL * 0.995, CELL * 0.995);

export class World {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer; this.time = 0; this.u = { uLit: { value: 0.5 }, uTime: { value: 0 }, uSky: { value: new T.Color() }, uEye: { value: new T.Vector3() }, uSee: { value: [new T.Vector3(), new T.Vector3()] } };
    this.group = new T.Group(); scene.add(this.group);
    this.fog = scene.fog = new T.FogExp2('#7d4a78', 0.0042);
    this.sun = new T.DirectionalLight('#fff', 3); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.08;
    const c = this.sun.shadow.camera; c.left = c.bottom = -66; c.right = c.top = 66; c.near = 20; c.far = 240; scene.add(this.sun, this.sun.target);
    this.fill = new T.HemisphereLight('#fff', '#444', 1); scene.add(this.fill);
    this.makeSky(); this.makeSea(); this.makeSkyline();
    this.chunkMat = facade(this.u); this.danger = 0;
    this.makeGround();
    // Rubble: whole chunks tumbling, and small broken pieces.
    const info = new T.InstancedBufferAttribute(new Float32Array(260 * 4), 4), open = new T.InstancedBufferAttribute(new Float32Array(260 * 2), 2), g = chunkGeo(); g.setAttribute('info', info); g.setAttribute('open', open);
    this.big = new Loose(g, this.chunkMat, 260, { info, open }); scene.add(this.big.mesh);
    const bit = new T.BoxGeometry(1, 0.8, 0.9, 1, 1, 1); { const a = bit.attributes.position; for (let i = 0; i < a.count; i++) { const k = Math.sin(a.getX(i) * 12.9 + a.getY(i) * 78.2 + a.getZ(i) * 37.7) * 0.22; a.setXYZ(i, a.getX(i) * (1 + k), a.getY(i) * (1 - k), a.getZ(i) * (1 + k * 0.7)); } } this.bits = new Loose(bit, new T.MeshStandardMaterial({ color: '#8d8580', roughness: 0.95, flatShading: true }), 1500); scene.add(this.bits.mesh);
    for (let i = 0; i < 1500; i++) this.bits.mesh.setColorAt(i, new T.Color('#fff'));
    this.makeProps();
  }

  /* ---------- sky, sea, skyline ---------- */
  makeSky() {
    this.sky = new T.Mesh(new T.SphereGeometry(600, 32, 20), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new T.Color() }, mid: { value: new T.Color() }, low: { value: new T.Color() }, sun: { value: new T.Color() }, dir: { value: new T.Vector3() }, stars: { value: 0 }, uTime: this.u.uTime, danger: { value: 0 } },
      vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 top, mid, low, sun, dir; uniform float stars, uTime, danger; ${NOISE}
        void main() { vec3 n = normalize(d); float h = max(0., n.y); vec3 c = mix(low, mid, smoothstep(0., .22, h)); c = mix(c, top, smoothstep(.15, .6, h));
          float s = dot(n, normalize(dir * vec3(1., .42, -1.4))); c += sun * (smoothstep(.9975, .9985, s) * 2.5 + pow(max(0., s), 60.) * .45 + pow(max(0., s), 6.) * .18);
          vec2 p = n.xz / (n.y + .12); float cl = smoothstep(.48, .85, fbm(p * 1.1 + uTime * .012)); c = mix(c, mix(mid, sun, .45) * 1.05, cl * .62 * smoothstep(.01, .16, n.y));
          vec2 q = floor(n.xy * 260. + n.z * 91.); c += stars * step(.9975, h21(q)) * (1. - cl) * smoothstep(.05, .3, h) * (.5 + .5 * sin(uTime * 2. + q.x));
          c = mix(c, vec3(.42, .06, .02) * (1.2 - h) + cl * vec3(.5, .16, .03), danger * .75);
          gl_FragColor = vec4(c, 1.); }` }));
    this.sky.renderOrder = -10; this.scene.add(this.sky);
  }
  makeSea() {
    const m = new T.Mesh(new T.CircleGeometry(560, 48), new T.ShaderMaterial({
      uniforms: { uTime: this.u.uTime, deep: { value: new T.Color() }, low: { value: new T.Color() }, sun: { value: new T.Color() }, dir: { value: new T.Vector3() }, fogc: { value: new T.Color() }, eye: { value: new T.Vector3() }, danger: { value: 0 } },
      vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; uniform float uTime, danger; uniform vec3 deep, low, sun, dir, fogc, eye; ${NOISE}
        float wave(vec2 p) { return vn(p * .16 + uTime * .35) * .6 + vn(p * .4 - uTime * .5) * .28 + vn(p * 1.1 + uTime * .8) * .12; }
        void main() { vec2 p = w.xz; float e = .35, h = wave(p); vec3 n = normalize(vec3((h - wave(p + vec2(e, 0.))) * 1.5, 1., (h - wave(p + vec2(0., e))) * 1.5)), v = normalize(eye - w);
          float f = pow(1. - max(0., dot(n, v)), 3.); vec3 c = mix(deep * (.6 + h * .8), low * .85, .12 + f * .75); vec3 l = normalize(dir * vec3(1., .5, -1.2)); c += sun * pow(max(0., dot(n, normalize(v + l))), 160.) * 1.6;
          float edge = max(abs(p.x), abs(p.y)) - ${HALF.toFixed(1)}; float foam = smoothstep(4.2, 0., edge + sin(uTime * 1.3 + p.x * .3 + p.y * .4) * 1.1) * smoothstep(.35, .7, vn(p * .9 + uTime * .6)); c = mix(c, vec3(.85, .93, 1.) * (.35 + .5 * length(low)), foam * .7);
          c = mix(c, vec3(.35, .05, .01), danger * .35); float d = length(eye - w); c = mix(fogc, c, exp(-d * d * .0000085)); gl_FragColor = vec4(c, 1.); }` }));
    m.rotation.x = -Math.PI / 2; m.position.y = -3.4; this.seaMesh = m; this.scene.add(m);
  }
  makeSkyline() {
    const R = random(77), n = 210, mat = new T.ShaderMaterial({ uniforms: { uLit: this.u.uLit, body: { value: new T.Color() }, fogc: { value: new T.Color() } },
      vertexShader: 'varying vec3 p; varying vec2 u; varying float far; void main() { vec4 w = instanceMatrix * vec4(position, 1.); p = w.xyz; u = vec2(position.x + position.z, position.y) * vec2(length(instanceMatrix[0]), length(instanceMatrix[1])); far = float(gl_InstanceID); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 p; varying vec2 u; varying float far; uniform float uLit; uniform vec3 body, fogc; ${NOISE} void main() { vec2 g = u * vec2(.55, .5), f = fract(g); float w = step(.3, f.x) * step(.35, f.y) * step(1. - uLit * .5, h21(floor(g) + far * 3.7)); vec3 c = mix(body, fogc, .55 - clamp(p.y / 90., 0., .35)); gl_FragColor = vec4(c + w * vec3(1., .7, .4) * .55, 1.); }` });
    const m = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), mat, n + 9); m.frustumCulled = false;
    for (let i = 0; i < n; i++) { const a = -Math.PI * 0.5 + (R() - 0.5) * Math.PI * 1.35, r = 175 + R() * 110, near = Math.max(0, 1 - Math.abs(a + Math.PI / 2) * 1.1), h = 10 + R() * 26 + near * R() * 50, w = 9 + R() * 12; M.compose(V.set(Math.cos(a) * r, h / 2 - 3, Math.sin(a) * r), Q.identity(), S.set(w, h, w)); m.setMatrixAt(i, M); }
    for (let i = 0; i < 9; i++) { const a = -Math.PI * (0.02 + i * 0.12); M.compose(V.set(Math.cos(a) * 230, -2, Math.sin(a) * 230), Q.setFromAxisAngle(V.clone().set(0, 1, 0), -a), S.set(150, 5, 100)); V.set(Math.cos(a) * 230, -2.6, Math.sin(a) * 230); M.setPosition(V); m.setMatrixAt(n + i, M); }
    this.skyline = m; this.scene.add(m);
  }
  look(name) {
    const L = LOOKS[name], col = (c) => new T.Color(c), k = this.sky.material.uniforms, s = this.seaMesh.material.uniforms; this.lookName = name;
    k.top.value = col(L.top); k.mid.value = col(L.mid); k.low.value = col(L.low); k.sun.value = col(L.sun); k.dir.value.set(...L.dir); k.stars.value = L.stars;
    s.deep.value = col(L.sea); s.low.value = col(L.low).lerp(col(L.mid), 0.5); s.sun.value = col(L.sun); s.dir.value.set(...L.dir); s.fogc.value = this.fog.color = col(L.fog);
    this.sun.color = col(L.sun); this.sun.intensity = L.power; this.sun.position.set(...L.dir).normalize().multiplyScalar(130); this.fill.color = col(L.sky); this.fill.groundColor = col(L.earth); this.fill.intensity = L.fill;
    this.u.uLit.value = L.lit; this.u.uSky.value = col(L.mid); this.skyline.material.uniforms.body.value = col(L.top).lerp(col(L.fog), 0.4); this.skyline.material.uniforms.fogc.value = col(L.fog);
    this.base = { sun: this.sun.color.clone(), fog: this.fog.color.clone(), power: L.power };
    const old = this.scene.environment, pm = new T.PMREMGenerator(this.renderer), sc = new T.Scene(), copy = this.sky.clone(); k.danger.value = 0; sc.add(copy); this.scene.environment = pm.fromScene(sc, 0, 1, 1000).texture; this.scene.environmentIntensity = 0.45; pm.dispose(); old?.dispose();
    this.lamps.material.emissiveIntensity = 0.3 + L.lit * 5; this.groundMat.emissiveIntensity = L.lit * 1.15; this.setDanger(0);
  }
  /* The sky turns red when the meteors come. */
  setDanger(v) { this.danger = v; this.sky.material.uniforms.danger.value = this.seaMesh.material.uniforms.danger.value = v; this.sun.color.copy(this.base.sun).lerp(new T.Color('#ff5a2a'), v * 0.65); this.fog.color.copy(this.base.fog).lerp(new T.Color('#5a1a14'), v * 0.7); this.seaMesh.material.uniforms.fogc.value = this.fog.color; }

  /* ---------- ground ---------- */
  makeGround() {
    this.groundSize = 2048; [this.gc, this.g] = canvas(2048); [this.lc, this.l] = canvas(1024); [this.sc, this.s] = canvas(1024);
    const tex = (c, color) => { const t = new T.CanvasTexture(c); if (color) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
    this.gt = tex(this.gc, true); this.lt = tex(this.lc, true); this.st = tex(this.sc, false);
    this.groundMat = new T.MeshStandardMaterial({ map: this.gt, emissiveMap: this.lt, emissive: '#ffffff', roughness: 0.82 });
    this.groundMat.onBeforeCompile = (s) => { s.uniforms.scars = { value: this.st }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D scars; vec4 gScar;').replace('#include <map_fragment>', '#include <map_fragment>\n gScar = texture2D(scars, vMapUv); diffuseColor.rgb *= 1. - gScar.a * .9;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= 1. - gScar.a * .8;'); };
    const m = new T.Mesh(new T.PlaneGeometry(HALF * 2, HALF * 2), this.groundMat); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; this.group.add(m);
    // The island's edge: a stone wall down to the water, with rocks.
    const wall = new T.Mesh(new T.BoxGeometry(HALF * 2 + 0.02, 6, HALF * 2 + 0.02), new T.MeshStandardMaterial({ color: '#6b6470', roughness: 0.95 })); wall.position.y = -3.04; this.group.add(wall);
    const R = random(5), rocks = new T.InstancedMesh(new T.DodecahedronGeometry(1.5, 0), new T.MeshStandardMaterial({ color: '#5a5663', roughness: 1, flatShading: true }), 220); rocks.receiveShadow = true;
    for (let i = 0; i < 220; i++) { const side = i % 4, t = (R() * 2 - 1) * (HALF + 1), o = HALF + 0.3 + R() * 1.6, s = 0.6 + R() * 0.9; E.set(R() * 6, R() * 6, R() * 6); M.compose(V.set(side < 2 ? t : (side - 2.5) * 2 * o, -3.2 + R() * 0.8, side < 2 ? (side - 0.5) * 2 * o : t), Q.setFromEuler(E), S.set(s, s * 0.8, s)); rocks.setMatrixAt(i, M); }
    this.group.add(rocks);
  }
  px(v, size) { return (v + HALF) / (HALF * 2) * size; }
  paintGround(city) {
    const g = this.g, l = this.l, N = 2048, P = (v) => this.px(v, N), W = (v) => v / (HALF * 2) * N, R = random(city.seed + 9), rect = (c, x, z, w, d) => { g.fillStyle = c; g.fillRect(P(x - w / 2), P(z - d / 2), W(w), W(d)); };
    g.fillStyle = '#8b8378'; g.fillRect(0, 0, N, N); const road = BLOCKS * PITCH + 10.4; rect('#33343c', 0, 0, road * 2, road * 2);
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},${R() * 0.05})`; g.fillRect(R() * N, R() * N, 2 + R() * 26, 2 + R() * 8); }
    g.strokeStyle = '#d9b64a'; g.lineWidth = W(0.16); g.setLineDash([W(1.3), W(1.3)]);
    for (let i = -BLOCKS; i <= BLOCKS + 1; i++) { const p = P((i - 0.5) * PITCH); g.beginPath(); g.moveTo(p, P(-road)); g.lineTo(p, P(road)); g.moveTo(P(-road), p); g.lineTo(P(road), p); g.stroke(); }
    g.setLineDash([]);
    for (let i = -BLOCKS; i <= BLOCKS + 1; i++) for (let k = -BLOCKS; k <= BLOCKS + 1; k++) { const x = (i - 0.5) * PITCH, z = (k - 0.5) * PITCH; rect('#33343c', x, z, 4.4, 4.4); g.fillStyle = '#c9c9c9'; for (const s of [-1, 1]) for (let n = -2; n <= 2; n++) { g.fillRect(P(x + n * 0.8 - 0.2), P(z + s * 2.9 - 0.55), W(0.42), W(1.1)); g.fillRect(P(x + s * 2.9 - 0.55), P(z + n * 0.8 - 0.2), W(1.1), W(0.42)); } }
    for (const b of city.blocks) {
      const s = 10.7; g.fillStyle = '#85807c'; g.beginPath(); g.roundRect(P(b.x - s / 2), P(b.z - s / 2), W(s), W(s), W(0.8)); g.fill(); g.strokeStyle = '#a39d98'; g.lineWidth = W(0.14); g.stroke();
      if (b.kind === 'park') { g.fillStyle = '#4d7a3c'; g.beginPath(); g.roundRect(P(b.x - 4.7), P(b.z - 4.7), W(9.4), W(9.4), W(1)); g.fill(); for (let i = 0; i < 260; i++) { g.fillStyle = R() < 0.5 ? 'rgba(120,170,80,.25)' : 'rgba(30,60,20,.25)'; g.beginPath(); g.arc(P(b.x + (R() - 0.5) * 9), P(b.z + (R() - 0.5) * 9), W(0.1 + R() * 0.45), 0, 7); g.fill(); } g.strokeStyle = '#b9a98a'; g.lineWidth = W(0.8); g.beginPath(); g.arc(P(b.x), P(b.z), W(2.4), 0, 7); g.moveTo(P(b.x - 4.7), P(b.z)); g.lineTo(P(b.x + 4.7), P(b.z)); g.stroke(); }
      if (b.kind === 'plaza') { for (let r = 5; r > 0; r--) { g.fillStyle = r % 2 ? '#9a8f86' : '#6f6a72'; g.beginPath(); g.arc(P(b.x), P(b.z), W(r * 0.95), 0, 7); g.fill(); } g.fillStyle = b.x < 0 ? '#ff9a1f' : '#2fd4ff'; g.beginPath(); g.arc(P(b.x), P(b.z), W(0.95), 0, 7); g.fill(); }
      if (b.kind === 'fuel') { rect('#5a5b60', b.x, b.z + 1.2, 9.6, 6.4); g.fillStyle = '#e8b52c'; for (let i = 0; i < 10; i++) g.fillRect(P(b.x - 4.7 + i), P(b.z + 4.2), W(0.5), W(0.4)); }
      if (b.kind === 'block') { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(P(b.x - 4.9), P(b.z - 4.9), W(9.8), W(9.8)); }
    }
    l.fillStyle = '#000'; l.fillRect(0, 0, 1024, 1024); l.globalCompositeOperation = 'lighter';
    for (const o of this.lampSpots) { const x = this.px(o.x, 1024), y = this.px(o.z, 1024), r = 46, d = l.createRadialGradient(x, y, 0, x, y, r); d.addColorStop(0, 'rgba(255,170,90,.62)'); d.addColorStop(0.4, 'rgba(220,110,50,.22)'); d.addColorStop(1, 'rgba(0,0,0,0)'); l.fillStyle = d; l.fillRect(x - r, y - r, r * 2, r * 2); }
    l.globalCompositeOperation = 'source-over'; this.gt.needsUpdate = this.lt.needsUpdate = true; this.s.clearRect(0, 0, 1024, 1024); this.st.needsUpdate = true;
  }
  /* Burn marks and craters stay on the street for the rest of the round. */
  scar(x, z, r, cracks = 0) {
    const s = this.s, X = this.px(x, 1024), Y = this.px(z, 1024), k = 1024 / (HALF * 2), d = s.createRadialGradient(X, Y, 0, X, Y, r * k); d.addColorStop(0, 'rgba(0,0,0,.75)'); d.addColorStop(0.6, 'rgba(0,0,0,.4)'); d.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = d; s.beginPath(); s.arc(X, Y, r * k, 0, 7); s.fill();
    s.strokeStyle = 'rgba(0,0,0,.85)'; s.lineCap = 'round';
    for (let i = 0; i < cracks; i++) { let a = i / cracks * 6.28 + Math.random() * 0.6, px = X, py = Y; s.lineWidth = 2.6; s.beginPath(); s.moveTo(px, py); for (let n = 0; n < 5; n++) { a += (Math.random() - 0.5) * 0.9; px += Math.cos(a) * r * k * 0.26; py += Math.sin(a) * r * k * 0.26; s.lineTo(px, py); } s.stroke(); }
    this.scarred = true;
  }

  /* ---------- props ---------- */
  makeProps() {
    const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new T.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; }, vc = (o) => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, ...o });
    const box = (w, h, d, x, y, z, c) => paint(new T.BoxGeometry(w, h, d).translate(x, y, z), c);
    const car = T.mergeGeometries([box(0.72, 0.3, 1.6, 0, 0.3, 0, '#ffffff'), box(0.62, 0.28, 0.85, 0, 0.58, -0.08, '#20242c'), box(0.56, 0.05, 0.7, 0, 0.74, -0.08, '#ffffff'), box(0.76, 0.2, 0.3, 0, 0.16, 0.5, '#111111'), box(0.76, 0.2, 0.3, 0, 0.16, -0.5, '#111111')]);
    this.cars = new Loose(car, vc({ roughness: 0.35, metalness: 0.3 }), 170); for (let i = 0; i < 170; i++) this.cars.mesh.setColorAt(i, new T.Color('#fff'));
    const lights = new T.InstancedMesh(T.mergeGeometries([box(0.5, 0.1, 0.04, 0, 0.32, 0.81, '#fff2c8'), box(0.5, 0.1, 0.04, 0, 0.32, -0.81, '#ff2010')]), new T.MeshBasicMaterial({ vertexColors: true }), 170); lights.frustumCulled = false; lights.instanceMatrix = this.cars.mesh.instanceMatrix; this.scene.add(lights);
    const leaf = new T.IcosahedronGeometry(1, 1), tree = T.mergeGeometries([paint(new T.CylinderGeometry(0.12, 0.17, 1.2, 5).toNonIndexed().translate(0, 0.6, 0), '#4a3626'), paint(leaf.clone().scale(0.85, 0.95, 0.85).translate(0, 1.8, 0), '#5b8f3f'), paint(leaf.clone().scale(0.6, 0.6, 0.6).translate(0.4, 1.4, 0.2), '#48803a')]);
    this.trees = new Loose(tree, seeThrough(vc({ roughness: 0.95, flatShading: true }), this.u), 190);
    const pole = T.mergeGeometries([new T.CylinderGeometry(0.06, 0.08, 2.6, 5).translate(0, 1.3, 0), new T.BoxGeometry(0.7, 0.08, 0.1).translate(0.3, 2.6, 0)]);
    this.poles = new Loose(pole, new T.MeshStandardMaterial({ color: '#3b3f4a', roughness: 0.6 }), 120); this.lamps = new T.InstancedMesh(new T.BoxGeometry(0.46, 0.12, 0.24).translate(0.55, 2.53, 0), new T.MeshStandardMaterial({ color: '#332211', emissive: '#ffb066', emissiveIntensity: 3 }), 120); this.lamps.instanceMatrix = this.poles.mesh.instanceMatrix; this.lamps.frustumCulled = false; this.scene.add(this.lamps);
    const drum = T.mergeGeometries([paint(new T.CylinderGeometry(1.75, 1.75, 2.7, 18).translate(0, 1.45, 0), '#e23a22'), paint(new T.CylinderGeometry(1.79, 1.79, 0.55, 18).translate(0, 1.6, 0), '#f4efe2'), paint(new T.SphereGeometry(1.75, 18, 6, 0, 6.3, 0, 1.2).scale(1, 0.4, 1).translate(0, 2.7, 0), '#c02d18'), paint(new T.TorusGeometry(1.2, 0.09, 5, 16).rotateX(Math.PI / 2).translate(0, 3.35, 0), '#ffd23e')]);
    this.tanks = new T.InstancedMesh(drum, vc({ roughness: 0.4, metalness: 0.2, emissive: '#ff3010', emissiveIntensity: 0.16 }), 8); this.tanks.castShadow = true; this.tanks.frustumCulled = false; this.scene.add(this.tanks);
    const roof = T.mergeGeometries([box(0.8, 0.5, 0.8, 0, 0.25, 0, '#9aa0a6'), box(0.5, 0.12, 0.5, 0, 0.55, 0, '#4a4f55')]), mast = T.mergeGeometries([paint(new T.CylinderGeometry(0.04, 0.09, 3.4, 4).translate(0, 1.7, 0), '#9a9aa0'), box(0.7, 0.04, 0.04, 0, 2.4, 0, '#9a9aa0'), box(0.5, 0.04, 0.04, 0, 2.8, 0, '#9a9aa0')]), butt = T.mergeGeometries([paint(new T.CylinderGeometry(0.62, 0.62, 1.1, 10).translate(0, 1.3, 0), '#7a5238'), paint(new T.ConeGeometry(0.72, 0.5, 10).translate(0, 2.1, 0), '#4c3324'), box(0.1, 0.8, 0.1, 0.4, 0.4, 0.4, '#333333'), box(0.1, 0.8, 0.1, -0.4, 0.4, 0.4, '#333333'), box(0.1, 0.8, 0.1, 0.4, 0.4, -0.4, '#333333'), box(0.1, 0.8, 0.1, -0.4, 0.4, -0.4, '#333333')]);
    this.roofs = [roof, mast, butt].map((g) => { const m = new T.InstancedMesh(g, seeThrough(vc({}), this.u), 260); m.frustumCulled = false; m.castShadow = true; this.scene.add(m); return m; });
    this.beacons = new T.InstancedMesh(new T.SphereGeometry(0.13, 6, 5), new T.MeshBasicMaterial({ color: new T.Color(6, 0.4, 0.2) }), 60); this.beacons.frustumCulled = false; this.scene.add(this.beacons);
    for (const l of [this.cars, this.trees, this.poles]) this.scene.add(l.mesh);
  }

  /* Puts up a new city. */
  load(city) {
    this.city = city; const R = random(city.seed + 3), n = city.chunks.length;
    if (this.chunks) { this.scene.remove(this.chunks); this.chunks.geometry.dispose(); this.chunks.dispose(); }
    const geo = chunkGeo(), info = new Float32Array(n * 4), open = new Float32Array(n * 2);
    this.chunks = new T.InstancedMesh(geo, this.chunkMat, n); this.chunks.castShadow = this.chunks.receiveShadow = true; this.chunks.frustumCulled = false;
    for (const c of city.chunks) {
      const has = (i, k, y) => c.b.map.has(c.i + i + (c.k + k) * 8 + (c.lvl + y) * 64) && c.i + i >= 0 && c.k + k >= 0, bits = [!has(1, 0, 0), !has(-1, 0, 0), !has(0, 0, 1), false, !has(0, 1, 0), !has(0, -1, 0)].reduce((s, o, i) => s + (o ? 2 ** i : 0), 0);
      info.set([c.b.style, c.b.tint, c.lvl, R()], c.n * 4); open.set([bits, 0], c.n * 2);
    }
    geo.setAttribute('info', new T.InstancedBufferAttribute(info, 4)); geo.setAttribute('open', new T.InstancedBufferAttribute(open, 2)); this.info = info; this.open = open; this.grow = new Map();
    this.roofOf = new Map(); this.beaconAt = []; const count = [0, 0, 0], zero = new T.Matrix4().makeScale(0, 0, 0);
    for (const m of [...this.roofs, this.beacons]) for (let i = 0; i < m.count; i++) m.setMatrixAt(i, zero);
    let beacons = 0;
    for (const c of city.chunks) if (c.top && R() < 0.34) {
      const kind = c.lvl > 4 && R() < 0.4 ? 1 : R() < 0.25 ? 2 : 0, i = count[kind]; if (i >= 260) continue; count[kind]++;
      const at = { kind, i, x: c.x + (R() - 0.5) * 1.1, y: c.y + CELL / 2, z: c.z + (R() - 0.5) * 1.1, s: 0.8 + R() * 0.7, r: Math.floor(R() * 4) * Math.PI / 2, beacon: -1 }; if (kind === 1 && beacons < 60) at.beacon = beacons++;
      this.roofOf.set(c.n, at); this.putRoof(at, true);
    }
    for (const c of city.chunks) this.put(c, 1);
    this.scene.add(this.chunks); this.chunksDirty = true;
    // lamps, cars and trees along the streets
    for (const l of [this.cars, this.trees, this.poles, this.big, this.bits]) l.clear();
    this.lampSpots = []; const edge = PITCH / 2 - 2.35;
    for (const b of city.blocks) {
      for (const [sx, sz] of [[1, 1], [-1, -1]]) { const x = b.x + sx * edge, z = b.z + sz * edge; if (this.lampSpots.length < 118) { this.lampSpots.push({ x: x + sx * 0.6, z }); this.poles.add({ x, y: 0, z, moving: false, q: new T.Quaternion().setFromAxisAngle(V.set(0, 1, 0), sx > 0 ? 0 : Math.PI), low: 0 }); } }
      const trees = b.kind === 'park' ? 11 : b.kind === 'plaza' ? 4 : R() < 0.5 ? 2 : 1;
      for (let i = 0; i < trees; i++) { const a = R() * 6.28, r = 3.3 + R() * 1.2, plaza = b.kind === 'plaza', x = b.kind === 'park' ? b.x + Math.cos(a) * r : b.x + (plaza ? (i % 2 ? 4.4 : -4.4) : (R() < 0.5 ? -1 : 1) * 4.95), z = b.kind === 'park' ? b.z + Math.sin(a) * r : b.z + (plaza ? (i < 2 ? 4.4 : -4.4) : (R() - 0.5) * 8), s = 0.75 + R() * 0.6; this.trees.add({ x, y: 0, z, s, moving: false, low: 0, q: new T.Quaternion().setFromAxisAngle(V.set(0, 1, 0), R() * 6) }); }
    }
    const paints = ['#d8d8d8', '#c8342a', '#2b5fb0', '#e8b52c', '#1f2127', '#7a8894', '#e9e4d8', '#3f8f6a'];
    for (let i = 0; i < 125; i++) { const lane = (Math.floor(R() * 8) - 3.5) * PITCH, along = (R() * 2 - 1) * 51, side = R() < 0.5 ? 1 : -1, x = side * 1.05 + lane, a = side > 0 ? 0 : Math.PI, flip = R() < 0.5; const n2 = this.cars.add({ x: flip ? along : x, y: 0.03, z: flip ? -x : along, moving: false, low: 0.03, q: new T.Quaternion().setFromAxisAngle(V.set(0, 1, 0), a + (flip ? Math.PI / 2 : 0)) }); this.cars.mesh.setColorAt(n2, new T.Color(paints[Math.floor(R() * 8)])); }
    this.cars.mesh.instanceColor.needsUpdate = true;
    city.tanks.forEach((t, i) => this.putTank(i, true));
    this.paintGround(city);
  }
  put(c, s) { M.makeScale(s, s, s); M.setPosition(c.x, c.y - (1 - s) * CELL / 2, c.z); this.chunks.setMatrixAt(c.n, M); this.chunksDirty = true; }
  putRoof(o, on) { const m = this.roofs[o.kind], s = on ? o.s : 0; M.compose(V.set(o.x, o.y, o.z), Q.setFromAxisAngle(S.set(0, 1, 0), o.r), V.clone().set(s, s, s)); m.setMatrixAt(o.i, M); m.instanceMatrix.needsUpdate = true; if (o.beacon >= 0) { M.makeScale(on ? 1 : 0, on ? 1 : 0, on ? 1 : 0); M.setPosition(o.x, o.y + 3.4 * o.s, o.z); this.beacons.setMatrixAt(o.beacon, M); this.beacons.instanceMatrix.needsUpdate = true; } }
  putTank(i, on) { const t = this.city.tanks[i]; M.makeScale(on ? 1 : 0, on ? 1 : 0, on ? 1 : 0); M.setPosition(t.x, 0, t.z); this.tanks.setMatrixAt(i, M); this.tanks.instanceMatrix.needsUpdate = true; }

  /* Chunks were knocked out: hide them and send pieces flying. */
  shatter(e, detail = 1) {
    const all = e.hit.length + e.fell.length, few = Math.min(1, 26 / all) * detail, R = Math.random, push = e.force * 13;
    const fly = (c, fell) => {
      this.put(c, 0); const roof = this.roofOf.get(c.n); if (roof) this.putRoof(roof, false);
      let dx = c.x - e.x, dy = c.y - e.y, dz = c.z - e.z; const d = Math.hypot(dx, dy, dz) || 1, a = e.a, f = push / (1 + d * 0.12); dx = dx / d * 0.6 + (a == null ? 0 : Math.sin(a) * 0.9); dz = dz / d * 0.6 + (a == null ? 0 : Math.cos(a) * 0.9); dy = dy / d * 0.5 + 0.55;
      const v = fell ? { vx: dx * 3 + (R() - 0.5) * 2, vy: -R() * 3, vz: dz * 3 + (R() - 0.5) * 2 } : { vx: dx * f + (R() - 0.5) * 7, vy: dy * f + R() * 7, vz: dz * f + (R() - 0.5) * 7 };
      if (R() < (fell ? 0.9 : 0.42) * Math.max(0.35, few)) {
        const i = this.big.add({ x: c.x, y: c.y, z: c.z, ...v, ax: V.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize().clone(), w: fell ? R() * 1.6 : 2 + R() * 6, s: fell ? 1 : 0.72, low: 0.8, burst: true, life: 6 });
        this.big.extra.info.setXYZW(i, ...this.info.subarray(c.n * 4, c.n * 4 + 4)); this.big.extra.open.setX(i, this.open[c.n * 2]); this.big.extra.info.needsUpdate = this.big.extra.open.needsUpdate = true;
      }
      const m = few * 2; for (let k = 0; k < m; k++) if (R() < m - k) this.crumb(c.x + (R() - 0.5) * 2, c.y + (R() - 0.5) * 2, c.z + (R() - 0.5) * 2, v.vx * (0.7 + R()), v.vy + R() * 8, v.vz * (0.7 + R()), 0.25 + R() ** 2 * 0.85);
    };
    for (const c of e.hit) fly(c, false); for (const c of e.fell) fly(c, true);
  }
  crumb(x, y, z, vx, vy, vz, s = 0.6, color = null) {
    const i = this.bits.add({ x, y, z, vx, vy, vz, s: 1, sx: s, sy: s * (0.6 + Math.random() * 0.5), sz: s, ax: V.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().clone(), w: 4 + Math.random() * 9, low: s * 0.3, life: 25 + Math.random() * 50 });
    const t = 0.3 + Math.random() * 0.45; this.bits.mesh.setColorAt(i, color ? new T.Color(color) : new T.Color(t, t * 0.96, t * 0.92)); this.bits.mesh.instanceColor.needsUpdate = true;
  }
  regrow(list) { for (const c of list) this.grow.set(c, -c.lvl * 0.09); }
  /* Send cars, trees and lamp posts near a hit flying. */
  kick(x, z, r, force) {
    let n = 0;
    for (const l of [this.cars, this.trees, this.poles]) for (let i = 0; i < l.max; i++) {
      const p = l.list[i]; if (!p.on) continue; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d > r || p.y > 3) continue;
      const f = force * (1.15 - d / r); if (l !== this.cars && f < 5) continue; n++; p.moving = true; p.vx = dx / (d || 1) * f + (Math.random() - 0.5) * 3; p.vz = dz / (d || 1) * f + (Math.random() - 0.5) * 3; p.vy = f * (0.6 + Math.random() * 0.6); p.ax.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).normalize(); p.w = 3 + Math.random() * 7; p.low = 0.25; if (l !== this.cars) p.life = Math.min(p.life, 5);
    }
    return n;
  }
  update(dt, eye, onLand) {
    this.time += dt; this.u.uTime.value = this.time; this.seaMesh.material.uniforms.eye.value.copy(eye); this.beacons.visible = this.time % 1.4 < 0.8;
    for (const [c, t] of this.grow) { const n = t + dt * 1.6; if (n >= 1) { this.put(c, 1); this.grow.delete(c); const r = this.roofOf.get(c.n); if (r) this.putRoof(r, true); } else { this.grow.set(c, n); if (n > 0) this.put(c, n * (2 - n)); } }
    this.big.step(dt, (p, sea) => onLand(p, sea, true)); this.bits.step(dt); this.cars.step(dt, (p, sea) => onLand(p, sea, false)); this.trees.step(dt); this.poles.step(dt);
    if (this.chunksDirty) { this.chunks.instanceMatrix.needsUpdate = true; this.chunksDirty = false; }
    this.scarWait = (this.scarWait || 0) - dt; if (this.scarred && this.scarWait < 0) { this.st.needsUpdate = true; this.scarred = false; this.scarWait = 0.12; }
  }
}
