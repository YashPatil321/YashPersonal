/* The four monsters. Each is sculpted from blobs that melt together, then turned into one skinned mesh with a skeleton.
   +z is forward, +y is up, and a monster is about 9 tall. The left side is written out and mirrored to the right. */
import { Bone, BufferAttribute, BufferGeometry, Color, ConeGeometry, Euler, Matrix4, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, SphereGeometry, Vector3 } from '../vendor/three.min.js';
import { TITANS } from './config.js';

const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', jaw: 'head', tail1: 'hips', tail2: 'tail1', tail3: 'tail2', tail4: 'tail3' };
for (const s of ['L', 'R']) Object.assign(PARENT, { [`arm${s}`]: 'chest', [`fore${s}`]: `arm${s}`, [`hand${s}`]: `fore${s}`, [`leg${s}`]: 'hips', [`shin${s}`]: `leg${s}`, [`foot${s}`]: `shin${s}` });
export const BONES = Object.keys(PARENT);
const v3 = (a) => new Vector3(...a);

class Sculpt {
  constructor(joints) {
    this.j = {}; this.blobs = []; this.bits = [];
    for (const [k, p] of Object.entries(joints)) { this.j[k] = p; if (/^(arm|fore|hand|leg|shin|foot)L$/.test(k)) this.j[k.slice(0, -1) + 'R'] = [-p[0], p[1], p[2]]; }
  }
  at(p) { return typeof p === 'string' ? this.j[p] : p; }
  /* A tapered tube from a to b. o: k = how softly it melts in, paint = 0 hide / 1 belly, squash = [x,y,z] scale around a. */
  tube(bone, a, b, ra, rb, o = {}) {
    a = this.at(a); b = this.at(b); const add = (bn, p, q) => this.blobs.push({ bone: bn, a: p, b: q, ra, rb, k: o.k ?? 0.7, paint: o.paint || 0, s: o.squash || [1, 1, 1] });
    add(bone, a, b); if (/L$/.test(bone) || o.both) add(bone.replace(/L$/, 'R'), [-a[0], a[1], a[2]], [-b[0], b[1], b[2]]); return this;
  }
  ball(bone, p, r, o = {}) { const c = this.at(p); return this.tube(bone, c, c, r, r, o); }
  /* A hard spike: horn, claw, tooth or plate. type 1 = bone, 2 = glowing. bend curves it toward a direction. */
  spike(bone, p, dir, len, r, type = 1, o = {}) {
    p = this.at(p); const add = (bn, q, d, bend) => this.bits.push({ bone: bn, p: q, dir: d, len, r, type, bend, flat: o.flat || 1 });
    add(bone, p, dir, o.bend); if (/L$/.test(bone) || o.both) add(bone.replace(/L$/, 'R'), [-p[0], p[1], p[2]], [-dir[0], dir[1], dir[2]], o.bend && [-o.bend[0], o.bend[1], o.bend[2]]); return this;
  }
  eye(bone, p, r, squash = [1, 1, 1]) { for (const s of [1, -1]) this.bits.push({ eye: true, bone, p: [p[0] * s, p[1], p[2]], r, squash, type: 3, side: s }); return this; }
}

const DESIGNS = {
  magmaw() {
    const s = new Sculpt({ hips: [0, 3.9, -0.5], spine: [0, 4.9, -0.1], chest: [0, 6.0, 0.3], neck: [0, 7.3, 0.8], head: [0, 8.35, 1.5], jaw: [0, 8.0, 1.7],
      armL: [1.75, 6.7, 0.6], foreL: [3.0, 5.4, 0.8], handL: [4.0, 4.2, 1.3], legL: [1.25, 3.9, -0.3], shinL: [1.65, 2.2, 0.5], footL: [1.65, 0.6, -0.2],
      tail1: [0, 3.6, -1.7], tail2: [0, 2.9, -3.5], tail3: [0, 2.2, -5.3], tail4: [0, 1.7, -7.1] });
    s.tube('hips', [0, 3.8, -0.6], [0, 4.6, -0.2], 1.55, 1.6).tube('spine', [0, 4.8, 0], [0, 5.6, 0.2], 1.6, 1.75).tube('chest', [0, 6.1, 0.2], [0, 6.8, 0.4], 1.9, 1.5, { squash: [1.12, 1, 0.95] });
    s.tube('spine', [0, 4.4, 0.8], [0, 5.9, 1.2], 1.0, 1.1, { paint: 1, k: 0.5 }).ball('chest', [0.75, 6.4, 1.25], 0.85, { paint: 1, both: true, k: 0.4 });
    s.tube('neck', [0, 7.1, 0.7], [0, 8.1, 1.3], 1.2, 0.95).ball('neck', [0, 7.2, 1.5], 0.7, { paint: 1 });
    s.tube('head', [0, 8.5, 1.4], [0, 8.6, 2.2], 1.0, 0.85, { squash: [1.05, 0.9, 1] }).tube('head', [0, 8.5, 2.4], [0, 8.35, 3.7], 0.68, 0.46, { squash: [1.15, 0.8, 1], k: 0.5 }).tube('head', [0.55, 8.95, 1.7], [0.42, 8.9, 2.6], 0.32, 0.2, { both: true, k: 0.3 });
    s.tube('jaw', [0, 7.75, 1.7], [0, 7.6, 3.4], 0.62, 0.38, { squash: [1.15, 0.7, 1], paint: 0.6, k: 0.18 });
    s.ball('armL', [1.75, 6.75, 0.5], 1.05).tube('armL', 'armL', 'foreL', 0.85, 0.62).tube('foreL', 'foreL', 'handL', 0.72, 0.52).ball('handL', [4.1, 4.0, 1.4], 0.62, { k: 0.4 });
    s.ball('legL', [1.35, 3.7, -0.3], 1.35).tube('legL', 'legL', 'shinL', 1.15, 0.85).tube('shinL', 'shinL', 'footL', 0.8, 0.56).tube('footL', [1.65, 0.5, -0.4], [1.75, 0.4, 1.1], 0.68, 0.55, { squash: [1.3, 0.8, 1] });
    s.tube('tail1', [0, 3.7, -1.2], 'tail2', 1.4, 1.05).tube('tail2', 'tail2', 'tail3', 1.05, 0.72).tube('tail3', 'tail3', 'tail4', 0.72, 0.42).tube('tail4', 'tail4', [0, 1.7, -8.9], 0.42, 0.12);
    // glowing fins down the back, biggest between the shoulders
    [['head', 9.2, 1.1, 0.8], ['neck', 8.5, 0.15, 1.3], ['chest', 7.9, -0.8, 2.1], ['chest', 6.8, -1.5, 2.5], ['spine', 5.6, -1.7, 2.2], ['hips', 4.7, -2.0, 1.8], ['tail2', 3.9, -3.3, 1.4], ['tail2', 3.2, -4.4, 1.1], ['tail3', 2.7, -5.6, 0.9], ['tail4', 2.0, -7.2, 0.6]]
      .forEach(([b, y, z, l]) => { s.spike(b, [0, y - 0.3, z + 0.2], [0, 1, -0.75], l, l * 0.42, 2, { flat: 0.28 }); if (l > 1.2) s.spike(b, [0.55, y - 0.45, z + 0.3], [0.45, 1, -0.7], l * 0.55, l * 0.2, 1, { flat: 0.4, both: true }); });
    s.spike('head', [0.6, 9.0, 1.3], [0.5, 0.7, -1], 1.5, 0.3, 1, { both: true, bend: [0, 0.6, 0] }).spike('head', [0.85, 8.5, 1.2], [1, 0.15, -0.9], 0.9, 0.22, 1, { both: true }).spike('head', [0, 8.6, 3.7], [0, 1, 0.1], 0.5, 0.18);
    for (let i = 0; i < 4; i++) { s.spike('head', [0.5 - i * 0.07, 8.12, 2.5 + i * 0.42], [0.1, -1, 0.1], 0.42, 0.11, 1, { both: true }); s.spike('jaw', [0.42 - i * 0.05, 7.8, 2.5 + i * 0.33], [0.1, 1, 0.05], 0.34, 0.09, 1, { both: true }); }
    for (const a of [-0.35, 0, 0.35]) { s.spike('handL', [4.25 + a * 0.7, 3.65, 1.65 + a], [0.35 + a * 0.5, -1, 0.5], 0.75, 0.17, 1, { bend: [-0.3, 0, 0.3] }); s.spike('footL', [1.75 + a * 1.4, 0.35, 1.5], [a * 0.5, -0.25, 1], 0.65, 0.2); }
    return s.eye('head', [0.6, 8.68, 2.3], 0.26);
  },
  voltusk() {
    const s = new Sculpt({ hips: [0, 3.5, -0.6], spine: [0, 4.6, -0.3], chest: [0, 6.0, 0.1], neck: [0, 7.1, 0.9], head: [0, 7.7, 1.7], jaw: [0, 6.9, 2.0],
      armL: [2.6, 6.8, 0.4], foreL: [3.9, 4.9, 0.7], handL: [4.6, 2.7, 1.2], legL: [1.35, 3.4, -0.5], shinL: [1.6, 1.9, 0.1], footL: [1.6, 0.6, -0.4],
      tail1: [0, 3.4, -1.7], tail2: [0, 2.8, -2.4], tail3: [0, 2.2, -2.9], tail4: [0, 1.6, -3.2] });
    s.tube('hips', [0, 3.4, -0.6], [0, 4.2, -0.4], 1.6, 1.7).tube('spine', [0, 4.6, -0.2], [0, 5.4, 0], 1.8, 2.05).tube('chest', [0, 6.2, 0], [0, 7.0, -0.1], 2.35, 2.0, { squash: [1.2, 0.95, 0.95] });
    s.tube('chest', [-1.2, 7.7, -0.6], [1.2, 7.7, -0.6], 1.2, 1.2).ball('chest', [0.95, 6.1, 1.5], 1.05, { paint: 1, both: true, k: 0.4 }).tube('spine', [0, 4.2, 0.8], [0, 5.2, 1.0], 1.15, 1.25, { paint: 1, k: 0.5 });
    s.ball('neck', [0, 7.4, 0.9], 1.3).tube('head', [0, 7.95, 1.5], [0, 7.8, 2.2], 1.18, 1.0, { squash: [1, 1.05, 1] }).ball('head', [0, 8.75, 1.35], 0.8, { k: 0.6 }).tube('head', [0.75, 7.4, 2.2], [0.85, 7.0, 2.7], 0.45, 0.4, { both: true, k: 0.3 });
    // trunk: hangs from the jaw bone so it can swing
    s.tube('jaw', [0, 7.4, 2.8], [0, 6.3, 3.4], 0.6, 0.48, { k: 0.4 }).tube('jaw', [0, 6.3, 3.4], [0, 5.2, 3.3], 0.48, 0.36, { k: 0.3 }).tube('jaw', [0, 5.2, 3.3], [0, 4.6, 3.8], 0.36, 0.3, { k: 0.3 });
    s.tube('head', [1.1, 8.1, 1.2], [2.1, 7.6, 0.5], 0.55, 0.75, { both: true, squash: [1, 1.1, 0.3], k: 0.25 }); // ears
    s.ball('armL', [2.55, 7.0, 0.2], 1.55).tube('armL', 'armL', 'foreL', 1.2, 0.95).tube('foreL', 'foreL', 'handL', 1.1, 1.0).ball('foreL', [4.2, 4.2, 0.9], 1.2).ball('handL', [4.65, 2.4, 1.4], 1.05, { k: 0.45, squash: [0.95, 0.9, 1.1] });
    s.ball('legL', [1.4, 3.3, -0.5], 1.3).tube('legL', 'legL', 'shinL', 1.15, 0.95).tube('shinL', 'shinL', 'footL', 0.95, 0.8).tube('footL', [1.6, 0.5, -0.5], [1.65, 0.45, 0.6], 0.85, 0.75, { squash: [1.15, 0.75, 1] });
    s.tube('tail1', [0, 3.6, -1.6], 'tail2', 0.6, 0.4).tube('tail2', 'tail2', 'tail3', 0.4, 0.28).tube('tail3', 'tail3', 'tail4', 0.28, 0.35);
    s.spike('head', [0.72, 7.15, 2.6], [0.55, -0.45, 1], 4.0, 0.42, 1, { both: true, bend: [-0.35, 1.5, 0.2] }).spike('head', [0.45, 7.05, 2.9], [0.35, -0.7, 1], 1.7, 0.24, 1, { both: true, bend: [-0.1, 0.9, 0] });
    // crystals growing out of the shoulders and back
    [[1.0, 8.6, -1.0, 2.0], [0.2, 8.9, -1.3, 2.7], [1.9, 8.2, -0.7, 1.5], [0.6, 7.7, -2.0, 1.9], [1.5, 7.2, -1.9, 1.4], [0.4, 6.3, -2.2, 1.6]].forEach(([x, y, z, l]) => s.spike('chest', [x, y - 0.3, z], [x * 0.35, 1, -0.75], l, l * 0.2, 2, { both: true }));
    [[3.3, 7.9, 0, 1.2], [2.6, 8.4, -0.2, 1.5]].forEach(([x, y, z, l]) => s.spike('armL', [x, y - 0.25, z], [0.6, 1, -0.3], l, l * 0.2, 2)); s.spike('foreL', [5.0, 4.6, 0.6], [1, 0.6, -0.4], 1.3, 0.26, 2).spike('foreL', [5.1, 3.7, 0.8], [1, 0.4, -0.3], 1.0, 0.22, 2);
    for (const a of [-0.5, 0, 0.5]) { s.spike('footL', [1.65 + a, 0.35, 1.15], [a * 0.4, -0.2, 1], 0.45, 0.24); s.spike('handL', [4.65 + a, 1.75, 1.9], [a * 0.3, -0.8, 0.8], 0.5, 0.25); }
    return s.eye('head', [0.72, 8.05, 2.72], 0.22);
  },
  thornback() {
    const s = new Sculpt({ hips: [0, 3.2, -0.7], spine: [0, 4.2, -0.3], chest: [0, 5.3, 0.2], neck: [0, 6.0, 1.4], head: [0, 6.5, 2.3], jaw: [0, 6.15, 2.5],
      armL: [2.2, 5.7, 1.0], foreL: [3.4, 4.3, 1.4], handL: [4.0, 2.6, 2.1], legL: [1.5, 3.2, -0.5], shinL: [1.9, 1.8, 0.3], footL: [1.9, 0.6, -0.2],
      tail1: [0, 3.0, -2.2], tail2: [0, 2.4, -3.8], tail3: [0, 2.0, -5.2], tail4: [0, 1.9, -6.6] });
    s.tube('hips', [0, 3.2, -0.6], [0, 3.9, -0.2], 1.75, 1.8).tube('spine', [0, 4.2, 0], [0, 4.9, 0.4], 1.9, 1.95).tube('chest', [0, 5.3, 0.4], [0, 5.7, 0.8], 1.95, 1.5, { squash: [1.15, 1, 1] });
    s.tube('spine', [0, 3.5, 0.9], [0, 5.2, 1.5], 1.2, 1.3, { paint: 1, k: 0.4 });
    // the shell: layered plates over the whole back
    for (const [b, y, z, r] of [['chest', 6.3, -0.5, 2.2], ['chest', 5.5, -1.2, 2.45], ['spine', 4.6, -1.5, 2.45], ['hips', 3.7, -1.7, 2.2]]) s.ball(b, [0, y, z], r, { squash: [1.28, 0.8, 0.85], k: 0.12, paint: -1 });
    s.tube('neck', [0, 6.0, 1.3], [0, 6.4, 2.0], 1.15, 1.0).tube('head', [0, 6.7, 2.2], [0, 6.6, 2.9], 1.0, 0.85, { squash: [1.15, 0.85, 1] }).tube('head', [0, 6.5, 3.0], [0, 6.2, 3.7], 0.65, 0.45, { squash: [1.2, 0.8, 1] }).tube('head', [-0.8, 7.2, 2.0], [0.8, 7.2, 2.0], 0.5, 0.5, { k: 0.2, paint: -1 });
    s.tube('jaw', [0, 5.95, 2.4], [0, 5.8, 3.4], 0.65, 0.42, { squash: [1.2, 0.65, 1], paint: 0.6, k: 0.15 });
    s.ball('armL', [2.3, 5.8, 0.9], 1.3, { paint: -0.6 }).tube('armL', 'armL', 'foreL', 1.05, 0.85).tube('foreL', 'foreL', 'handL', 0.95, 0.85).ball('foreL', [3.75, 3.7, 1.55], 1.05, { paint: -1, k: 0.15 }).ball('handL', [4.05, 2.4, 2.25], 0.9, { k: 0.4 });
    s.ball('legL', [1.6, 3.0, -0.4], 1.45).tube('legL', 'legL', 'shinL', 1.2, 0.95).tube('shinL', 'shinL', 'footL', 0.95, 0.75).tube('footL', [1.9, 0.5, -0.3], [2.0, 0.45, 1.0], 0.85, 0.7, { squash: [1.25, 0.75, 1] });
    s.tube('tail1', [0, 3.0, -1.8], 'tail2', 1.25, 0.95).tube('tail2', 'tail2', 'tail3', 0.95, 0.68).tube('tail3', 'tail3', 'tail4', 0.68, 0.5).ball('tail4', [0, 1.9, -7.1], 1.05, { squash: [1.3, 0.8, 1], paint: -1, k: 0.3 });
    for (const [b, y, z, r, n] of [['chest', 6.9, -1.0, 1.9, 2], ['chest', 6.0, -2.1, 2.3, 3], ['spine', 4.8, -2.7, 2.35, 3], ['hips', 3.6, -3.0, 1.9, 2]]) for (let i = 0; i < n; i++) { const a = n === 3 ? i * 0.62 : 0.32 + i * 0.66, x = Math.sin(a) * r * 1.2, zz = z + (1 - Math.cos(a)) * 1.6, l = 1.9 - i * 0.3; const d = [Math.sin(a) * 1.1, 0.75, -Math.cos(a) * 1.1]; s.spike(b, [x, y, zz], d, l, l * 0.23, i % 2 ? 1 : 2, a ? { both: true, bend: [0, 0.5, 0] } : { bend: [0, 0.5, 0] }); }
    s.spike('head', [0.8, 7.3, 2.3], [0.9, 0.6, 0.5], 1.6, 0.32, 1, { both: true, bend: [-0.5, 0.9, 0.4] }).spike('head', [0, 6.7, 3.6], [0, 1, 0.8], 1.0, 0.27, 1, { bend: [0, 0.5, 0] });
    for (const [x, y, z] of [[1.2, 2.1, -7.2], [0.9, 2.2, -8.0], [0.4, 2.7, -7.2]]) s.spike('tail4', [x * 0.8, y, z + 0.2], [x, 0.6, z + 6.9], 1.0, 0.27, 2, { both: true });
    s.spike('armL', [2.9, 6.6, 0.7], [0.8, 1, -0.2], 1.4, 0.32, 1).spike('foreL', [4.6, 3.9, 1.3], [1, 0.4, -0.5], 1.1, 0.26, 2);
    for (const a of [-0.45, 0, 0.45]) { s.spike('footL', [2.0 + a * 1.2, 0.35, 1.55], [a * 0.4, -0.2, 1], 0.55, 0.23); s.spike('handL', [4.1 + a, 1.75, 2.7], [a * 0.3, -1, 0.7], 0.75, 0.2); }
    for (let i = 0; i < 3; i++) s.spike('jaw', [0.45 - i * 0.08, 6.0, 2.8 + i * 0.32], [0.15, 1, 0.1], 0.42, 0.12, 1, { both: true });
    return s.eye('head', [0.72, 6.8, 2.95], 0.24);
  },
  brinefang() {
    const s = new Sculpt({ hips: [0, 4.0, -0.4], spine: [0, 5.0, 0], chest: [0, 6.1, 0.3], neck: [0, 7.1, 0.7], head: [0, 7.7, 1.2], jaw: [0, 6.95, 1.3],
      armL: [1.7, 6.7, 0.5], foreL: [3.2, 5.6, 0.7], handL: [4.5, 4.3, 1.3], legL: [1.1, 4.0, -0.3], shinL: [1.5, 2.4, 0.6], footL: [1.5, 0.6, -0.4],
      tail1: [0, 3.6, -1.5], tail2: [0, 2.9, -3.1], tail3: [0, 2.4, -4.8], tail4: [0, 2.2, -6.5] });
    s.tube('hips', [0, 3.9, -0.4], [0, 4.6, -0.1], 1.3, 1.2).tube('spine', [0, 5.0, 0], [0, 5.6, 0.2], 1.2, 1.45).tube('chest', [0, 6.1, 0.2], [0, 6.8, 0.2], 1.7, 1.45, { squash: [1.15, 1, 0.95] }).tube('spine', [0, 4.4, 0.7], [0, 6.1, 1.0], 0.75, 1.0, { paint: 1, k: 0.4 });
    // huge angler head with an underbite
    s.tube('neck', [0, 7.0, 0.4], [0, 7.5, 0.7], 1.35, 1.4).ball('head', [0, 8.2, 1.2], 1.5, { squash: [1.15, 0.9, 1.05] }).tube('head', [0, 8.0, 1.9], [0, 7.85, 2.9], 1.1, 0.75, { squash: [1.3, 0.7, 1] }).tube('head', [0.7, 8.9, 1.6], [0.8, 8.75, 2.4], 0.42, 0.25, { both: true, k: 0.3 });
    s.tube('jaw', [0, 6.75, 1.2], [0, 6.55, 3.1], 1.15, 0.8, { squash: [1.3, 0.6, 1], paint: 0.7, k: 0.15 });
    s.ball('armL', [1.7, 6.7, 0.4], 0.95).tube('armL', 'armL', 'foreL', 0.72, 0.55).tube('foreL', 'foreL', 'handL', 0.72, 0.6).ball('handL', [4.65, 4.1, 1.4], 0.7, { k: 0.4 });
    s.ball('legL', [1.15, 3.8, -0.3], 1.15).tube('legL', 'legL', 'shinL', 1.0, 0.68).tube('shinL', 'shinL', 'footL', 0.66, 0.45).tube('footL', [1.5, 0.45, -0.5], [1.65, 0.35, 1.3], 0.55, 0.6, { squash: [1.6, 0.6, 1] });
    s.tube('tail1', [0, 3.8, -1.1], 'tail2', 1.1, 0.85).tube('tail2', 'tail2', 'tail3', 0.85, 0.6).tube('tail3', 'tail3', 'tail4', 0.6, 0.35).tube('tail4', [0, 2.2, -6.4], [0, 3.7, -8.2], 0.4, 0.15, { squash: [0.45, 1, 1] }).tube('tail4', [0, 2.2, -6.4], [0, 1.1, -8.0], 0.4, 0.15, { squash: [0.45, 1, 1] });
    // the lure
    s.tube('head', [0, 9.3, 1.2], [0, 10.6, 1.9], 0.2, 0.12, { k: 0.3 }).tube('head', [0, 10.6, 1.9], [0, 10.5, 3.2], 0.12, 0.08, { k: 0.2 }); s.bits.push({ eye: true, bone: 'head', p: [0, 10.25, 3.4], r: 0.42, squash: [1, 1, 1], type: 2 });
    [['head', 9.2, 0.2, 1.3], ['neck', 8.3, -0.7, 1.7], ['chest', 7.4, -1.2, 2.1], ['chest', 6.4, -1.4, 2.0], ['spine', 5.4, -1.3, 1.6], ['hips', 4.6, -1.6, 1.3], ['tail2', 3.6, -3.2, 1.2], ['tail3', 3.0, -4.7, 0.9]].forEach(([b, y, z, l]) => s.spike(b, [0, y - 0.35, z + 0.3], [0, 1, -0.9], l, l * 0.36, 2, { flat: 0.14 }));
    s.spike('foreL', [3.7, 5.5, 0.2], [0.55, 0.7, -1], 2.1, 0.65, 2, { flat: 0.16 }).spike('foreL', [4.2, 4.9, 0.4], [0.7, 0.3, -1], 1.5, 0.5, 2, { flat: 0.16 }).spike('head', [1.5, 8.2, 0.8], [1, 0.5, -0.9], 1.9, 0.65, 2, { flat: 0.16, both: true }).spike('head', [1.5, 7.6, 0.8], [1, -0.1, -0.9], 1.5, 0.5, 2, { flat: 0.16, both: true }).spike('shinL', [1.7, 1.8, 0], [0.4, 0.3, -1], 1.4, 0.45, 2, { flat: 0.16 });
    for (let i = 0; i < 6; i++) { const a = i / 5, x = 1.25 - a * 1.05, z = 2.0 + Math.sin(a * 1.5) * 1.35; s.spike('jaw', [x * 0.95, 6.75, z + 0.15], [x * 0.12, 1, 0.12], 1.0 - (i % 2) * 0.35, 0.13, 1, { both: true, bend: [0, 0, -0.15] }); if (i % 2 === 0) s.spike('head', [x * 0.9, 7.75, z - 0.05], [0.05, -1, 0.1], 0.6, 0.11, 1, { both: true }); }
    for (const a of [-0.45, 0, 0.45]) { s.spike('handL', [4.8 + a * 0.7, 3.7, 1.8 + a * 0.5], [0.4 + a * 0.6, -1, 0.6], 1.05, 0.15, 1, { bend: [-0.3, -0.1, 0.4] }); s.spike('footL', [1.65 + a * 1.7, 0.3, 1.75], [a * 0.6, -0.15, 1], 0.6, 0.15); }
    return s.eye('head', [1.12, 8.55, 2.15], 0.36);
  },
};

/* ---------- blobs to a mesh ---------- */
const STEP = 0.19;
function distance(b, x, y, z) {
  const [sx, sy, sz] = b.s, ax = b.a[0], ay = b.a[1], az = b.a[2];
  const px = (x - ax) / sx, py = (y - ay) / sy, pz = (z - az) / sz, qx = (b.b[0] - ax) / sx, qy = (b.b[1] - ay) / sy, qz = (b.b[2] - az) / sz;
  const len = qx * qx + qy * qy + qz * qz, t = len ? Math.max(0, Math.min(1, (px * qx + py * qy + pz * qz) / len)) : 0;
  return (Math.hypot(px - qx * t, py - qy * t, pz - qz * t) - (b.ra + (b.rb - b.ra) * t)) * Math.min(sx, sy, sz);
}
function mesh(blobs) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const box = blobs.map((b) => [0, 1, 2].map((i) => { const r = Math.max(b.ra, b.rb) * b.s[i] + b.k * 0.5 + STEP * 3; return [Math.min(b.a[i], b.b[i]) - r, Math.max(b.a[i], b.b[i]) + r]; }));
  for (const b of box) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b[i][0]); hi[i] = Math.max(hi[i], b[i][1]); }
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / STEP) + 2), F = new Float32Array(n[0] * n[1] * n[2]).fill(1), id = (x, y, z) => x + n[0] * (y + n[1] * z);
  blobs.forEach((b, bi) => {
    const r = box[bi].map(([l, h], i) => [Math.max(0, Math.floor((l - lo[i]) / STEP)), Math.min(n[i] - 1, Math.ceil((h - lo[i]) / STEP))]);
    for (let z = r[2][0]; z <= r[2][1]; z++) for (let y = r[1][0]; y <= r[1][1]; y++) for (let x = r[0][0]; x <= r[0][1]; x++) {
      const d = distance(b, lo[0] + x * STEP, lo[1] + y * STEP, lo[2] + z * STEP), q = id(x, y, z), f = F[q], h = Math.max(0, b.k - Math.abs(d - f)) / b.k;
      F[q] = Math.min(d, f) - h * h * b.k * 0.25;
    }
  });
  // lumps, so the hide is not perfectly smooth
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) { const q = id(x, y, z); if (Math.abs(F[q]) < 0.6) { const X = lo[0] + x * STEP, Y = lo[1] + y * STEP, Z = lo[2] + z * STEP; F[q] += 0.05 * Math.sin(X * 3.1 + Math.sin(Y * 2.3)) * Math.sin(Y * 3.7 + Math.sin(Z * 2.9)) * Math.sin(Z * 3.3 + Math.sin(X * 2.1)); } }
  // surface nets: one point in every cell the surface passes through
  const pos = [], tri = [], cell = new Int32Array(F.length).fill(-1), corner = [];
  for (let i = 0; i < 8; i++) corner.push([i & 1, (i >> 1) & 1, i >> 2]);
  const edges = []; for (let i = 0; i < 8; i++) for (const k of [1, 2, 4]) if (!(i & k)) edges.push([i, i | k]);
  for (let z = 0; z < n[2] - 1; z++) for (let y = 0; y < n[1] - 1; y++) for (let x = 0; x < n[0] - 1; x++) {
    const v = corner.map(([a, b, c]) => F[id(x + a, y + b, z + c)]); let neg = 0; for (const d of v) if (d < 0) neg++;
    if (!neg || neg === 8) continue;
    let px = 0, py = 0, pz = 0, m = 0;
    for (const [a, b] of edges) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]), A = corner[a], B = corner[b]; px += A[0] + (B[0] - A[0]) * t; py += A[1] + (B[1] - A[1]) * t; pz += A[2] + (B[2] - A[2]) * t; m++; }
    cell[id(x, y, z)] = pos.length / 3; pos.push(lo[0] + (x + px / m) * STEP, lo[1] + (y + py / m) * STEP, lo[2] + (z + pz / m) * STEP);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) tri.push(a, c, b, a, d, c); else tri.push(a, b, c, a, c, d); };
  for (let z = 1; z < n[2] - 1; z++) for (let y = 1; y < n[1] - 1; y++) for (let x = 1; x < n[0] - 1; x++) {
    const o = F[id(x, y, z)] < 0;
    if (o !== F[id(x + 1, y, z)] < 0) quad(cell[id(x, y - 1, z - 1)], cell[id(x, y, z - 1)], cell[id(x, y, z)], cell[id(x, y - 1, z)], !o);
    if (o !== F[id(x, y + 1, z)] < 0) quad(cell[id(x - 1, y, z - 1)], cell[id(x - 1, y, z)], cell[id(x, y, z)], cell[id(x, y, z - 1)], !o);
    if (o !== F[id(x, y, z + 1)] < 0) quad(cell[id(x - 1, y - 1, z)], cell[id(x, y - 1, z)], cell[id(x, y, z)], cell[id(x - 1, y, z)], !o);
  }
  return { pos, tri };
}

const cache = new Map();
function shape(kind) {
  if (cache.has(kind)) return cache.get(kind);
  const s = DESIGNS[kind](), { pos, tri } = mesh(s.blobs), count = pos.length / 3;
  const P = [...pos], T = [...tri], I = [], W = [], K = []; // K = type, paint
  for (let i = 0; i < count; i++) {
    const w = new Map(); let paint = 0, all = 0;
    for (const b of s.blobs) { const d = distance(b, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); if (d > 1.4) continue; const e = Math.exp(-Math.max(0, d) * 4.5); w.set(b.bone, Math.max(w.get(b.bone) || 0, e)); const g = Math.exp(-Math.max(0, d) * 9); paint += b.paint * g; all += g; }
    const best = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((a, b) => a + b[1], 0) || 1;
    for (let k = 0; k < 4; k++) { I.push(best[k] ? BONES.indexOf(best[k][0]) : 0); W.push(best[k] ? best[k][1] / sum : k ? 0 : 1); }
    K.push(0, all ? paint / all : 0);
  }
  const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); geo.setIndex(T); geo.computeVertexNormals();
  const N = Array.from(geo.attributes.normal.array);
  const up = new Vector3(0, 1, 0), q = new Quaternion(), v = new Vector3(), nn = new Vector3();
  for (const b of s.bits) {
    const look = b.side && new Vector3(b.side * 0.8, 0.05, 0.6).normalize();
    if (b.side) for (let i = 0; i < 60 && Math.min(...s.blobs.map((o) => distance(o, ...b.p))) < b.r * 0.02; i++) b.p = [b.p[0] + b.side * 0.03, b.p[1] + 0.008, b.p[2] + 0.018]; // push the eye out until it shows
    const g = b.eye ? new SphereGeometry(b.r * (b.type === 3 ? 1.55 : 1), 22, 16) : new ConeGeometry(b.r, b.len, b.flat < 0.5 ? 6 : 7, b.bend ? 7 : 3), base = P.length / 3;
    if (!b.eye) { g.translate(0, b.len / 2, 0); q.setFromUnitVectors(up, v3(b.dir).normalize()); }
    const m = new Matrix4(), side = new Matrix4();
    for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position, i); nn.fromBufferAttribute(g.attributes.normal, i); const t = b.eye ? 0 : v.y / b.len;
      if (b.eye) { v.multiply(v3(b.squash)); }
      else { v.x *= b.flat; nn.x /= b.flat; nn.normalize(); v.applyQuaternion(q); nn.applyQuaternion(q); if (b.bend) v.addScaledVector(v3(b.bend), t * t * b.len * 0.5); }
      P.push(v.x + b.p[0], v.y + b.p[1], v.z + b.p[2]); N.push(nn.x, nn.y, nn.z); I.push(BONES.indexOf(b.bone), 0, 0, 0); W.push(1, 0, 0, 0); K.push(b.type, !b.side ? t : nn.y > 0.42 - nn.z * 0.35 ? -1 : nn.dot(look));
    }
    for (let i = 0; i < g.index.count; i++) T.push(base + g.index.getX(i)); void m; void side;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); out.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); out.setAttribute('rest', new BufferAttribute(new Float32Array(P), 3)); out.setAttribute('kind', new BufferAttribute(new Float32Array(K), 2));
  out.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(I), 4)); out.setAttribute('skinWeight', new BufferAttribute(new Float32Array(W), 4)); out.setIndex(T);
  const made = { geo: out, joints: s.j, tris: T.length / 3 }; cache.set(kind, made); return made;
}

/* Hide, horns, glowing cracks and eyes, all in one material. */
function skin(kind) {
  const d = TITANS[kind], u = { uGlow: { value: 0.5 }, uFlash: { value: 0 }, uHot: { value: new Color(d.hot) }, uColor: { value: new Color(d.color) }, uTime: { value: 0 }, uFade: { value: 0 }, uRim: { value: new Color('#7fa0ff') } };
  const mat = new MeshStandardMaterial({ color: d.body, roughness: 0.62, metalness: 0.05 });
  // Each hide has its own pattern: gCrack is what glows, gTall is the bumps, tone is light and dark.
  const pattern = {
    magmaw: `vec2 big = cells(vRest * .95), small = cells(vRest * 2.7); float e = big.y - big.x, heatMap = smoothstep(.42, .7, soft(vRest * .42 + 3.));
      gTall = smoothstep(0., .22, e) * .13 + smoothstep(0., .4, small.y - small.x) * .05; tone = .72 + smoothstep(0., .3, e) * .4 + small.x * .15; gCrack = (1. - smoothstep(.02, .05 + heatMap * .09, e)) * (.12 + heatMap);`,
    voltusk: `vec3 f = vec3(vRest.x * 5.5, vRest.y * 1.1, vRest.z * 5.5); float fur = soft(f + soft(vRest * 1.4) * 2.5), fur2 = soft(f * 2.1 + 9.); vec2 big = cells(vRest * vec3(.55, .4, .55) + soft(vRest * 1.7) * .7);
      gTall = fur * .16 + fur2 * .07; tone = .55 + fur * .75 + fur2 * .2; gCrack = (1. - smoothstep(.0, .045, big.y - big.x)) * smoothstep(.45, .7, soft(vRest * .5 + 1.)) * 1.2;`,
    thornback: `vec2 big = cells(vRest * mix(1.6, .75, shell)), small = cells(vRest * 3.6); float e = big.y - big.x, moss = smoothstep(.5, .72, soft(vRest * .55 + 5.));
      gTall = smoothstep(0., .25, e) * mix(.07, .2, shell) + smoothstep(0., .4, small.y - small.x) * .04; tone = .6 + smoothstep(0., .3, e) * .5 + small.x * .2; gCrack = (1. - smoothstep(.02, .08, e)) * (moss * .8 + .05) * (.35 + shell);`,
    brinefang: `vec2 big = cells(vRest * 2.3), dots = cells(vRest * .95 + 2.); float e = big.y - big.x, stripe = smoothstep(.2, .9, sin(vRest.z * 2.1 + vRest.y * 1.7 + soft(vRest) * 2.));
      gTall = smoothstep(0., .4, e) * .07; tone = .7 + smoothstep(0., .4, e) * .25 + stripe * .35; gCrack = smoothstep(.2, .12, dots.x) * 1.5 + smoothstep(.32, .29, dots.x) * smoothstep(.23, .26, dots.x) * .5;`,
  }[kind];
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest; attribute vec2 kind; varying vec3 vRest; varying vec2 vKind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vKind = kind;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest; varying vec2 vKind; uniform float uGlow, uFlash, uTime; uniform vec3 uHot, uColor, uRim; float gCrack, gTall;
      vec3 hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
      vec2 cells(vec3 p) { vec3 i = floor(p), f = fract(p); float a = 9., b = 9.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), r = g + hash3(i + g) - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else b = min(b, d); } return vec2(sqrt(a), sqrt(b)); }
      float soft(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 o = vec2(0., 1.); return mix(mix(mix(hash3(i).x, hash3(i + o.yxx).x, f.x), mix(hash3(i + o.xyx).x, hash3(i + o.yyx).x, f.x), f.y), mix(mix(hash3(i + o.xxy).x, hash3(i + o.yxy).x, f.x), mix(hash3(i + o.xyy).x, hash3(i + o.yyy).x, f.x), f.y), f.z); }
      vec3 bump(vec3 pos, vec3 n, float h) { vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - g); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float hideType = 1. - step(.5, vKind.x), horn = step(.5, vKind.x) * (1. - step(1.5, vKind.x)), glowBit = step(1.5, vKind.x) * (1. - step(2.5, vKind.x)), eye = step(2.5, vKind.x), eyeAll = eye;
      float belly = clamp(vKind.y, 0., 1.) * hideType, shell = clamp(-vKind.y, 0., 1.) * hideType, tone = 1.;
      ${pattern}
      gTall *= hideType; gCrack *= hideType * (1. - belly * .85);
      vec3 body = diffuseColor.rgb * tone * mix(1., .72, shell);
      body = mix(body, mix(diffuseColor.rgb * 1.7, uColor, .3) * (.75 + .25 * smoothstep(-.6, .2, sin(vRest.y * 9.))), belly * .85);
      body *= mix(.55, 1.1, smoothstep(.5, 7., vRest.y));
      body = mix(body, mix(vec3(.16, .13, .12), vec3(.93, .87, .74), smoothstep(-.1, .75, vKind.y)), horn);
      body = mix(body, uColor * .5, glowBit); float lid = step(vKind.y, -.5), pupil = step(.9, vKind.y), iris = step(.52, vKind.y) * (1. - pupil); eye *= 1. - pupil * .97; body = mix(body, uHot, eye * (1. - lid)); body = mix(body, diffuseColor.rgb * .55, eyeAll * lid); body = mix(body, vec3(.01), eyeAll * pupil); body = mix(body, uColor, eyeAll * iris); eye *= (1. - lid) * mix(1., .5, iris); diffuseColor.rgb = body;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n vec3 flatN = normal; normal = bump(-vViewPosition, normal, gTall);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .3, horn); roughnessFactor = mix(roughnessFactor, .42, belly);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float pulse = .75 + .25 * sin(uTime * 3. - vRest.y * .9), heat = uGlow * pulse;
      totalEmissiveRadiance += mix(uColor, uHot, heat * .5) * gCrack * (.45 + heat * 1.5);
      totalEmissiveRadiance += glowBit * mix(uColor * .5, mix(uColor, uHot, .6), vKind.y) * (.4 + heat * 1.3) ;
      totalEmissiveRadiance += eye * mix(uHot, uColor, step(.52, vKind.y)) * 1.7;
      float rim = pow(1. - clamp(dot(flatN, normalize(vViewPosition)), 0., 1.), 3.); totalEmissiveRadiance += uRim * rim * .4;
      totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(1.1), uFlash);`);
  };
  mat.customProgramCacheKey = () => `titan-${kind}`;
  return { mat, u };
}

export function makeMonster(kind) {
  const { geo, joints } = shape(kind), bones = {}, list = BONES.map((name) => { const b = new Bone(); b.name = name; bones[name] = b; return b; });
  for (const name of BONES) { const up = PARENT[name], p = v3(joints[name]); if (up) { bones[name].position.copy(p.sub(v3(joints[up]))); bones[up].add(bones[name]); } else bones[name].position.copy(p); }
  const { mat, u } = skin(kind), m = new SkinnedMesh(geo, mat);
  m.add(bones.hips); m.updateMatrixWorld(true); m.bind(new Skeleton(list)); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
  bones.head.scale.setScalar({ magmaw: 1.28, voltusk: 1.12, thornback: 1.3, brinefang: 1.08 }[kind]);
  return { kind, mesh: m, bones, joints, u, home: Object.fromEntries(BONES.map((b) => [b, bones[b].position.clone()])) };
}
export const prebuild = (kind) => shape(kind).tris;
void Euler;
