/* Moves a monster's skeleton. Every frame it picks a target pose for what the monster is doing, then eases toward it.
   Arm and leg poses are written as directions to point in: x = outward, y = up, z = forward. */
import { Quaternion, Vector3 } from '../vendor/three.min.js';
import { C } from './config.js';
import { turn } from './sim.js';

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const REST = {
  lean: 0.12, twist: 0, roll: 0, sink: 0, neck: -0.05, head: -0.05, headTurn: 0, jaw: 0.08, pitch: 0, lift: 0, tailUp: 0, tuck: 0, spread: 0,
  aLx: 0.75, aLy: -0.8, aLz: 0.15, fLx: 0.25, fLy: -0.75, fLz: 0.65, aRx: 0.75, aRy: -0.8, aRz: 0.15, fRx: 0.25, fRy: -0.75, fRz: 0.65,
};
const KEYS = Object.keys(REST);
const arm = (s, up, fore) => ({ [`a${s}x`]: up[0], [`a${s}y`]: up[1], [`a${s}z`]: up[2], [`f${s}x`]: fore[0], [`f${s}y`]: fore[1], [`f${s}z`]: fore[2] });
const both = (up, fore) => ({ ...arm('L', up, fore), ...arm('R', up, fore) });

export class Puppet {
  constructor(monster) {
    this.m = monster; this.pose = { ...REST }; this.speed = {}; this.walk = Math.random(); this.t = Math.random() * 9; this.face = null; this.sway = [0, 0, 0, 0]; this.swayV = [0, 0, 0, 0]; this.spin = 0; this.onStep = null; this.down = [true, true]; this.jolt = 0; this.go = 0;
    const j = monster.joints, dir = (a, b) => new Vector3(...j[b]).sub(new Vector3(...j[a]));
    this.rest = {}; this.len = {};
    for (const s of ['L', 'R']) { this.set3(`arm${s}`, dir(`arm${s}`, `fore${s}`)); this.set3(`fore${s}`, dir(`fore${s}`, `hand${s}`)); this.set3(`leg${s}`, dir(`leg${s}`, `shin${s}`)); this.set3(`shin${s}`, dir(`shin${s}`, `foot${s}`)); }
    this.q = Array.from({ length: 6 }, () => new Quaternion()); this.v = Array.from({ length: 8 }, () => new Vector3());
  }
  set3(name, d) { this.len[name] = d.length(); this.rest[name] = d.normalize(); }

  /* Returns the pose to head for and how fast. */
  target(p, f, mood) {
    const t = p.st, s = p.state, wave = (r, a = 1) => Math.sin(this.t * r) * a;
    if (mood === 'roar') return [{ lean: -0.28, neck: -0.35, head: -0.35 + wave(34, 0.03), jaw: 0.95, sink: 0.35, spread: 0.5, ...both([1, 0.1, -0.25], [0.55, 0.65 + wave(30, 0.05), 0.5]), tailUp: 0.25 }, 11];
    if (mood === 'win') return [{ lean: -0.2, neck: -0.3, head: -0.3, jaw: 0.5 + wave(7, 0.35), sink: 0.25 + wave(7, 0.2), spread: 0.4, ...both([0.7, 0.85, 0.05], [0.15, 1, 0.15 + wave(7, 0.2)]) }, 9];
    if (s === 'attack') {
      const m = C.COMBO[p.step], wind = t < m.hit * 0.62;
      if (p.step === 2) return wind ? [{ lean: -0.35, neck: -0.2, jaw: 0.5, ...both([0.45, 0.95, 0.0], [-0.1, 0.9, -0.35]) }, 26] : [{ lean: 0.62, sink: 0.9, neck: -0.45, head: -0.2, jaw: 0.9, spread: 0.5, ...both([0.2, -0.45, 0.95], [-0.25, -0.75, 0.7]) }, 42];
      const a = p.step ? 'L' : 'R', b = p.step ? 'R' : 'L', w = p.step ? -1 : 1;
      const guard = arm(b, [0.75, -0.6, -0.35], [0.1, -0.1, 1]);
      return wind ? [{ lean: 0.1, twist: -0.75 * w, jaw: 0.3, ...arm(a, [0.95, 0.1, -0.7], [0.55, 0.35, 0.1]), ...guard }, 30] : [{ lean: 0.38, twist: 0.85 * w, sink: 0.4, neck: -0.25, jaw: 0.75, spread: 0.35, ...arm(a, [-0.15, -0.05, 1], [-0.75, -0.05, 0.85]), ...guard }, 46];
    }
    if (s === 'dash') return [{ lean: 0.75, neck: -0.6, head: -0.1, sink: 0.8, jaw: 0.5, spread: 0.3, ...both([0.5, -0.35, -0.9], [0.2, -0.5, -0.7]), tailUp: 0.35 }, 34];
    if (s === 'grab') return [{ lean: 0.5, neck: -0.35, jaw: 0.6, sink: 0.6, ...both([0.45, -0.25, 1], [-0.25, 0.05, 1]) }, 32];
    if (s === 'carry') return [{ lean: -0.06, neck: 0.05, jaw: 0.35, sink: 0.35, spread: 0.3, ...both([0.75, 0.75, 0.15], [-0.05, 1, 0.12]) }, 17];
    if (s === 'throw') return [{ lean: 0.6, neck: -0.4, jaw: 0.8, sink: 0.4, spread: 0.4, ...both([0.3, 0.05, 1], [-0.05, -0.15, 1]) }, 32];
    if (s === 'hurt') return [{ lean: -0.42, twist: wave(40, 0.15), neck: -0.3, head: 0.25, jaw: 0.75, ...both([0.9, -0.1, 0.6], [0.6, 0.3, 0.6]) }, 30];
    if (s === 'held') return [{ lean: -0.3, twist: wave(17, 0.5), pitch: -1.35, lift: 0, jaw: 0.6 + wave(20, 0.3), tuck: 0.35 + wave(16, 0.2), ...arm('L', [0.8, wave(15, 0.8), 0.5], [0.4, wave(19), 0.6]), ...arm('R', [0.8, -wave(15, 0.8), 0.5], [0.4, -wave(19), 0.6]) }, 18];
    if (s === 'launched' || (s === 'ko' && p.y > 0.05)) return [{ lean: -0.4, pitch: -1.3, tailUp: -0.4, neck: -0.2, jaw: 0.8, tuck: 0.3, ...both([0.9, 0.4, 0.6], [0.5, 0.5, 0.8]) }, 14];
    if (s === 'down' || s === 'ko') return [{ lean: -0.15, pitch: -1.5, lift: 1, tailUp: -0.8, neck: 0.1, head: s === 'ko' ? 0.2 : 0, jaw: 0.5, headTurn: s === 'ko' ? 0.6 : 0, tuck: 0.12, ...both([1, 0.1, -0.2], [0.8, 0.5, 0.1]) }, 20];
    if (s === 'up') return [{ lean: 0.7, sink: 1.5, neck: -0.5, ...both([0.6, -0.8, 0.5], [0.1, -1, 0.2]) }, 14];
    if (s === 'sea') return [{ pitch: -1.2, ...both([0.6, 0.9, 0], [0, 1, 0]) }, 12];
    if (s === 'clash') { const k = (f.clash?.push || 0) * (p.i ? -1 : 1), z = wave(43, 0.05); return [{ lean: 0.5 + k * 0.25 + z, sink: 0.7, neck: -0.45, jaw: 0.75 + wave(31, 0.15), spread: 0.6, twist: wave(9, 0.08), ...both([0.55, 0.12 + z, 1], [0, 0.35, 1]) }, 20]; }
    if (s === 'special') {
      if (p.kind === 'magmaw') return t < 0.55 ? [{ lean: -0.45, neck: -0.45, head: -0.4, jaw: 0.25, sink: 0.5, spread: 0.6, ...both([0.9, -0.4, -0.6], [0.5, -0.7, 0.3]) }, 12] : [{ lean: 0.42 + wave(50, 0.015), neck: -0.12, head: -0.12, jaw: 1.05, sink: 0.7, spread: 0.7, ...both([0.95, -0.35, -0.45], [0.6, -0.6, 0.35]), tailUp: 0.3 }, 20];
      if (p.kind === 'voltusk') return t < 0.3 ? [{ lean: 0.5, sink: 1.6, neck: -0.3, ...both([0.5, -0.7, -0.6], [0.2, -1, -0.2]) }, 22] : t < 0.85 ? [{ lean: -0.35, neck: -0.2, jaw: 0.4, tuck: 0.75, ...both([0.5, 1, 0.1], [-0.15, 0.95, -0.3]) }, 14] : [{ lean: 0.65, tuck: 0.4, neck: -0.3, jaw: 0.9, ...both([0.3, -0.2, 1], [-0.1, -0.8, 0.6]) }, 22];
      if (p.kind === 'thornback') return t < 0.4 ? [{ lean: 0.6, sink: 1.3, neck: 0.3, ...both([0.4, -0.7, 0.7], [-0.4, -0.5, 0.6]) }, 16] : [{ lean: 1.05, neck: 0.75, head: 0.6, jaw: 0, tuck: 1, tailUp: -1.15, ...both([0.35, -0.55, 0.8], [-0.7, -0.6, -0.1]) }, 30];
      return [{ lean: -0.3 + wave(20, 0.12), neck: -0.55, head: -0.5, jaw: 0.95 + wave(40, 0.1), sink: 0.4, spread: 0.5, ...both([1, 0.0, -0.3], [0.5, -0.4, 0.6]) }, 18];
    }
    if (s === 'rest') return [{ lean: 0.5, sink: 1.1, neck: -0.35, jaw: 0.5, spread: 0.4, ...both([0.5, -0.8, 0.5], [0, -0.9, 0.5]) }, 18];
    // standing and walking
    const go = this.go, w = Math.sin(this.walk * Math.PI * 2), b = Math.sin(this.t * 1.7) * (1 - go);
    const heavy = p.kind === 'voltusk';
    return [{ lean: 0.12 + go * 0.2 + b * 0.02, twist: w * 0.26 * go, roll: Math.cos(this.walk * Math.PI * 2) * 0.07 * go, sink: 0.12 + b * 0.09 + go * 0.18, neck: -0.05 - go * 0.12, headTurn: this.look, jaw: 0.1 + b * 0.05 + go * 0.12,
      ...arm('L', [0.72, -0.85, (heavy ? 0.35 : 0.1) - w * 0.85 * go], [0.22, -0.72 + go * 0.15, 0.62 - w * 0.35 * go]), ...arm('R', [0.72, -0.85, (heavy ? 0.35 : 0.1) + w * 0.85 * go], [0.22, -0.72 + go * 0.15, 0.62 + w * 0.35 * go]) }, 15];
  }

  update(p, f, dt, mood) {
    this.t += dt; const m = this.m, B = m.bones, j = m.joints, q = f.p[1 - p.i], P = this.pose, [Q, H, U, L, A, tmp] = this.q, v = this.v;
    if (this.face === null) this.face = p.face;
    const yawRate = dt > 0 ? turn(this.face, p.face) / dt : 0; this.face = p.face;
    const speed = Math.hypot(p.vx, p.vz), grounded = p.y < 0.3 && ['free', 'carry', 'attack', 'dash', 'grab', 'rest', 'hurt', 'throw'].includes(p.state), walks = (p.state === 'free' || p.state === 'carry') && speed > 1.5;
    this.go += ((walks ? Math.min(1, speed / 14) : 0) - this.go) * Math.min(1, dt * 12);
    const seen = turn(p.face, Math.atan2(q.x - p.x, q.z - p.z)); this.look = Math.max(-0.7, Math.min(0.7, seen)) * 0.7;

    const [goal, rate] = this.target(p, f, mood), k = 1 - Math.exp(-rate * dt);
    for (const n of KEYS) { const want = goal[n] ?? REST[n]; P[n] += (want - P[n]) * k; }

    // Curled up and rolling, or thrown through the air: turn the whole body.
    const rolling = p.state === 'special' && p.kind === 'thornback' && p.st > 0.4;
    if (rolling) this.spin += dt * 13; else if (p.state === 'launched' && p.y > 2) this.spin -= dt * 2.2; else { const r = Math.round(this.spin / (Math.PI * 2)) * Math.PI * 2; this.spin += (r - this.spin) * Math.min(1, dt * 14); }
    this.ball = (this.ball || 0) + ((rolling ? 1 : 0) - (this.ball || 0)) * Math.min(1, dt * 14);
    const pivot = 3.9 - this.ball * 0.4, g = m.mesh, lay = Math.min(1, Math.max(0, -P.pitch / 1.5));
    Q.setFromAxisAngle(Y, p.face); H.setFromAxisAngle(X, P.pitch + this.spin); Q.multiply(H); g.quaternion.copy(Q);
    v[0].set(0, pivot, -0.3).applyQuaternion(Q); g.position.set(p.x, p.y + pivot - lay * P.lift * 2.3 - this.ball * 0.5, p.z).sub(v[0]);
    v[0].set(-Math.sin(p.face) * 0.3, 0, -Math.cos(p.face) * 0.3); g.position.add(v[0]);

    // body
    B.hips.position.set(j.hips[0], j.hips[1] - P.sink - Math.abs(Math.cos(this.walk * Math.PI * 2)) * 0.28 * this.go + P.tuck * 0.2, j.hips[2]);
    const hq = B.hips.quaternion.setFromAxisAngle(Y, -P.twist * 0.3); tmp.setFromAxisAngle(Z, P.roll); hq.multiply(tmp); tmp.setFromAxisAngle(X, P.lean * 0.3); hq.multiply(tmp);
    this.joint(B.spine, P.lean * 0.4, -P.twist * 0.0 + P.twist * 0.55, -P.roll * 0.8); this.joint(B.chest, P.lean * 0.4, P.twist * 0.75, -P.roll * 0.6);
    this.joint(B.neck, P.neck - P.lean * 0.45, P.headTurn * 0.5 - P.twist * 0.45, 0); this.joint(B.head, P.head - P.lean * 0.3, P.headTurn * 0.6 - P.twist * 0.45, 0);
    if (p.kind === 'voltusk') this.joint(B.jaw, -P.jaw * 0.9 + Math.sin(this.t * 2.1) * 0.08, Math.sin(this.t * 1.6) * 0.14, 0); else this.joint(B.jaw, P.jaw * 0.62, 0, 0);

    // arms
    for (const s of ['L', 'R']) {
      const x = s === 'L' ? 1 : -1;
      v[0].set(P[`a${s}x`] * x, P[`a${s}y`], P[`a${s}z`]).normalize(); v[1].set(P[`f${s}x`] * x, P[`f${s}y`], P[`f${s}z`]).normalize();
      U.setFromUnitVectors(this.rest[`arm${s}`], v[0]); L.setFromUnitVectors(this.rest[`fore${s}`], v[1]);
      B[`arm${s}`].quaternion.copy(U); B[`fore${s}`].quaternion.copy(A.copy(U).invert().multiply(L));
    }
    // legs: decide where each foot goes, then bend the knee to reach it
    const stride = 2.6 + this.go * 2.4; this.walk = (this.walk + speed * dt * (walks ? 1 : 0) / (stride * 2)) % 1;
    const s0 = Math.sin(-p.face), c0 = Math.cos(-p.face), mx = speed > 0.1 ? (p.vx * c0 + p.vz * s0) / speed : 0, mz = speed > 0.1 ? (-p.vx * s0 + p.vz * c0) / speed : 1;
    ['L', 'R'].forEach((s, n) => {
      const x = n ? -1 : 1, u = (this.walk + n * 0.5) % 1, foot = j[`foot${s}`]; let along = 0, up = 0;
      if (u < 0.5) along = 0.5 - u * 2; else { const e = (u - 0.5) * 2; along = -0.5 + e * e * (3 - 2 * e); up = Math.sin(e * Math.PI) * 1.35; }
      along *= stride * this.go; up *= this.go;
      const planted = u < 0.5; if (planted && !this.down[n] && this.go > 0.4 && grounded) this.onStep?.(p, x); this.down[n] = planted;
      const tx = foot[0] + x * P.spread * 0.7 + mx * along, ty = foot[1] + up + P.tuck * 2.3, tz = foot[2] + mz * along + P.tuck * 1.6 + (p.state === 'attack' && p.st > 0.1 ? (n === (p.step === 1 ? 0 : 1) ? 0.9 : -0.7) : 0);
      const hip = v[0].copy(m.home[`leg${s}`]).applyQuaternion(hq).add(B.hips.position), d = v[1].set(tx, ty, tz).sub(hip), a = this.len[`leg${s}`], b = this.len[`shin${s}`], r = Math.min(a + b - 0.02, Math.max(0.6, d.length()));
      d.normalize(); const ca = (a * a + r * r - b * b) / (2 * a * r), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
      const pole = v[2].set(x * 0.28, 0.1, 1).addScaledVector(d, -(x * 0.28 * d.x + 0.1 * d.y + d.z)).normalize();
      const thigh = v[3].copy(d).multiplyScalar(ca).addScaledVector(pole, sa), knee = v[4].copy(thigh).multiplyScalar(a), shin = v[5].copy(d).multiplyScalar(r).sub(knee).normalize();
      U.setFromUnitVectors(this.rest[`leg${s}`], thigh); L.setFromUnitVectors(this.rest[`shin${s}`], shin);
      B[`leg${s}`].quaternion.copy(A.copy(hq).invert().multiply(U)); B[`shin${s}`].quaternion.copy(A.copy(U).invert().multiply(L));
      tmp.setFromAxisAngle(X, u > 0.5 ? Math.sin((u - 0.5) * 2 * Math.PI) * 0.5 * this.go + P.tuck * 0.6 : P.tuck * 0.6); B[`foot${s}`].quaternion.copy(A.copy(L).invert().multiply(tmp));
    });
    // the tail trails behind turns like a rope
    for (let i = 0; i < 4; i++) {
      const pull = -yawRate * 0.035 * (i + 1) * 0.5 + Math.sin(this.t * 1.9 - i * 0.9) * 0.09 + Math.sin(this.walk * Math.PI * 2 - i * 0.8) * 0.16 * this.go - P.twist * 0.18;
      this.swayV[i] += ((Math.max(-0.7, Math.min(0.7, pull)) - this.sway[i]) * 90 - this.swayV[i] * 11) * Math.min(dt, 0.03); this.sway[i] += this.swayV[i] * Math.min(dt, 0.03);
      this.joint(B[`tail${i + 1}`], (P.tailUp * 0.5) - (i === 0 ? P.lean * 0.3 : 0) + Math.sin(this.t * 1.3 - i) * 0.03 + this.ball * (i ? -0.35 : 0), this.sway[i], 0);
    }
  }
  joint(b, x, y, z) { b.rotation.set(x, y, z, 'YXZ'); }
}
