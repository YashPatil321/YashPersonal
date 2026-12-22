/* A computer player. It uses exactly the same three moves you have: steer, fling, dash.
   skill goes from 0 (sleepy) to 1 (scary). */
import { DIRS } from './sim.js';

export class Bot {
  constructor(i, skill = 0.55) { this.i = i; this.skill = skill; this.think = 0.3; this.dodge = null; this.seen = -9; }

  update(round, dt) {
    if ((this.think -= dt) > 0) return;
    this.think = 0.07 + (1 - this.skill) * 0.16 * (0.5 + Math.random());
    const me = round.players[this.i], rival = round.players[1 - this.i];
    if (!me.alive || !round.live) return;

    // 1. Just got thrown? Sometimes bounce it back.
    if (me.flungAt !== this.seen) {
      this.seen = me.flungAt;
      if (round.time - me.flungAt < 0.3 && Math.random() < this.skill * 0.35 && round.dash(this.i)) return;
    }

    // 2. Stay alive: try a few directions and pick the one that lives longest.
    let best = [0, 0], bestScore = -1;
    for (const [x, y] of [[me.steerX, me.steerY], [0, 0], ...Object.values(DIRS)]) {
      const t = Math.min(1.2, round.timeToDeath(this.i, { steerX: x, steerY: y, look: 1.1 }));
      const toPickup = round.pickup ? (Math.sign(round.pickup.x - me.x) * x + Math.sign(round.pickup.y - me.y) * y) * 0.05 : 0;
      const score = t + toPickup + Math.random() * 0.08;
      if (score > bestScore) { bestScore = score; best = [x, y]; }
    }
    round.steer(this.i, ...best);
    if (bestScore < 0.35 && Math.random() < this.skill) {
      const [gx, gy] = DIRS[me.g];
      round.steer(this.i, -gx || best[0], -gy || best[1]);
      round.dash(this.i);
    }

    // 3. Attack: throw the rival somewhere sharp.
    if (!rival.alive || me.charges < 1) return;
    let dir = null, soonest = 0.75;
    for (const d of Object.keys(DIRS)) {
      if (d === rival.g) continue;
      const t = round.timeToDeath(1 - this.i, { g: d, look: 0.8 });
      if (t < soonest) { soonest = t; dir = d; }
    }
    if (dir && Math.random() < 0.25 + this.skill * 0.6) round.fling(this.i, dir);
    else if (me.charges > 2.9 && Math.random() < 0.12) round.fling(this.i, 'udlr'[Math.floor(Math.random() * 4)]);
  }
}
