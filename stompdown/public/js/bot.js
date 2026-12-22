/* The computer opponent. skill goes from 0 (asleep) to 1 (sharp). It only uses the same buttons you have. */
import { C } from './config.js';

export class Bot {
  constructor(i, skill = 0.5) { this.i = i; this.skill = skill; this.next = 0; this.tapAt = 0; this.x = 0; this.z = 0; this.side = 1; this.plan = 'close'; this.planT = 0; }
  update(f, dt) {
    const p = f.p[this.i], q = f.p[1 - this.i], s = this.skill;
    if (f.clash || p.state === 'held') { this.tapAt -= dt; if (this.tapAt <= 0) { this.tapAt = 1 / (3.5 + s * 4) * (0.6 + Math.random() * 0.8); f.press(this.i, 'smash'); } return; }
    this.next -= dt; this.planT -= dt; if (this.next > 0) return;
    this.next = 0.06 + (1 - s) * 0.22 * Math.random() + 0.05;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, luck = Math.random();
    if (this.planT <= 0) { this.planT = 1 + Math.random() * 1.8; this.side = Math.random() < 0.5 ? -1 : 1; const r = Math.random(); this.plan = r < 0.62 ? 'close' : r < 0.82 ? 'rock' : 'circle'; }

    // Get out of the way of whatever is about to land here.
    let gx = 0, gz = 0;
    for (const o of f.drops) { const ox = p.x - o.x, oz = p.z - o.z, od = Math.hypot(ox, oz) || 1; if (o.by !== this.i && od < o.r + 3) { gx += ox / od || 1; gz += oz / od; if (o.t < 0.3 && od < o.r + 1 && luck < s) f.press(this.i, 'dash'); } }
    const ring = f.rings.find((r) => r.by !== this.i && Math.abs(Math.hypot(p.x - r.x, p.z - r.z) - r.r) < 5), rock = f.rocks.find((r) => r.by !== this.i && Math.hypot(p.x - r.x, p.z - r.z) < 15);
    if (ring && luck < s * 0.8) f.press(this.i, 'dash');
    if (rock && luck < s * 0.55) f.press(this.i, Math.random() < 0.45 ? 'smash' : 'dash');
    if (q.state === 'special' && (q.beam || q.kind === 'thornback') && d < 40) { gx += -uz * this.side; gz += ux * this.side; if (luck < s * 0.12) f.press(this.i, 'dash'); }
    if (gx || gz) { f.steer(this.i, gx, gz); return; }

    const ready = q.safe <= 0 && !['down', 'up', 'sea', 'ko'].includes(q.state);
    if (p.meter >= 100 && ready && d < (p.kind === 'thornback' ? 24 : 36) && luck < 0.1 + s * 0.3) { f.press(this.i, 'special'); return; }
    let x = ux, z = uz;
    if (f.core && Math.hypot(f.core.x - p.x, f.core.z - p.z) < d + 20) { x = f.core.x - p.x; z = f.core.z - p.z; }
    else if (p.state === 'carry') { if (p.hold?.p || (d < 46 && luck < 0.25)) f.press(this.i, 'grab'); }
    else if (d > 13 && d < 40 && this.plan === 'rock' && ready && luck < 0.1 + s * 0.25) f.press(this.i, 'grab');
    else if (this.plan === 'circle' && d < 22 && s < 0.95) { x = -uz * this.side + ux * 0.25; z = ux * this.side + uz * 0.25; }
    if (d < 9.5 && ready && luck < 0.25 + s * 0.6) f.press(this.i, Math.random() < 0.2 && p.state !== 'attack' ? 'grab' : 'smash');
    else if (d < 12 && !ready && d < 8) { x = -ux; z = -uz; }
    else if (d > 16 && d < 26 && luck < s * 0.07) f.press(this.i, 'dash');
    if (q.state === 'attack' && q.st < 0.1 && d < 9 && Math.random() < s * 0.3) { f.steer(this.i, -uz * this.side, ux * this.side); f.press(this.i, 'dash'); return; }
    void C; f.steer(this.i, x, z);
  }
}
