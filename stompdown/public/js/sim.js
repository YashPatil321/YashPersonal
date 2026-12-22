/* The rules of the fight. No drawing or sound in here: it only fills this.events, which the rest of the game reacts to. */
import { C, TITANS } from './config.js';
import { City, HALF } from './city.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
export const turn = (from, to) => { let d = (to - from) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const toward = (a, b, most) => a + clamp(turn(a, b), -most, most);
/* An angle a points along (sin a, cos a) in x and z. */
const angle = (dx, dz) => Math.atan2(dx, dz);

export class Fight {
  constructor({ kinds = ['magmaw', 'voltusk'], seed = 1, practice = false } = {}) {
    this.city = new City(seed); this.practice = practice; this.events = [];
    this.t = 0; this.left = C.ROUND_TIME; this.live = practice; this.winner = null; this.storming = false;
    this.rocks = []; this.drops = []; this.rings = []; this.core = null; this.cores = [...C.CORE_TIMES]; this.clash = null; this.clashAt = 0; this.nextMeteor = 0; this.rebuild = [];
    this.p = kinds.map((kind, i) => this.spawn(i, kind));
  }
  spawn(i, kind) {
    return { i, kind, def: TITANS[kind], x: i ? 30 : -30, y: 0, z: 0, vx: 0, vy: 0, vz: 0, face: i ? -Math.PI / 2 : Math.PI / 2, hp: C.HP, meter: 0, sx: 0, sz: 0,
      state: 'free', st: 0, step: 0, struck: false, want: null, wantAt: -9, safe: 0, dashWait: 0, slow: 0, hold: null, stun: 0, slams: 0, aim: 0, shots: 0, touch: 0, mash: 0, smashed: 0, dealt: 0, best: 0, chain: 0, chainAt: 0 };
  }
  setKind(i, kind) { const p = this.p[i]; if (p.kind === kind) return; if (p.state !== 'free') this.free(p); p.kind = kind; p.def = TITANS[kind]; this.say('swap', { i }); }
  say(type, data = {}) { this.events.push({ type, ...data }); }
  foe(p) { return this.p[1 - p.i]; }

  /* ---------- what a player can do ---------- */
  steer(i, x, z) { const d = Math.hypot(x, z), k = d > 1 ? 1 / d : 1, p = this.p[i]; p.sx = x * k; p.sz = z * k; }
  press(i, what) {
    const p = this.p[i];
    if (this.clash) { this.clash.taps[i]++; this.say('tap', { i }); return; }
    if (p.state === 'held') { this.foe(p).st += 0.09; this.say('tap', { i }); return; }
    p.want = what; p.wantAt = this.t;
  }

  set(p, state) { p.state = state; p.st = 0; p.struck = false; }
  free(p) {
    if (p.hold?.p) { const q = p.hold.p; q.y = 0; this.set(q, 'free'); q.safe = 0.4; }
    p.hold = null; this.set(p, 'free');
  }
  busy(p) { return p.state !== 'free' && p.state !== 'carry'; }

  /* Aim where the stick points, and lock on to the rival if they are roughly that way. */
  lock(p, range, wide) {
    const q = this.foe(p), stick = Math.hypot(p.sx, p.sz) > 0.3, a = stick ? angle(p.sx, p.sz) : p.face, to = angle(q.x - p.x, q.z - p.z);
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (q.state !== 'ko' && d < range && Math.abs(turn(a, to)) < wide) return { a: to, d, on: true };
    return { a, d, on: false };
  }

  act(p) { // start whatever was pressed in the last moment
    if (!p.want || this.t - p.wantAt > 0.28) { p.want = null; return; }
    const w = p.want, s = p.state, combo = C.COMBO[p.step];
    const chain = s === 'attack' && p.st >= combo.next && p.step < 2;
    const take = () => { p.want = null; };
    if (w === 'dash' && p.dashWait <= 0 && (s === 'free' || s === 'carry' || (s === 'attack' && p.st > combo.hit) || s === 'grab')) {
      take(); if (s !== 'carry') p.hold = null;
      const a = Math.hypot(p.sx, p.sz) > 0.3 ? angle(p.sx, p.sz) : p.face;
      if (!p.hold) this.set(p, 'dash'); else return this.toss(p);
      p.dir = a; p.face = a; p.dashWait = C.DASH_WAIT; p.safe = C.DASH_SAFE; this.say('dash', { i: p.i, x: p.x, z: p.z, a }); return;
    }
    if (s === 'carry' && (w === 'grab' || w === 'smash')) { take(); this.toss(p); return; }
    if (w === 'smash' && (s === 'free' || chain || (s === 'dash' && p.st > 0.08))) {
      take(); const step = s === 'dash' ? 2 : chain ? p.step + 1 : 0, aim = this.lock(p, 17, 1.9);
      this.set(p, 'attack'); p.step = step; p.face = p.dir = aim.a; p.near = aim.on ? aim.d : 99; this.say('swing', { i: p.i, step }); return;
    }
    if (w === 'grab' && (s === 'free' || (s === 'attack' && p.st >= combo.next && p.step < 2))) {
      take(); const aim = this.lock(p, 14, 1.9); this.set(p, 'grab'); p.face = p.dir = aim.a; p.near = aim.on ? aim.d : 99; this.say('reach', { i: p.i }); return;
    }
    if (w === 'special' && s === 'free') { take(); if (p.meter >= 100) this.special(p); else this.say('notyet', { i: p.i }); }
  }

  /* ---------- hurting ---------- */
  hurt(q, dmg, o = {}) {
    const by = o.by == null ? null : this.p[o.by];
    if (q.state === 'ko' || q.state === 'sea' || (q.safe > 0 && !o.sure) || this.winner !== null) return false;
    const d = dmg * (by ? by.def.power : 1); q.hp -= d; q.meter = Math.min(100, q.meter + d * C.METER_HURT);
    if (by) {
      by.meter = Math.min(100, by.meter + d * (o.quiet ? 0.4 : C.METER_HIT)); by.dealt += d;
      if (this.t - by.chainAt > 1.3) by.chain = 0;
      by.chain++; by.chainAt = this.t; by.best = Math.max(by.best, by.chain);
    }
    const a = o.a ?? angle(q.x - (o.x ?? q.x), q.z - (o.z ?? q.z)), armor = q.state === 'special' && !o.sure;
    this.say('hurt', { i: q.i, by: o.by, dmg: d, x: q.x, y: q.y + 5, z: q.z, a, big: !!o.up, how: o.how, chain: by?.chain || 0 });
    if (this.practice) q.hp = Math.max(q.hp, 30);
    if (q.hp <= 0) { this.ko(q, a, o); return true; }
    if (armor) return true;
    if (o.up || o.stun) {
      if (q.hold?.p) this.free(q); else if (q.hold) { q.hold = null; this.say('drop', { i: q.i }); }
      if (q.state === 'held') { const h = this.foe(q); if (h.hold?.p === q) { h.hold = null; this.set(h, 'free'); } q.y = 0; }
    }
    if (o.up) { this.set(q, 'launched'); q.vx = Math.sin(a) * o.push; q.vz = Math.cos(a) * o.push; q.vy = o.up; q.y = Math.max(q.y, 0.3); q.slams = 0; q.slamBy = o.by; q.face = a + Math.PI; }
    else if (o.stun && q.state !== 'launched' && q.state !== 'down') { this.set(q, 'hurt'); q.stun = o.stun; q.vx = Math.sin(a) * o.push; q.vz = Math.cos(a) * o.push; q.face = a + Math.PI; }
    return true;
  }
  ko(q, a, o) {
    q.hp = 0; q.hold = null; const h = this.foe(q); if (h.hold?.p === q) h.hold = null;
    if (h.state === 'carry') this.set(h, 'free');
    this.set(q, 'ko'); q.vx = Math.sin(a) * 26; q.vz = Math.cos(a) * 26; q.vy = 24; q.y = Math.max(q.y, 0.3); q.face = a + Math.PI;
    this.winner = h.hp > 0 ? h.i : 'draw'; this.live = false; this.clash = null; this.say('ko', { i: q.i, by: o.by, x: q.x, y: 5, z: q.z, a });
  }

  /* ---------- breaking the city ---------- */
  wreck(x, y, z, r, by, force = 1, a = null, flat = false) {
    const tall = flat ? 99 : r;
    const got = this.city.break(x, z, r, (c) => { const dx = c.x - x, dz = c.z - z, dy = (c.y - y) * (r / tall); return dx * dx + dz * dz + dy * dy < r * r; });
    this.broke(got, x, y, z, by, force, a);
    this.sparkTanks(x, z, r, by);
    return got.hit.length;
  }
  broke({ hit, fell }, x, y, z, by, force, a) {
    const n = hit.length + fell.length; if (!n) return;
    if (by != null) { const p = this.p[by]; p.smashed += n; if (p.state !== 'special') p.meter = Math.min(100, p.meter + n * C.METER_CHUNK); }
    this.say('break', { hit, fell, x, y, z, by, force, a });
    if (this.practice) for (const b of new Set([...hit, ...fell].map((c) => c.b))) { const r = this.rebuild.find((o) => o.b === b); if (r) r.t = 9; else this.rebuild.push({ b, t: 9 }); }
  }
  sparkTanks(x, z, r, by) { for (const t of this.city.tanks) if (t.alive && !t.fuse && Math.hypot(t.x - x, t.z - z) < r + 1.6) { t.fuse = 0.12; t.by = by; } }
  blast(x, z, r, dmg, by, how, self = false) { // hurts anybody close, launching them outward
    for (const q of this.p) {
      if (!self && q.i === by) continue;
      const d = Math.hypot(q.x - x, q.z - z); if (d > r || q.y > 9) continue;
      this.hurt(q, dmg, { by: q.i === by ? null : by, x, z: d < 0.1 ? z - 1 : z, push: 22, up: 14, how });
    }
  }
  /* A walking monster flattens whatever it touches. */
  crush(p, r = 2.75) {
    const s = Math.sin(p.face), c = Math.cos(p.face);
    const got = this.city.break(p.x, p.z, r + 1, (k) => { const dx = Math.max(0, Math.abs(k.x - p.x) - 1.2), dz = Math.max(0, Math.abs(k.z - p.z) - 1.2); return k.y > p.y - 1.5 && k.y < p.y + 8.5 && dx * dx + dz * dz < (r - 0.95) ** 2; });
    if (got.hit.length) { this.broke(got, p.x - s * 2, p.y + 2, p.z - c * 2, p.i, 0.7, p.face); this.sparkTanks(p.x, p.z, r - 1, p.i); }
    else for (const t of this.city.tanks) if (t.alive && !t.fuse && Math.hypot(t.x - p.x, t.z - p.z) < r + 0.6) { t.fuse = 0.12; t.by = p.i; }
    return got.hit.length;
  }

  /* ---------- grabbing and throwing ---------- */
  seize(p) {
    const q = this.foe(p), d = Math.hypot(q.x - p.x, q.z - p.z), can = q.safe <= 0 && ['free', 'attack', 'hurt', 'grab', 'carry', 'down'].includes(q.state) && q.y < 2;
    if (can && d < C.GRAB_REACH && Math.abs(turn(p.face, angle(q.x - p.x, q.z - p.z))) < 1.3) {
      if (q.hold && !q.hold.p) this.say('drop', { i: q.i });
      if (q.hold?.p === p) return;
      q.hold = null; this.set(q, 'held'); p.hold = { p: q }; this.set(p, 'carry'); this.say('caught', { i: p.i, x: q.x, z: q.z }); return;
    }
    const x = p.x + Math.sin(p.face) * 4.6, z = p.z + Math.cos(p.face) * 4.6;
    const n = this.wreck(x, 3, z, 3.4, p.i, 0.5, p.face);
    p.hold = { rock: n ? 'wall' : 'road' }; this.set(p, 'carry'); this.say('rip', { i: p.i, x, z, what: p.hold.rock });
  }
  toss(p) {
    const h = p.hold; if (!h) { this.set(p, 'free'); return; }
    const q = this.foe(p), stick = Math.hypot(p.sx, p.sz) > 0.3;
    p.hold = null;
    if (h.p) {
      const a = stick ? angle(p.sx, p.sz) : p.face; p.face = a; this.set(p, 'throw'); this.say('heave', { i: p.i });
      q.x = clamp(p.x + Math.sin(a) * 3, -C.EDGE, C.EDGE); q.z = clamp(p.z + Math.cos(a) * 3, -C.EDGE, C.EDGE); q.y = 6; q.safe = 0; this.set(q, 'launched');
      this.hurt(q, C.THROW_DMG, { by: p.i, a, push: C.THROW_SPEED, up: 9, how: 'throw', sure: true }); return;
    }
    // Lead the target: aim at where the rival will be.
    const aim = this.lock(p, 90, 1.5), d = Math.max(4, aim.d), t = d / C.ROCK_SPEED;
    const a = aim.on ? angle(q.x + q.vx * t * 0.7 - p.x, q.z + q.vz * t * 0.7 - p.z) : aim.a, range = aim.on ? d : 32;
    p.face = a; this.set(p, 'throw'); this.say('heave', { i: p.i });
    this.rocks.push({ x: p.x + Math.sin(a) * 3, y: 8, z: p.z + Math.cos(a) * 3, a, v: C.ROCK_SPEED, vy: this.arc(range, 8), by: p.i, what: h.rock, spin: 0, life: 0, id: this.rockId = (this.rockId || 0) + 1 });
  }
  arc(d, y) { const t = d / C.ROCK_SPEED; return clamp((3.2 - y + 20 * t * t) / t, -40, 26); } // rocks fall at 40
  stepRocks(dt) {
    for (const r of this.rocks) {
      r.life += dt; r.vy -= 40 * dt; r.x += Math.sin(r.a) * r.v * dt; r.z += Math.cos(r.a) * r.v * dt; r.y += r.vy * dt;
      const q = this.p[1 - r.by], d = Math.hypot(q.x - r.x, q.z - r.z);
      // Swinging at a rock at the right moment knocks it straight back.
      if (q.state === 'attack' && q.st < 0.3 && d < 8.5 && r.y < 11) {
        const back = this.p[r.by]; r.by = q.i; r.a = q.face = angle(back.x - r.x, back.z - r.z); r.v = C.ROCK_SPEED * 1.3; r.y = Math.max(r.y, 4); r.vy = this.arc(Math.hypot(back.x - r.x, back.z - r.z) / 1.3, r.y); r.back = (r.back || 0) + 1;
        q.meter = Math.min(100, q.meter + 12); q.struck = true; this.say('return', { i: q.i, x: r.x, y: r.y, z: r.z, a: r.a }); continue;
      }
      let boom = r.y < 1 || r.life > 3;
      if (d < 4.3 && r.y < q.y + 10 && q.safe <= 0 && q.state !== 'ko' && q.state !== 'sea' && q.state !== 'held') boom = true;
      if (!boom && Math.abs(r.x) < HALF && Math.abs(r.z) < HALF) { // smash through small stuff, burst on big buildings
        const n = this.wreck(r.x, r.y, r.z, 2.6, r.by, 1.2, r.a); if (n) { r.v *= 0.93; r.holes = (r.holes || 0) + n; if (r.holes > 16) boom = true; }
      }
      if (boom) {
        r.dead = true; const sea = Math.max(Math.abs(r.x), Math.abs(r.z)) > HALF; this.say('burst', { x: r.x, y: Math.max(1, r.y), z: r.z, a: r.a, sea });
        if (d < C.ROCK_R + 1.2 && r.y < q.y + 11) this.hurt(q, C.ROCK_DMG + (r.back || 0) * 5, { by: r.by, a: r.a, push: 25, up: 12, how: 'rock' });
        this.wreck(r.x, Math.max(1.5, r.y), r.z, C.ROCK_R, r.by, 1.4, r.a);
      }
    }
    this.rocks = this.rocks.filter((r) => !r.dead);
  }

  /* ---------- specials ---------- */
  special(p) {
    p.meter = 0; const q = this.foe(p), to = this.lock(p, 80, 3.2); this.set(p, 'special'); p.face = to.a; p.shots = 0; p.touch = 0; p.vx = p.vz = 0;
    this.say('special', { i: p.i, kind: p.kind, x: p.x, z: p.z });
    if (p.kind === 'voltusk') { const d = Math.min(38, Math.max(6, to.d)); p.from = { x: p.x, z: p.z }; p.to = { x: p.x + Math.sin(to.a) * d, z: p.z + Math.cos(to.a) * d }; }
    if (p.kind === 'thornback') p.dir = to.a;
    void q;
  }
  stepSpecial(p, dt) {
    const q = this.foe(p), t = p.st, was = t - dt, stick = Math.hypot(p.sx, p.sz) > 0.3;
    if (p.kind === 'magmaw') {
      if (t < 0.55) { p.face = toward(p.face, angle(q.x - p.x, q.z - p.z), 3 * dt); return; }
      if (was < 0.55) this.say('beam', { i: p.i, on: true });
      p.face = toward(p.face, stick ? angle(p.sx, p.sz) : angle(q.x - p.x, q.z - p.z), 1.25 * dt);
      const len = p.beam = Math.min(46, (t - 0.55) * 150), s = Math.sin(p.face), c = Math.cos(p.face);
      p.touch -= dt;
      if (p.touch <= 0) {
        p.touch = 0.09;
        for (let d = 6; d < len; d += 3.4) this.wreck(p.x + s * d, 3.4, p.z + c * d, 3.1, p.i, 0.9, p.face);
        const dx = q.x - p.x, dz = q.z - p.z, along = dx * s + dz * c, off = Math.abs(dx * c - dz * s);
        if (along > 0 && along < len + 2 && off < 4 && q.y < 9 && this.hurt(q, 2.35, { by: p.i, a: p.face, quiet: true, how: 'beam' })) { q.vx += s * 7; q.vz += c * 7; q.slow = 0.15; }
      }
      if (t > 2.15) { this.say('beam', { i: p.i, on: false }); p.beam = 0; this.set(p, 'rest'); }
    }
    if (p.kind === 'voltusk') {
      const up = 0.3, air = 0.85;
      if (t < up) return;
      const k = Math.min(1, (t - up) / air);
      if (was < up) this.say('leap', { i: p.i, x: p.x, z: p.z });
      if (k < 0.72) { // steer the landing a little
        const want = stick ? { x: p.to.x + p.sx * 34 * dt, z: p.to.z + p.sz * 34 * dt } : { x: p.to.x + clamp(q.x - p.to.x, -30 * dt, 30 * dt), z: p.to.z + clamp(q.z - p.to.z, -30 * dt, 30 * dt) };
        p.to.x = clamp(want.x, -C.EDGE, C.EDGE); p.to.z = clamp(want.z, -C.EDGE, C.EDGE);
      }
      p.x = p.from.x + (p.to.x - p.from.x) * k; p.z = p.from.z + (p.to.z - p.from.z) * k; p.y = 92 * k * (1 - k); p.safe = Math.max(p.safe, 0.05);
      if (k >= 1) {
        p.y = 0; this.say('thunder', { i: p.i, x: p.x, z: p.z }); this.wreck(p.x, 2, p.z, 9.5, p.i, 1.8, null, true);
        if (Math.hypot(q.x - p.x, q.z - p.z) < 7.5) this.hurt(q, 25, { by: p.i, x: p.x, z: p.z, push: 30, up: 20, how: 'thunder' });
        this.rings.push({ x: p.x, z: p.z, r: 7, by: p.i, hit: false }); this.set(p, 'rest');
      }
    }
    if (p.kind === 'thornback') {
      if (t < 0.4) return;
      if (was < 0.4) this.say('roll', { i: p.i, on: true });
      const want = stick ? angle(p.sx, p.sz) : angle(q.x - p.x, q.z - p.z); p.dir = toward(p.dir, want, (stick ? 3.4 : 1.7) * dt); p.face = p.dir;
      const v = Math.min(39, 12 + (t - 0.4) * 60); p.x += Math.sin(p.dir) * v * dt; p.z += Math.cos(p.dir) * v * dt;
      if (Math.abs(p.x) > C.EDGE) { p.x = clamp(p.x, -C.EDGE, C.EDGE); p.dir = -p.dir; this.say('bonk', { i: p.i, x: p.x, z: p.z }); }
      if (Math.abs(p.z) > C.EDGE) { p.z = clamp(p.z, -C.EDGE, C.EDGE); p.dir = Math.PI - p.dir; this.say('bonk', { i: p.i, x: p.x, z: p.z }); }
      this.crush(p, 3.7); p.touch -= dt;
      if (p.touch <= 0 && Math.hypot(q.x - p.x, q.z - p.z) < 6 && q.y < 7 && this.hurt(q, 9.5, { by: p.i, a: p.dir + (p.touch < -9 ? 0 : 0.25), push: 27, up: 17, how: 'roll' })) p.touch = 0.75;
      if (t > 3.0) { this.say('roll', { i: p.i, on: false }); this.set(p, 'rest'); }
    }
    if (p.kind === 'brinefang') {
      p.face = toward(p.face, angle(q.x - p.x, q.z - p.z), 4 * dt);
      while (p.shots < 6 && t > 0.4 + p.shots * 0.15) {
        const n = p.shots++, lead = 0.6, mess = n % 2 ? 5 : 1.5, a = n * 2.4;
        this.drops.push({ kind: 'tide', x: clamp(q.x + q.vx * lead + Math.sin(a) * mess, -C.EDGE, C.EDGE), z: clamp(q.z + q.vz * lead + Math.cos(a) * mess, -C.EDGE, C.EDGE), t: 0.85, full: 0.85, r: 6.6, dmg: 15, by: p.i, fx: p.x, fz: p.z, id: this.dropId = (this.dropId || 0) + 1 });
        this.say('spit', { i: p.i });
      }
      if (t > 1.5) this.set(p, 'rest');
    }
  }
  stepDrops(dt) {
    for (const d of this.drops) {
      d.t -= dt;
      if (d.kind === 'tide' && d.t > 0.35) { const q = this.p[1 - d.by]; d.x += clamp(q.x - d.x, -6 * dt, 6 * dt); d.z += clamp(q.z - d.z, -6 * dt, 6 * dt); }
      if (d.t > 0) continue;
      d.dead = true; this.say(d.kind === 'tide' ? 'splashdown' : 'meteor', { x: d.x, z: d.z, r: d.r, by: d.by });
      this.wreck(d.x, 1, d.z, d.r, d.by, 1.5, null, true); this.blast(d.x, d.z, d.r, d.dmg, d.by, d.kind, d.by == null);
    }
    this.drops = this.drops.filter((d) => !d.dead);
    for (const r of this.rings) {
      r.r += 40 * dt; const q = this.p[1 - r.by], d = Math.hypot(q.x - r.x, q.z - r.z);
      if (!r.hit && q.safe <= 0 && q.y < 2 && Math.abs(d - r.r) < 2.4) r.hit = this.hurt(q, 15, { by: r.by, x: r.x, z: r.z, push: 18, up: 13, how: 'ring' });
    }
    this.rings = this.rings.filter((r) => r.r < 30);
  }

  /* ---------- one monster, one tick ---------- */
  stepTitan(p, dt) {
    p.st += dt; p.safe = Math.max(0, p.safe - dt); p.dashWait = Math.max(0, p.dashWait - dt); p.slow = Math.max(0, p.slow - dt);
    const q = this.foe(p), stick = Math.hypot(p.sx, p.sz);
    if (this.live) this.act(p); else p.want = null;
    let tx = 0, tz = 0, grip = C.ACCEL, moves = false;
    switch (p.state) {
      case 'free': case 'carry': {
        moves = true; let v = this.live ? C.SPEED * p.def.speed * (p.slow > 0 ? C.CRUSH_SPEED : 1) : 0;
        if (p.state === 'carry') { v *= p.hold?.p ? 0.62 : 0.82; if (!p.hold) { this.set(p, 'free'); break; } }
        tx = p.sx * v; tz = p.sz * v; if (stick > 0.15 && this.live) p.face = toward(p.face, angle(p.sx, p.sz), 13 * dt);
        if (p.hold?.p && p.st > C.HOLD_TIME) { this.say('slip', { i: p.i, x: q.x, z: q.z }); this.free(p); q.safe = 0.5; this.set(p, 'hurt'); p.stun = 0.35; }
        break;
      }
      case 'dash': tx = Math.sin(p.dir) * C.DASH_SPEED; tz = Math.cos(p.dir) * C.DASH_SPEED; grip = 900; if (p.st > C.DASH_TIME) this.set(p, 'free'); break;
      case 'attack': {
        const m = C.COMBO[p.step];
        if (p.st < m.hit && p.near > 5.4) { tx = Math.sin(p.dir) * m.lunge; tz = Math.cos(p.dir) * m.lunge; grip = 500; }
        if (!p.struck && p.st >= m.hit) this.strike(p, m);
        if (p.state === 'attack' && p.st > m.end) this.set(p, 'free'); break;
      }
      case 'grab': if (p.st < 0.16 && p.near > 6) { tx = Math.sin(p.dir) * 24; tz = Math.cos(p.dir) * 24; grip = 600; } if (p.st >= 0.17) this.seize(p); break;
      case 'throw': if (p.st > 0.36) this.set(p, 'free'); break;
      case 'special': this.stepSpecial(p, dt); break;
      case 'rest': if (p.st > 0.32) this.set(p, 'free'); break;
      case 'hurt': grip = 45; if (p.st > p.stun) this.set(p, 'free'); break;
      case 'held': { const h = this.foe(p); p.x = h.x + Math.sin(h.face) * 1.2; p.z = h.z + Math.cos(h.face) * 1.2; p.y = Math.min(8.2, p.st * 50); p.vx = p.vz = 0; p.face = h.face + Math.PI / 2; return; }
      case 'launched': case 'ko': grip = p.y > 0 ? 0 : 70; break;
      case 'down': grip = 60; if (p.st > 0.42) { this.set(p, 'up'); p.safe = 0.75; } break;
      case 'up': if (p.st > 0.28) this.set(p, 'free'); break;
      case 'sea': {
        p.vx = p.vz = 0; if (p.st < 1.0) { p.y = -14; return; }
        if (!p.back) { p.back = true; p.x = clamp(p.x, -HALF, HALF); p.z = clamp(p.z, -HALF, HALF); const a = angle(-p.x, -p.z); p.vx = Math.sin(a) * 30; p.vz = Math.cos(a) * 30; p.vy = 30; p.y = -3; p.safe = 1.7; p.face = a; this.set(p, 'launched'); p.home = true; this.say('surface', { i: p.i, x: p.x, z: p.z }); } return;
      }
    }
    const dvx = tx - p.vx, dvz = tz - p.vz, dv = Math.hypot(dvx, dvz), most = grip * dt;
    if (dv > most) { p.vx += dvx / dv * most; p.vz += dvz / dv * most; } else { p.vx = tx; p.vz = tz; }
    if (p.state === 'special' && p.kind !== 'magmaw' && p.kind !== 'brinefang') p.vx = p.vz = 0;
    p.x += p.vx * dt; p.z += p.vz * dt;

    if (p.y > 0 || p.vy > 0) {
      if (p.state === 'launched' || p.state === 'ko') {
        p.vy -= C.GRAVITY * dt; p.y += p.vy * dt;
        const n = this.crush(p); // flying through a building hurts and slows you down
        if (n) { p.vx *= 1 - Math.min(0.3, n * 0.035); p.vz *= 1 - Math.min(0.3, n * 0.035);
          if (p.state === 'launched' && p.slams < C.SLAM_MAX && !p.home && this.t - (p.slamAt || 0) > 0.09) { p.slamAt = this.t; p.slams += C.SLAM_DMG; this.slam(p); } }
        if (p.y <= 0 && !(p.home && p.vy > 0)) {
          const out = Math.max(Math.abs(p.x), Math.abs(p.z)) > HALF - 1.5;
          if (out && p.state === 'launched' && !p.home) { this.sea(p); return; }
          p.y = 0; this.say('land', { i: p.i, x: p.x, z: p.z, v: -p.vy }); p.vy = 0; p.back = false;
          if (p.state === 'launched') { if (p.home) { p.home = false; this.set(p, 'free'); } else this.set(p, 'down'); }
        }
      } else if (p.state !== 'special') { p.y = 0; p.vy = 0; }
    }
    if (p.state !== 'launched' && p.state !== 'ko' && p.state !== 'sea') { p.x = clamp(p.x, -C.EDGE, C.EDGE); p.z = clamp(p.z, -C.EDGE, C.EDGE); }
    if (p.state === 'ko') { p.x = clamp(p.x, -HALF + 2, HALF - 2); p.z = clamp(p.z, -HALF + 2, HALF - 2); }
    if (p.y <= 0.5 && p.state !== 'special' && this.crush(p) && (moves || p.state === 'attack')) p.slow = 0.13;
  }
  slam(p) { this.hurtQuiet(p, C.SLAM_DMG, p.slamBy); this.say('slam', { i: p.i, x: p.x, y: p.y + 4, z: p.z }); }
  hurtQuiet(q, d, by) { // damage without a new stagger
    if (this.winner !== null) return;
    q.hp -= d; if (by != null) { this.p[by].dealt += d; this.p[by].meter = Math.min(100, this.p[by].meter + d); }
    if (this.practice) q.hp = Math.max(q.hp, 30);
    if (q.hp <= 0) this.ko(q, angle(q.vx, q.vz), { by });
  }
  sea(p) { this.say('sea', { i: p.i, x: p.x, z: p.z }); this.set(p, 'sea'); p.back = false; p.y = -14; p.vy = 0; this.hurtQuiet(p, C.SEA_DMG, p.slamBy); }

  strike(p, m) {
    p.struck = true; const q = this.foe(p), s = Math.sin(p.face), c = Math.cos(p.face), x = p.x + s * m.reach, z = p.z + c * m.reach;
    this.say('strike', { i: p.i, step: p.step, x, z });
    const d = Math.hypot(q.x - x, q.z - z), near = d < m.r + C.RADIUS && q.y < 7;
    // Both swinging at the same moment? That is a clash.
    if (near && q.state === 'attack' && this.t > this.clashAt && this.live && !this.practice) {
      const qm = C.COMBO[q.step], gap = Math.abs(q.st - qm.hit);
      if (gap < C.CLASH_WINDOW && Math.abs(turn(q.face, angle(p.x - q.x, p.z - q.z))) < 1.2) { this.startClash(p, q); return; }
    }
    this.wreck(p.x + s * (m.reach + 0.6), 3.4, p.z + c * (m.reach + 0.6), m.r - 0.7 + (p.step === 2 ? 1 : 0), p.i, 1 + p.step * 0.35, p.face);
    if (near) this.hurt(q, m.dmg, { by: p.i, a: p.face, push: m.push, up: m.up, stun: m.stun, how: 'smash' });
  }
  startClash(p, q) {
    const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, a = angle(q.x - p.x, q.z - p.z);
    for (const [o, k] of [[p, -1], [q, 1]]) { o.hold = null; this.set(o, 'clash'); o.x = mx + Math.sin(a) * 3.1 * k; o.z = mz + Math.cos(a) * 3.1 * k; o.face = k < 0 ? a : a + Math.PI; o.vx = o.vz = 0; }
    this.clash = { t: 0, taps: [0, 0], push: 0, x: mx, z: mz }; this.say('clash', { x: mx, z: mz });
  }
  stepClash(dt) {
    const k = this.clash; k.t += dt; k.push += (clamp((k.taps[0] - k.taps[1]) / 6, -1, 1) - k.push) * Math.min(1, dt * 10);
    if (k.t < C.CLASH_TIME && Math.abs(k.taps[0] - k.taps[1]) < 8) return;
    const d = k.taps[0] - k.taps[1], w = d === 0 ? (this.city.rnd() < 0.5 ? 0 : 1) : d > 0 ? 0 : 1, p = this.p[w], q = this.p[1 - w];
    this.clash = null; this.clashAt = this.t + C.CLASH_WAIT; this.set(p, 'rest'); this.set(q, 'free'); this.say('clashwon', { i: w, x: k.x, z: k.z });
    this.wreck(k.x + Math.sin(p.face) * 4, 2, k.z + Math.cos(p.face) * 4, 7, w, 1.6, null, true);
    this.hurt(q, C.CLASH_DMG, { by: w, a: p.face, push: 38, up: 17, how: 'clash', sure: true });
  }

  step(dt) {
    this.t += dt;
    if (this.clash) { this.stepClash(dt); return; }
    for (const p of this.p) this.stepTitan(p, dt);
    // Keep the two from standing inside each other.
    const [a, b] = this.p, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01, over = C.RADIUS * 2.05 - d;
    if (over > 0 && a.y < 3 && b.y < 3 && ![a, b].some((p) => ['held', 'dash', 'ko', 'sea', 'down'].includes(p.state))) { const k = over / d / 2; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
    this.stepRocks(dt); this.stepDrops(dt);
    for (const t of this.city.tanks) if (t.fuse > 0 && t.alive && (t.fuse -= dt) <= 0) { t.alive = false; this.say('boom', { x: t.x, z: t.z, n: this.city.tanks.indexOf(t) }); this.wreck(t.x, 2, t.z, C.TANK_R, t.by, 2); this.blast(t.x, t.z, C.TANK_HURT_R, C.TANK_DMG, t.by, 'tank', true); if (this.practice) this.rebuild.push({ tank: t, t: 9 }); }
    if (this.practice) this.regrow(dt);
    if (!this.live || this.practice) return;

    this.left -= dt; const gone = C.ROUND_TIME - this.left;
    if (this.cores.length && gone > this.cores[0]) { this.cores.shift(); const s = this.city.rnd() < 0.5 ? -1 : 1; this.core = { x: 0, z: s * (18 + this.city.rnd() * 14), t: 0 }; this.say('core', this.core); }
    if (this.core) { this.core.t += dt; const g = this.p.filter((p) => p.y < 6 && p.state !== 'held' && Math.hypot(p.x - this.core.x, p.z - this.core.z) < 5.2).sort((m, n) => Math.hypot(m.x - this.core.x, m.z - this.core.z) - Math.hypot(n.x - this.core.x, n.z - this.core.z))[0]; if (g) { g.meter = 100; this.say('gotcore', { i: g.i, x: this.core.x, z: this.core.z }); this.core = null; } }
    if (this.left < C.STORM_AT) {
      if (!this.storming) { this.storming = true; this.say('storm'); this.nextMeteor = 1; }
      this.nextMeteor -= dt;
      if (this.nextMeteor <= 0) {
        this.nextMeteor = 0.45 + this.left * 0.03; const q = this.p[Math.floor(this.city.rnd() * 2)], near = this.city.rnd() < 0.45, spot = () => (this.city.rnd() * 2 - 1);
        this.drops.push({ kind: 'meteor', x: clamp(near ? q.x + spot() * 8 : spot() * 48, -C.EDGE, C.EDGE), z: clamp(near ? q.z + spot() * 8 : spot() * 48, -C.EDGE, C.EDGE), t: 1.35, full: 1.35, r: C.METEOR_R, dmg: C.METEOR_DMG, by: null, id: this.dropId = (this.dropId || 0) + 1 });
      }
    }
    if (this.left <= 0) { this.left = 0; this.live = false; const [m, n] = this.p; this.winner = Math.abs(m.hp - n.hp) < 1 ? 'draw' : m.hp > n.hp ? 0 : 1; this.say('time'); for (const p of this.p) if (p.state === 'carry') this.free(p); }
  }
  regrow(dt) {
    for (const r of this.rebuild) {
      if ((r.t -= dt) > 0) continue;
      const o = r.b || r.tank; if (this.p.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < (r.b ? r.b.r : 2) + 6)) { r.t = 1; continue; }
      r.done = true; if (r.tank) { r.tank.alive = true; r.tank.fuse = 0; this.say('tankback', { n: this.city.tanks.indexOf(r.tank) }); } else this.say('regrow', { list: this.city.restore(r.b) });
    }
    this.rebuild = this.rebuild.filter((r) => !r.done);
    for (const p of this.p) if (this.t - p.chainAt > 3 && p.hp < C.HP) p.hp = Math.min(C.HP, p.hp + 20 * dt);
  }
}
