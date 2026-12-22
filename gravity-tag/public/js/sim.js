/* The rules and physics of one round. No drawing and no sound in here: things that happen are
   pushed onto round.events, and main.js decides what they look and sound like. */
import { CONFIG as C } from './config.js';
import { W, H } from './arenas.js';

export const DIRS = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
const SPIKE = 32;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const touches = (p, r, box) => {
  const dx = p.x - clamp(p.x, box.x, box.x + box.w), dy = p.y - clamp(p.y, box.y, box.y + box.h);
  return dx * dx + dy * dy < r * r;
};

/* A strip of spikes as a rectangle, plus which way the points face. */
const wallStrip = (wall, a, b) => {
  if (wall === 'top') return { x: a, y: 0, w: b - a, h: SPIKE, face: 'd' };
  if (wall === 'bottom') return { x: a, y: H - SPIKE, w: b - a, h: SPIKE, face: 'u' };
  if (wall === 'left') return { x: 0, y: a, w: SPIKE, h: b - a, face: 'r' };
  return { x: W - SPIKE, y: a, w: SPIKE, h: b - a, face: 'l' };
};
const blockStrip = (b, side) => {
  if (side === 'top') return { x: b.x, y: b.y - SPIKE, w: b.w, h: SPIKE, face: 'u' };
  if (side === 'bottom') return { x: b.x, y: b.y + b.h, w: b.w, h: SPIKE, face: 'd' };
  if (side === 'left') return { x: b.x - SPIKE, y: b.y, w: SPIKE, h: b.h, face: 'l' };
  return { x: b.x + b.w, y: b.y, w: SPIKE, h: b.h, face: 'r' };
};

export class Round {
  constructor(arena, { random = Math.random, practice = false } = {}) {
    this.arena = arena;
    this.random = random;
    this.practice = practice; // practice: nobody wins, you just respawn
    this.time = 0;
    this.live = practice;     // false during the countdown
    this.winner = null;       // 0, 1 or 'draw'
    this.sudden = false;
    this.events = [];
    this.pickup = null;
    this.nextPickup = C.POWERUP_EVERY;
    this.walls = arena.spikes.map(([wall, a, b]) => ({ wall, a, b }));
    this.blocks = arena.blocks || [];
    this.bumpers = arena.bumpers || [];
    this.saws = (arena.saws || []).map((s) => ({ ...s, cx: s.x, cy: s.y }));
    this.players = [0, 1].map((i) => this.newPlayer(i));
    this.moveSaws();
    this.buildStrips();
  }

  newPlayer(i) {
    const [x, y] = this.arena.spawns[i];
    return {
      i, x, y, vx: 0, vy: 0, r: C.PLAYER_SIZE, g: 'd', pull: 1, alive: true, grounded: false,
      steerX: 0, steerY: 0, charges: C.FLING_CHARGES, dashCooldown: 0, dashTime: 0,
      flungAt: -9, before: null, hearts: C.HEARTS, shield: false, over: false, safeUntil: 0, respawn: 0,
    };
  }

  emit(type, data) { this.events.push({ type, ...data }); }

  buildStrips() {
    this.strips = this.walls.filter((s) => s.b > s.a).map((s) => wallStrip(s.wall, s.a, s.b));
    for (const b of this.blocks) for (const side of b.spikes || []) this.strips.push(blockStrip(b, side));
  }

  moveSaws() {
    for (const s of this.saws) {
      const a = this.time * s.speed;
      s.x = s.cx + Math.cos(a) * s.rx;
      s.y = s.cy + Math.sin(a) * s.ry;
    }
  }

  /* ---------- what players can do ---------- */
  steer(i, x, y) {
    const p = this.players[i], len = Math.hypot(x, y) || 1, k = len > 1 ? 1 / len : 1;
    p.steerX = x * k; p.steerY = y * k;
  }

  /* Player i changes which way gravity pulls the OTHER player. */
  fling(i, dir) {
    const me = this.players[i], rival = this.players[1 - i];
    if (!this.live || !me.alive || !rival.alive || !DIRS[dir]) return false;
    if (me.charges < 1) { this.emit('empty', { i }); return false; }
    me.charges -= 1;
    const power = me.over ? C.OVERCHARGE : 1;
    me.over = false;
    this.push(i, rival, dir, power);
    this.emit('fling', { i, to: rival.i, dir, power, x: rival.x, y: rival.y });
    return true;
  }

  push(by, p, dir, power) {
    const [dx, dy] = DIRS[dir];
    p.before = { g: p.g, pull: p.pull, vx: p.vx, vy: p.vy, dir, power };
    p.flungAt = this.time;
    p.g = dir; p.pull = power; p.grounded = false;
    // Kill speed going the other way so a throw always feels instant.
    if (p.vx * dx < 0) p.vx *= 0.25;
    if (p.vy * dy < 0) p.vy *= 0.25;
    p.vx += dx * C.FLING_KICK * power;
    p.vy += dy * C.FLING_KICK * power;
  }

  dash(i) {
    const p = this.players[i], rival = this.players[1 - i];
    if (!this.live || !p.alive || p.dashCooldown > 0) return false;
    const b = p.before;
    if (b && this.time - p.flungAt < C.BOUNCE_BACK_WINDOW && rival.alive) {
      // Bounce back: undo the throw and hit them with it instead. They can bounce it back too!
      p.g = b.g; p.pull = b.pull; p.vx = b.vx * 0.3; p.vy = b.vy * 0.3; p.before = null;
      p.dashCooldown = 0.45;
      const power = Math.min(b.power + 0.2, 2.2);
      this.push(i, rival, b.dir, power);
      this.emit('bounceback', { i, to: rival.i, dir: b.dir, power, x: p.x, y: p.y });
      return true;
    }
    let dx = p.steerX, dy = p.steerY;
    const len = Math.hypot(dx, dy);
    if (len < 0.3) { dx = -DIRS[p.g][0]; dy = -DIRS[p.g][1]; } else { dx /= len; dy /= len; }
    p.vx = dx * C.DASH_SPEED; p.vy = dy * C.DASH_SPEED;
    p.dashTime = C.DASH_TIME; p.dashCooldown = C.DASH_COOLDOWN; p.grounded = false;
    this.emit('dash', { i, x: p.x, y: p.y, dx, dy });
    return true;
  }

  /* ---------- time passes ---------- */
  step(dt) {
    this.time += dt;
    if (!this.live) { this.time = 0; return; }
    this.moveSaws();
    if (!this.practice && this.winner === null) this.suddenDeath(dt);

    for (const p of this.players) {
      if (!p.alive) {
        if (this.practice && (p.respawn -= dt) <= 0) {
          Object.assign(p, this.newPlayer(p.i), { steerX: p.steerX, steerY: p.steerY, safeUntil: this.time + 1 });
          this.emit('spawn', { i: p.i, x: p.x, y: p.y });
        }
        continue;
      }
      p.charges = Math.min(C.FLING_CHARGES, p.charges + dt / C.FLING_RECHARGE);
      p.dashCooldown = Math.max(0, p.dashCooldown - dt);
      const hit = this.move(p, dt);
      if (hit > 220) this.emit('land', { i: p.i, x: p.x, y: p.y, speed: hit, dir: p.g });
    }
    this.playersCollide();
    this.pickups(dt);

    const died = this.players.filter((p) => p.alive && this.deadly(p) && !this.saved(p));
    for (const p of died) {
      p.alive = false; p.respawn = 1.1;
      this.emit('die', { i: p.i, x: p.x, y: p.y, vx: p.vx, vy: p.vy, dir: p.g });
    }
    if (died.length && !this.practice && this.winner === null) {
      this.winner = died.length === 2 ? 'draw' : 1 - died[0].i;
    }
  }

  /* Moves one body and bounces it off solid things. Returns how hard it hit something.
     The bot also uses this to look into the future. */
  move(p, dt) {
    const [gx, gy] = DIRS[p.g];
    if (p.dashTime > 0) p.dashTime -= dt;
    else {
      p.vx += gx * C.GRAVITY * p.pull * dt;
      p.vy += gy * C.GRAVITY * p.pull * dt;
      for (const [axis, s, g] of [['vx', p.steerX, gx], ['vy', p.steerY, gy]]) {
        if (Math.abs(s) > 0.12) {
          const power = C.STEER_POWER * (s * g < 0 ? C.STEER_VS_GRAVITY : 1);
          if (p[axis] * Math.sign(s) < C.STEER_SPEED * Math.abs(s)) p[axis] += s * power * dt;
        } else if (!g) p[axis] *= Math.exp(-(p.grounded ? 9 : 1.6) * dt);
      }
    }
    const speed = Math.hypot(p.vx, p.vy), max = C.MAX_SPEED * Math.max(1, p.pull * 0.8);
    if (speed > max) { p.vx *= max / speed; p.vy *= max / speed; }
    p.x += p.vx * dt; p.y += p.vy * dt;

    p.grounded = false;
    let hit = 0;
    const solid = (nx, ny) => { // n points away from the surface
      const into = -(p.vx * nx + p.vy * ny);
      if (into > 0) {
        const bounce = into > 260 ? 1.22 : 1;
        p.vx += nx * into * bounce; p.vy += ny * into * bounce;
        hit = Math.max(hit, into);
      }
      if (nx * gx + ny * gy < -0.7) p.grounded = true;
    };
    if (p.x < p.r) { p.x = p.r; solid(1, 0); }
    if (p.x > W - p.r) { p.x = W - p.r; solid(-1, 0); }
    if (p.y < p.r) { p.y = p.r; solid(0, 1); }
    if (p.y > H - p.r) { p.y = H - p.r; solid(0, -1); }

    for (const b of this.blocks) {
      const cx = clamp(p.x, b.x, b.x + b.w), cy = clamp(p.y, b.y, b.y + b.h);
      let dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy);
      if (d >= p.r) continue;
      if (d < 0.001) { // centre is inside the block: leave by the nearest side
        const out = [[-1, 0, p.x - b.x], [1, 0, b.x + b.w - p.x], [0, -1, p.y - b.y], [0, 1, b.y + b.h - p.y]].sort((m, n) => m[2] - n[2])[0];
        p.x += out[0] * (out[2] + p.r); p.y += out[1] * (out[2] + p.r);
        solid(out[0], out[1]);
        continue;
      }
      dx /= d; dy /= d;
      p.x = cx + dx * p.r; p.y = cy + dy * p.r;
      solid(dx, dy);
    }
    for (const b of this.bumpers) {
      const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1;
      if (d >= p.r + b.r) continue;
      const nx = dx / d, ny = dy / d;
      p.x = b.x + nx * (p.r + b.r); p.y = b.y + ny * (p.r + b.r);
      const into = p.vx * nx + p.vy * ny;
      p.vx += nx * (820 - into); p.vy += ny * (820 - into);
      if (!p.ghost) this.emit('bumper', { i: p.i, x: b.x + nx * b.r, y: b.y + ny * b.r, bumper: b });
    }
    return hit;
  }

  playersCollide() {
    const [a, b] = this.players;
    if (!a.alive || !b.alive) return;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, gap = a.r + b.r - d;
    if (gap <= 0) return;
    const nx = dx / d, ny = dy / d;
    a.x -= nx * gap / 2; a.y -= ny * gap / 2;
    b.x += nx * gap / 2; b.y += ny * gap / 2;
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing <= 0) return;
    const swap = closing * 1.1 + (closing > 200 ? 160 : 0);
    a.vx -= nx * swap; a.vy -= ny * swap;
    b.vx += nx * swap; b.vy += ny * swap;
    if (closing > 200) this.emit('clash', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, speed: closing });
  }

  /* Is this body touching something that kills? The hit area is a bit smaller than it looks, to be fair. */
  deadly(p) {
    const r = p.r * 0.74;
    for (const s of this.strips) if (touches(p, r, s)) return { nx: DIRS[s.face][0], ny: DIRS[s.face][1] };
    for (const s of this.saws) {
      const d = Math.hypot(p.x - s.x, p.y - s.y);
      if (d < r + s.r) return { nx: (p.x - s.x) / (d || 1), ny: (p.y - s.y) / (d || 1) };
    }
    return null;
  }

  /* Touched something sharp. True if the player survives it. */
  saved(p) {
    if (this.time < p.safeUntil) return true;
    if (!p.shield && --p.hearts <= 0) return false;
    this.emit(p.shield ? 'shieldbreak' : 'hurt', { i: p.i, x: p.x, y: p.y, hearts: p.hearts });
    p.shield = false; p.safeUntil = this.time + C.SAFE_AFTER_HIT;
    // Bounce off it, with gravity now pulling away from it.
    const n = this.deadly(p);
    p.vx = n.nx * 620; p.vy = n.ny * 620; p.dashTime = 0; p.before = null; p.pull = 1;
    p.g = Math.abs(n.nx) > Math.abs(n.ny) ? (n.nx > 0 ? 'r' : 'l') : (n.ny > 0 ? 'd' : 'u');
    return true;
  }

  suddenDeath(dt) {
    if (this.time < C.SUDDEN_DEATH_AT) return;
    if (!this.sudden) { this.sudden = true; this.emit('sudden', {}); }
    for (const s of this.walls) {
      const end = s.wall === 'top' || s.wall === 'bottom' ? W : H;
      s.a = Math.max(0, s.a - C.SPIKE_SPREAD * dt);
      s.b = Math.min(end, s.b + C.SPIKE_SPREAD * dt);
    }
    // Hiding on a block does not work forever either.
    if (this.time > C.SUDDEN_DEATH_AT + 12 && this.blocks.some((b) => (b.spikes || []).length < 4)) {
      this.blocks = this.blocks.map((b) => ({ ...b, spikes: ['top', 'bottom', 'left', 'right'] }));
    }
    this.buildStrips();
  }

  pickups(dt) {
    if (!this.pickup) {
      if ((this.nextPickup -= dt) > 0) return;
      this.nextPickup = C.POWERUP_EVERY;
      for (let tries = 0; tries < 20; tries++) {
        const p = { x: 200 + this.random() * (W - 400), y: 150 + this.random() * (H - 300), r: 30 };
        const inBlock = this.blocks.some((b) => touches(p, 70, b));
        const inBumper = this.bumpers.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < b.r + 60);
        if (inBlock || inBumper) continue;
        this.pickup = { ...p, kind: this.random() < 0.5 ? 'shield' : 'over', born: this.time };
        this.emit('pickupspawn', this.pickup);
        return;
      }
      return;
    }
    for (const p of this.players) {
      if (!this.pickup || !p.alive || Math.hypot(p.x - this.pickup.x, p.y - this.pickup.y) > p.r + this.pickup.r) continue;
      p[this.pickup.kind] = true;
      if (this.pickup.kind === 'over') p.charges = C.FLING_CHARGES;
      this.emit('pickup', { i: p.i, kind: this.pickup.kind, x: this.pickup.x, y: this.pickup.y });
      this.pickup = null;
    }
  }

  /* ---------- crystal ball ---------- */
  /* Seconds until player i would die if nothing changed (or Infinity). Used by the bot and by scared faces. */
  timeToDeath(i, { g, steerX, steerY, look = 0.9 } = {}) {
    const p = this.players[i];
    const ghost = { ...p, ghost: true };
    if (g) { ghost.g = g; ghost.pull = 1; ghost.vx += DIRS[g][0] * C.FLING_KICK; ghost.vy += DIRS[g][1] * C.FLING_KICK; }
    if (steerX !== undefined) { ghost.steerX = steerX; ghost.steerY = steerY; }
    for (let t = 0; t < look; t += 1 / 60) {
      this.move(ghost, 1 / 60);
      if (this.deadly(ghost)) return t;
    }
    return Infinity;
  }
}
