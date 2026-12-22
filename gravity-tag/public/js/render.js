/* Draws everything on the big screen. It only looks at the round, it never changes it. */
import { CONFIG as C, COLORS } from './config.js';
import { W, H } from './arenas.js';
import { DIRS } from './sim.js';

export const STAGE_W = 1600, STAGE_H = 900;
const OX = (STAGE_W - W) / 2, OY = 122; // where the arena sits on the stage
const TAU = Math.PI * 2;
const FONT = '"Unbounded", system-ui, sans-serif';
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function sprite(size, paint) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  paint(c.getContext('2d'), size); return c;
}
const glowSprite = (color) => sprite(128, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, color); r.addColorStop(0.35, color + '66'); r.addColorStop(1, color + '00');
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d', { alpha: false });
    this.bloom = [4, 12].map((k) => ({ k, c: document.createElement('canvas') }));
    this.glow = {};
    this.time = 0;
    this.view = { x: STAGE_W / 2, y: STAGE_H / 2, zoom: 1 };
    this.lobby = 1;
    this.reset();
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  reset() {
    this.bits = []; this.rings = []; this.words = []; this.splats = []; this.streaks = [];
    this.shakeAmount = 0; this.flashAmount = 0; this.flashColor = '#fff';
    this.focus = null; this.banner = null;
    this.looks = [0, 1].map(() => ({ trail: [], squash: 0, squashV: 0, angle: 0, lookX: 0, lookY: 0, blink: rand(1, 4), fear: 0, flung: 0 }));
    this.rain = [0, 1].map(() => ({ vx: 0, vy: 0, drops: Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * H, z: rand(0.3, 1) })) }));
    this.cols = 25; this.rows = 13;
    this.grid = Array.from({ length: this.cols * this.rows }, () => ({ x: 0, y: 0, vx: 0, vy: 0 }));
  }

  resize() {
    const s = Math.min(devicePixelRatio || 1, 1920 / innerWidth, 2);
    this.canvas.width = Math.round(innerWidth * s); this.canvas.height = Math.round(innerHeight * s);
    for (const b of this.bloom) { b.c.width = Math.ceil(this.canvas.width / b.k); b.c.height = Math.ceil(this.canvas.height / b.k); }
    this.backdrop = null;
  }

  /* ---------- effects other files can ask for ---------- */
  shake(n) { if (this.practice) n *= 0.4; this.shakeAmount = Math.min(46, this.shakeAmount + n * (calm ? 0.2 : 1)); }
  flash(color, n = 0.3) { if (this.practice) n *= 0.15; this.flashColor = color; this.flashAmount = n * (calm ? 0.3 : 1); }
  say(text, color = '#fff', life = 1, size = 150) { this.banner = { text, color, life, age: 0, size }; }
  word(text, x, y, color, size = 40) {
    this.words.push({ text, x: Math.max(130, Math.min(W - 130, x)), y: Math.max(80, Math.min(H - 60, y - 50)), color, size, age: 0 });
  }
  ring(x, y, color, size = 200, width = 14, life = 0.5) { this.rings.push({ x, y, color, size, width, life, age: 0 }); }
  burst(x, y, color, n, speed, { spread = Math.PI, angle = 0, size = 7, life = 0.7, gravity = 0 } = {}) {
    for (let i = 0; i < n && this.bits.length < 900; i++) {
      const a = angle + rand(-spread, spread), v = speed * rand(0.2, 1);
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, size: size * rand(0.4, 1), life: life * rand(0.5, 1), age: 0, gravity });
    }
  }
  /* Punch the background grid. */
  ripple(x, y, power, dx = 0, dy = 0) {
    for (let i = 0; i < this.grid.length; i++) {
      const gx = (i % this.cols) * (W / (this.cols - 1)), gy = Math.floor(i / this.cols) * (H / (this.rows - 1));
      const ex = gx - x, ey = gy - y, d = Math.hypot(ex, ey) + 30, k = power * Math.exp(-d / 190);
      this.grid[i].vx += (dx || ex / d) * k; this.grid[i].vy += (dy || ey / d) * k;
    }
  }

  /* Turn game events into fireworks. */
  react(e) {
    const col = COLORS.players[e.i], rivalCol = COLORS.players[1 - e.i], D = DIRS[e.dir];
    if (e.type === 'fling' || e.type === 'bounceback') {
      const a = Math.atan2(D[1], D[0]), big = e.power > 1.5 || e.type === 'bounceback';
      const t = this.looks[e.to]; t.flung = 1;
      this.streaks.push({ dir: e.dir, color: col, age: 0, life: 0.4, big });
      this.shake(big ? 16 : 7);
      if (e.type === 'bounceback') {
        this.word('DENIED!', e.x, e.y, col, 58); this.ring(e.x, e.y, '#ffffff', 300, 20, 0.45);
        this.burst(e.x, e.y, '#ffffff', 26, 900, { size: 8 }); this.ripple(e.x, e.y, 1500);
      } else {
        this.ring(e.x, e.y, col, big ? 260 : 150, big ? 20 : 10, 0.35);
        this.burst(e.x, e.y, col, big ? 40 : 18, big ? 1100 : 700, { angle: a + Math.PI, spread: 0.7 });
        this.ripple(e.x, e.y, big ? 1500 : 800, D[0], D[1]);
        if (big) this.word('MEGA THROW', e.x, e.y, COLORS.over, 46);
      }
    }
    if (e.type === 'dash') { this.burst(e.x, e.y, col, 18, 600, { angle: Math.atan2(-e.dy, -e.dx), spread: 0.5 }); this.ripple(e.x, e.y, 350); }
    if (e.type === 'land') {
      const k = Math.min(1, e.speed / 900); this.looks[e.i].squashV -= 14 * k; this.shake(6 * k);
      this.burst(e.x + D[0] * 30, e.y + D[1] * 30, col, 10 * k, 420, { angle: Math.atan2(-D[1], -D[0]), spread: 1.4, size: 5, life: 0.4 });
      this.ripple(e.x, e.y, 320 * k, D[0], D[1]);
    }
    if (e.type === 'clash') { this.word('BONK', e.x, e.y, '#ffffff', 40); this.ring(e.x, e.y, '#ffffff', 170, 12, 0.3); this.burst(e.x, e.y, '#ffffff', 16, 600); this.shake(12); this.ripple(e.x, e.y, 800); }
    if (e.type === 'bumper') { e.bumper.hit = this.time; this.burst(e.x, e.y, '#c9d2ff', 10, 500); this.shake(5); this.ripple(e.x, e.y, 500); }
    if (e.type === 'hurt') {
      this.word(e.hearts === 1 ? 'LAST HEART!' : 'OUCH!', e.x, e.y, COLORS.danger, 52); this.flash(COLORS.danger, 0.26); this.shake(24);
      this.burst(e.x, e.y, col, 40, 900, { size: 10 }); this.ring(e.x, e.y, COLORS.danger, 280, 18); this.ripple(e.x, e.y, 1400); this.splat(e, col, 0.6);
    }
    if (e.type === 'shieldbreak') { this.word('SAVED', e.x, e.y, COLORS.shield, 46); this.ring(e.x, e.y, COLORS.shield, 260, 16); this.burst(e.x, e.y, COLORS.shield, 34, 800); this.shake(12); this.ripple(e.x, e.y, 900); }
    if (e.type === 'die') {
      this.flash('#ffffff', 0.5); this.shake(46); this.ripple(e.x, e.y, 3600);
      for (const [s, w, l] of [[620, 34, 0.9], [420, 20, 0.7], [240, 12, 0.5]]) this.ring(e.x, e.y, s === 420 ? '#ffffff' : col, s, w, l);
      this.burst(e.x, e.y, col, 130, 1500, { size: 15, life: 1.6, gravity: 500 }); this.burst(e.x, e.y, '#ffffff', 40, 1900, { size: 7, life: 0.8 });
      this.splat(e, col, 1.3); this.looks[e.i].trail = [];
    }
    if (e.type === 'pickupspawn') this.ring(e.x, e.y, COLORS[e.kind], 120, 8, 0.5);
    if (e.type === 'pickup') { this.word(e.kind === 'over' ? 'OVERCHARGED' : 'SHIELD', e.x, e.y, COLORS[e.kind], 38); this.burst(e.x, e.y, COLORS[e.kind], 30, 600); this.ring(e.x, e.y, COLORS[e.kind], 180, 12); }
    if (e.type === 'spawn') { this.ring(e.x, e.y, col, 130, 10); this.looks[e.i].trail = []; }
    if (e.type === 'sudden') { this.say('SUDDEN DEATH', COLORS.danger, 1.5, 120); this.shake(20); }
  }
  splat(e, color, size) {
    if (this.splats.length > 40) this.splats.splice(0, 8);
    for (let i = 0; i < 9; i++) { const a = rand(0, TAU), d = rand(0, 62) * size; this.splats.push({ x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d, r: rand(6, 28) * size * (1 - d / 160), color }); }
  }

  /* ---------- animation ---------- */
  update(round, dt, realDt) {
    this.time += dt;
    this.shakeAmount *= Math.exp(-7 * realDt); this.flashAmount *= Math.exp(-7 * realDt);
    const age = (list, d = dt) => { for (const o of list) o.age += d; return list.filter((o) => o.age < (o.life || 0.9)); };
    this.rings = age(this.rings); this.words = age(this.words); this.streaks = age(this.streaks);
    if (this.banner && (this.banner.age += realDt) > this.banner.life) this.banner = null;
    for (const b of this.bits) {
      b.vy += b.gravity * dt; b.vx *= Math.exp(-2.4 * dt); b.vy *= Math.exp(-2.4 * dt);
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < 0 || b.x > W) { b.x = Math.max(0, Math.min(W, b.x)); b.vx *= -0.5; }
      if (b.y < 0 || b.y > H) { b.y = Math.max(0, Math.min(H, b.y)); b.vy *= -0.5; }
    }
    this.bits = age(this.bits);

    for (const n of this.grid) {
      n.vx += -n.x * 90 * dt; n.vy += -n.y * 90 * dt;
      const k = Math.exp(-5 * dt); n.vx *= k; n.vy *= k;
      n.x += n.vx * dt; n.y += n.vy * dt;
    }
    round.players.forEach((p, i) => {
      const L = this.looks[i], [gx, gy] = DIRS[p.g], R = this.rain[i];
      L.squashV += (-L.squash * 260 - L.squashV * 13) * dt; L.squash = Math.max(-0.45, Math.min(0.45, L.squash + L.squashV * dt));
      L.flung = Math.max(0, L.flung - dt * 2.2);
      const sp = Math.hypot(p.vx, p.vy);
      L.lookX = lerp(L.lookX, sp > 60 ? p.vx / sp : 0, 1 - Math.exp(-12 * dt)); L.lookY = lerp(L.lookY, sp > 60 ? p.vy / sp : 0, 1 - Math.exp(-12 * dt));
      if ((L.blink -= dt) < -0.12) L.blink = rand(1.5, 5);
      const scared = p.alive && round.live && round.timeToDeath(i, { look: 0.4 }) < 0.4;
      L.fear = lerp(L.fear, scared ? 1 : 0, 1 - Math.exp(-16 * dt));
      if (p.alive) { L.trail.push(p.x, p.y); if (L.trail.length > 44) L.trail.splice(0, 2); } else if (L.trail.length) L.trail.splice(0, 2);
      // Drops fall whichever way this player's gravity points.
      R.vx = lerp(R.vx, gx * 620 * p.pull, 1 - Math.exp(-7 * dt)); R.vy = lerp(R.vy, gy * 620 * p.pull, 1 - Math.exp(-7 * dt));
      for (const d of R.drops) { d.x = (d.x + R.vx * d.z * dt + W) % W; d.y = (d.y + R.vy * d.z * dt + H) % H; }
      if (p.alive && p.over && Math.random() < 0.5) this.burst(p.x, p.y, COLORS.over, 1, 260, { size: 6, life: 0.5 });
    });

    // Camera
    const t = this.focus ? { x: lerp(STAGE_W / 2, this.focus.x + OX, 0.55), y: lerp(STAGE_H / 2, this.focus.y + OY, 0.35), zoom: this.focus.zoom } : { x: STAGE_W / 2, y: STAGE_H / 2, zoom: 1 };
    const k = 1 - Math.exp(-(this.focus ? 9 : 5) * realDt);
    for (const f of ['x', 'y', 'zoom']) this.view[f] = lerp(this.view[f], t[f], k);
  }

  /* ---------- drawing ---------- */
  draw(round, hud) {
    const { g, canvas } = this, cw = canvas.width, ch = canvas.height;
    this.lobby = lerp(this.lobby, hud.lobby ? 1 : 0, 0.09);
    const portrait = cw < ch * 1.1;
    let scale = Math.min(cw / STAGE_W, ch / STAGE_H), mx = cw / 2, my = ch / 2;
    if (!portrait) { scale *= lerp(1, 0.62, this.lobby); mx = lerp(cw / 2, cw - (STAGE_W / 2) * scale - cw * 0.015, this.lobby); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (!this.backdrop) {
      this.backdrop = g.createRadialGradient(cw / 2, ch * 0.55, 0, cw / 2, ch * 0.55, Math.hypot(cw, ch) * 0.6);
      this.backdrop.addColorStop(0, '#1a2257'); this.backdrop.addColorStop(0.6, '#0e1335'); this.backdrop.addColorStop(1, COLORS.ink);
    }
    g.fillStyle = this.backdrop; g.fillRect(0, 0, cw, ch);

    const v = this.view, z = scale * v.zoom, s = this.shakeAmount;
    const sx = Math.sin(this.time * 91) * s, sy = Math.cos(this.time * 77) * s;
    g.setTransform(z, 0, 0, z, mx - (v.x - OX - sx) * z, my - (v.y - OY - sy) * z);
    this.world(round);

    // Glow: shrink the picture, blur comes free, add it back on top.
    let from = canvas;
    for (const b of this.bloom) { const x = b.c.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(from, 0, 0, b.c.width, b.c.height); from = b.c; }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'lighter'; g.imageSmoothingQuality = 'high';
    g.globalAlpha = 0.2; g.drawImage(this.bloom[0].c, 0, 0, cw, ch);
    g.globalAlpha = 0.34; g.drawImage(this.bloom[1].c, 0, 0, cw, ch);
    g.restore();

    this.names(round, hud);
    for (const w of this.words) this.popWord(w);
    g.setTransform(scale, 0, 0, scale, mx - (STAGE_W / 2) * scale, my - (STAGE_H / 2) * scale);
    if (!hud.lobby) { g.globalAlpha = Math.max(0, 1 - (this.view.zoom - 1) * 4); this.hud(round, hud); g.globalAlpha = 1; } // out of the way in the knockout close-up
    if (this.banner) this.drawBanner();
    if (this.flashAmount > 0.01) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = this.flashAmount; g.fillStyle = this.flashColor; g.fillRect(0, 0, cw, ch); g.globalAlpha = 1; }
  }

  glowAt(x, y, r, color, alpha = 1) {
    const s = this.glow[color] || (this.glow[color] = glowSprite(color)), g = this.g;
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = alpha; g.drawImage(s, x - r, y - r, r * 2, r * 2);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  world(round) {
    const g = this.g;
    g.save(); g.beginPath(); g.roundRect(0, 0, W, H, 10); g.fillStyle = 'rgba(5,7,26,.5)'; g.fill(); g.clip();

    // Grid
    const at = (c, r) => { const n = this.grid[r * this.cols + c]; return [c * (W / (this.cols - 1)) + n.x, r * (H / (this.rows - 1)) + n.y]; };
    g.beginPath();
    for (let r = 1; r < this.rows - 1; r++) for (let c = 0; c < this.cols; c++) { const [x, y] = at(c, r); c ? g.lineTo(x, y) : g.moveTo(x, y); }
    for (let c = 1; c < this.cols - 1; c++) for (let r = 0; r < this.rows; r++) { const [x, y] = at(c, r); r ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.strokeStyle = 'rgba(108,124,255,.2)'; g.lineWidth = 2; g.stroke();

    // Gravity rain: one colour per player, falling the way they fall
    this.rain.forEach((R, i) => {
      if (!round.players[i].alive) return;
      g.beginPath();
      for (const d of R.drops) { g.moveTo(d.x, d.y); g.lineTo(d.x - R.vx * d.z * 0.09, d.y - R.vy * d.z * 0.09); }
      g.strokeStyle = COLORS.players[i]; g.globalAlpha = 0.28; g.lineWidth = 2.5; g.stroke(); g.globalAlpha = 1;
    });

    // A thrown player's whole screen rushes that way
    for (const s of this.streaks) {
      const [dx, dy] = DIRS[s.dir], k = s.age / s.life, along = dx ? W : H, p = lerp(-0.3, 1.1, k) * along;
      const x0 = dx ? (dx > 0 ? p : W - p) : 0, y0 = dy ? (dy > 0 ? p : H - p) : 0, len = along * 0.35;
      const grad = g.createLinearGradient(x0 - dx * len, y0 - dy * len, x0, y0);
      grad.addColorStop(0, s.color + '00'); grad.addColorStop(1, s.color + (s.big ? '70' : '3c'));
      g.fillStyle = grad; g.fillRect(dx ? Math.min(x0, x0 - dx * len) : 0, dy ? Math.min(y0, y0 - dy * len) : 0, dx ? len : W, dy ? len : H);
    }

    for (const b of round.blocks) {
      g.fillStyle = '#2b3576'; g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 8); g.fill();
      g.strokeStyle = '#8e9cff'; g.lineWidth = 4; g.stroke();
    }
    for (const s of round.strips) this.spikes(s, round.sudden);
    for (const s of this.splats) { g.globalAlpha = 0.85; g.fillStyle = s.color; g.beginPath(); g.arc(s.x, s.y, Math.max(2, s.r), 0, TAU); g.fill(); }
    g.globalAlpha = 1;

    for (const b of round.bumpers) {
      const hit = Math.max(0, 1 - (this.time - (b.hit ?? -9)) * 5), r = b.r * (1 + hit * 0.18);
      this.glowAt(b.x, b.y, r * 2, '#8e9cff', 0.3 + hit * 0.7);
      g.fillStyle = hit > 0.1 ? '#ffffff' : '#39459a'; g.beginPath(); g.arc(b.x, b.y, r, 0, TAU); g.fill();
      g.strokeStyle = '#c9d2ff'; g.lineWidth = 6; g.stroke();
      g.beginPath(); g.arc(b.x, b.y, r * 0.55, 0, TAU); g.lineWidth = 4; g.stroke();
    }
    for (const s of round.saws) this.saw(s);
    if (round.pickup) this.pickup(round.pickup);

    round.players.forEach((p, i) => this.trail(p, i));
    round.players.forEach((p, i) => p.alive && this.player(p, i, round));

    g.globalCompositeOperation = 'lighter';
    for (const b of this.bits) {
      const k = 1 - b.age / b.life, r = b.size * k; if (r < 0.3) continue;
      g.strokeStyle = b.color; g.lineWidth = r * 1.4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022 + 0.1); g.stroke();
    }
    for (const r of this.rings) {
      const k = r.age / r.life; g.globalAlpha = 1 - k; g.strokeStyle = r.color; g.lineWidth = r.width * (1 - k) + 1;
      g.beginPath(); g.arc(r.x, r.y, r.size * (1 - (1 - k) ** 3), 0, TAU); g.stroke();
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.restore();
    g.strokeStyle = round.sudden ? COLORS.danger : '#8e9cff'; g.lineWidth = 6; g.beginPath(); g.roundRect(-3, -3, W + 6, H + 6, 12); g.stroke();
  }

  spikes(s, angry) {
    const g = this.g, flat = s.face === 'u' || s.face === 'd', len = flat ? s.w : s.h, n = Math.max(1, Math.round(len / 34)), step = len / n;
    const wiggle = angry ? Math.sin(this.time * 30) * 2 : 0;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = i * step, m = a + step / 2, b = a + step, tip = 40 + wiggle;
      if (s.face === 'd') { g.moveTo(s.x + a, s.y); g.lineTo(s.x + m, s.y + tip); g.lineTo(s.x + b, s.y); }
      else if (s.face === 'u') { g.moveTo(s.x + a, s.y + s.h); g.lineTo(s.x + m, s.y + s.h - tip); g.lineTo(s.x + b, s.y + s.h); }
      else if (s.face === 'r') { g.moveTo(s.x, s.y + a); g.lineTo(s.x + tip, s.y + m); g.lineTo(s.x, s.y + b); }
      else { g.moveTo(s.x + s.w, s.y + a); g.lineTo(s.x + s.w - tip, s.y + m); g.lineTo(s.x + s.w, s.y + b); }
    }
    g.fillStyle = COLORS.danger; g.fill(); g.strokeStyle = '#ffd0da'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.stroke();
  }

  saw(s) {
    const g = this.g; this.glowAt(s.x, s.y, s.r * 2, COLORS.danger, 0.55);
    g.save(); g.translate(s.x, s.y); g.rotate(this.time * 9);
    g.beginPath(); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, r = i % 2 ? s.r * 0.8 : s.r * 1.1; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath();
    g.fillStyle = COLORS.danger; g.fill(); g.strokeStyle = '#ffd0da'; g.lineWidth = 3; g.stroke();
    g.fillStyle = COLORS.ink; g.beginPath(); g.arc(0, 0, s.r * 0.34, 0, TAU); g.fill();
    g.restore();
  }

  pickup(p) {
    const g = this.g, c = COLORS[p.kind], y = p.y + Math.sin(this.time * 4) * 7;
    this.glowAt(p.x, y, 90, c, 0.8);
    g.save(); g.translate(p.x, y);
    g.fillStyle = COLORS.ink; g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, p.r, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = c; g.beginPath();
    if (p.kind === 'shield') { g.moveTo(0, -16); g.lineTo(14, -10); g.quadraticCurveTo(14, 8, 0, 17); g.quadraticCurveTo(-14, 8, -14, -10); }
    else { g.moveTo(4, -18); g.lineTo(-11, 3); g.lineTo(-1, 3); g.lineTo(-4, 18); g.lineTo(11, -4); g.lineTo(1, -4); }
    g.closePath(); g.fill(); g.restore();
  }

  trail(p, i) {
    const t = this.looks[i].trail, g = this.g, n = t.length / 2; if (n < 3) return;
    g.strokeStyle = COLORS.players[i]; g.lineCap = 'butt'; g.globalCompositeOperation = 'lighter';
    for (let k = 1; k < n; k++) {
      const f = k / n; g.globalAlpha = f * f * (p.dashTime > 0 ? 0.6 : 0.3); g.lineWidth = p.r * 1.7 * f;
      g.beginPath(); g.moveTo(t[k * 2 - 2], t[k * 2 - 1]); g.lineTo(t[k * 2], t[k * 2 + 1]); g.stroke();
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  player(p, i, round) {
    const g = this.g, L = this.looks[i], col = COLORS.players[i], [gx, gy] = DIRS[p.g], speed = Math.hypot(p.vx, p.vy);
    this.glowAt(p.x, p.y, p.r * 3, col, 0.5);

    // Chevrons showing which way this player falls
    g.strokeStyle = L.flung > 0 ? COLORS.players[1 - i] : col; g.lineWidth = 7; g.lineCap = g.lineJoin = 'round';
    for (let k = 0; k < 2; k++) {
      const d = p.r + 22 + k * 15 + ((this.time * 26) % 12), x = p.x + gx * d, y = p.y + gy * d;
      g.globalAlpha = 0.9 - k * 0.45; g.beginPath(); g.moveTo(x - gx * 9 - gy * 13, y - gy * 9 - gx * 13); g.lineTo(x, y); g.lineTo(x - gx * 9 + gy * 13, y - gy * 9 + gx * 13); g.stroke();
    }
    g.globalAlpha = round.time < p.safeUntil && Math.floor(round.time * 14) % 2 ? 0.35 : 1;

    g.save(); g.translate(p.x, p.y);
    if (i === 1) this.saturnRing(p, L, false); else this.sunRays(p, L);
    // Stretch along the way it moves, squash when it lands
    const stretch = Math.min(0.24, speed / 5200) + L.squash, a = speed > 80 ? Math.atan2(p.vy, p.vx) : Math.atan2(gy, gx);
    g.save(); g.rotate(a); g.scale(1 + stretch, 1 - stretch * 0.8); g.rotate(-a);
    const body = g.createRadialGradient(-p.r * 0.35, -p.r * 0.4, 2, 0, 0, p.r * 1.1);
    body.addColorStop(0, '#ffffff'); body.addColorStop(0.35, col); body.addColorStop(1, i ? '#0c86d8' : '#ff7a1a');
    g.fillStyle = body; g.beginPath(); g.arc(0, 0, p.r, 0, TAU); g.fill();
    g.restore();
    this.face(p, L);
    if (i === 1) this.saturnRing(p, L, true);
    if (p.shield) { g.strokeStyle = COLORS.shield; g.lineWidth = 5; g.globalAlpha = 0.75 + Math.sin(this.time * 8) * 0.25; g.beginPath(); g.arc(0, 0, p.r + 13, 0, TAU); g.stroke(); }
    g.restore(); g.globalAlpha = 1;
  }
  sunRays(p, L) {
    const g = this.g; g.fillStyle = COLORS.players[0]; g.beginPath();
    for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + this.time * 1.4, r = p.r + 11 + Math.sin(this.time * 7 + k * 2) * 3 + L.fear * 5; g.moveTo(Math.cos(a - 0.2) * p.r * 0.95, Math.sin(a - 0.2) * p.r * 0.95); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a + 0.2) * p.r * 0.95, Math.sin(a + 0.2) * p.r * 0.95); }
    g.fill();
  }
  saturnRing(p, L, front) {
    const g = this.g; g.save(); g.rotate(-0.35 + L.lookX * 0.5); g.strokeStyle = front ? '#c8f6ff' : '#0c86d8'; g.lineWidth = 7;
    g.beginPath(); g.ellipse(0, 4, p.r * 1.55, p.r * 0.42, 0, front ? 0.25 : Math.PI - 0.1, front ? Math.PI - 0.25 : TAU + 0.1); g.stroke(); g.restore();
  }
  face(p, L) {
    const g = this.g, x = L.lookX * 9, y = L.lookY * 9 - 5, big = 1 + L.fear * 0.35, shut = L.blink < 0 && L.fear < 0.3;
    for (const side of [-1, 1]) {
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x + side * 10.5, y, 8 * big, shut ? 1.5 : 10 * big, 0, 0, TAU); g.fill();
      if (!shut) { g.fillStyle = COLORS.ink; g.beginPath(); g.arc(x + side * 10.5 + L.lookX * 3.5, y + L.lookY * 4, 4.6 - L.fear * 1.6, 0, TAU); g.fill(); }
    }
    g.fillStyle = COLORS.ink; g.strokeStyle = COLORS.ink; g.lineWidth = 3.5; g.beginPath();
    if (L.fear > 0.35) { g.ellipse(x * 0.8, y + 18, 6, 4 + L.fear * 5, 0, 0, TAU); g.fill(); }
    else { g.arc(x * 0.8, y + 13, 6, 0.25, Math.PI - 0.25); g.stroke(); }
  }

  text(str, x, y, size, color, { align = 'center', weight = 900, outline = 0 } = {}) {
    const g = this.g; g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle';
    if (outline) { g.strokeStyle = COLORS.ink; g.lineWidth = outline; g.lineJoin = 'round'; g.strokeText(str, x, y); }
    g.fillStyle = color; g.fillText(str, x, y);
  }
  names(round, hud) {
    round.players.forEach((p, i) => p.alive && this.text(hud.seats[i].name, p.x, p.y + (p.g === 'u' || p.y < 90 ? 70 : -66), 20, '#ffffff', { weight: 700, outline: 6 }));
  }
  popWord(w) {
    const g = this.g, k = w.age / 0.9, s = k < 0.15 ? lerp(0.3, 1.2, k / 0.15) : lerp(1.2, 1, Math.min(1, (k - 0.15) * 6));
    g.save(); g.translate(w.x, w.y - k * 46); g.scale(s, s); g.rotate(-0.05); g.globalAlpha = Math.min(1, (1 - k) * 4);
    this.text(w.text, 0, 0, w.size, w.color, { outline: 12 }); g.restore(); g.globalAlpha = 1;
  }
  drawBanner() {
    const g = this.g, b = this.banner, k = Math.min(1, b.age / 0.14), out = Math.min(1, (b.life - b.age) * 7);
    g.save(); g.translate(STAGE_W / 2, OY + H / 2); g.scale(lerp(2.4, 1, k), lerp(2.4, 1, k)); g.globalAlpha = k * out;
    g.font = `900 ${b.size}px ${FONT}`; const fit = Math.min(1, 1420 / g.measureText(b.text).width);
    this.text(b.text, 0, 0, b.size * fit, b.color, { outline: 26 });
    if (b.sub) this.text(b.sub, 0, b.size * 0.5 + 44, 34, '#ffffff', { weight: 700, outline: 12 });
    g.restore(); g.globalAlpha = 1;
  }

  heart(x, y, s, color) {
    const g = this.g; g.fillStyle = color; g.beginPath(); g.moveTo(x, y + s);
    g.bezierCurveTo(x - s * 1.6, y - s * 0.1, x - s * 0.9, y - s * 1.2, x, y - s * 0.35); g.bezierCurveTo(x + s * 0.9, y - s * 1.2, x + s * 1.6, y - s * 0.1, x, y + s); g.fill();
  }
  hud(round, hud) {
    const g = this.g;
    round.players.forEach((p, i) => {
      const m = i ? -1 : 1, x = i ? STAGE_W - OX : OX, col = COLORS.players[i], align = i ? 'right' : 'left';
      this.text(hud.seats[i].name, x, 40, 32, col, { align });
      g.font = `900 32px ${FONT}`; const nameW = g.measureText(hud.seats[i].name).width;
      for (let k = 0; k < C.HEARTS; k++) this.heart(x + m * (16 + k * 36), 86, 13, k < p.hearts ? COLORS.danger : 'rgba(255,255,255,.14)');
      for (let k = 0; k < C.FLING_CHARGES; k++) { // throws ready to use
        const bx = x + m * (142 + k * 54), f = Math.max(0, Math.min(1, p.charges - k)), w = 46;
        g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(m > 0 ? bx : bx - w, 79, w, 14);
        g.fillStyle = f === 1 ? (p.over ? COLORS.over : col) : '#8088b8'; g.fillRect(m > 0 ? bx : bx - w * f, 79, w * f, 14);
      }
      for (let k = 0; k < C.WINS_NEEDED; k++) { // rounds won
        g.beginPath(); g.arc(x + m * (nameW + 38 + k * 34), 40, 11, 0, TAU);
        if (k < hud.wins[i]) { g.fillStyle = col; g.fill(); } else { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.stroke(); }
      }
    });
    const left = Math.ceil(C.SUDDEN_DEATH_AT - round.time);
    if (left > 0) { this.text(left, STAGE_W / 2, 48, 52, left <= 5 ? COLORS.danger : '#ffffff'); this.text(round.arena.name, STAGE_W / 2, 94, 19, '#aab4ff', { weight: 700 }); }
    else this.text('SUDDEN DEATH', STAGE_W / 2, 62, 36, Math.sin(this.time * 14) > 0 ? COLORS.danger : '#ffffff');
  }
}
