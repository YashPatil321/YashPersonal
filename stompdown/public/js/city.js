/* The city: buildings are stacks of chunks, and every chunk can be knocked out on its own. */
export const CELL = 2.4, PITCH = 15, BLOCKS = 3; // blocks run from -3 to 3 in both directions
export const HALF = BLOCKS * PITCH + 11.5;       // where the island ends and the sea begins

export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class City {
  constructor(seed = 1) {
    this.rnd = random(seed); this.seed = seed;
    this.buildings = []; this.chunks = []; this.tanks = []; this.blocks = [];
    const R = this.rnd, tankBlocks = new Set();
    while (tankBlocks.size < 4) { const x = Math.floor(R() * 7) - 3, z = Math.floor(R() * 7) - 3; if (!this.plaza(x, z) && (x || z) && Math.abs(x) + Math.abs(z) > 1) tankBlocks.add(`${x},${z}`); }
    for (let bx = -BLOCKS; bx <= BLOCKS; bx++) for (let bz = -BLOCKS; bz <= BLOCKS; bz++) {
      const x = bx * PITCH, z = bz * PITCH, key = `${bx},${bz}`;
      let kind = 'block';
      if (this.plaza(bx, bz)) kind = 'plaza'; else if (tankBlocks.has(key)) kind = 'fuel'; else if ((bx || bz) && R() < 0.1) kind = 'park';
      this.blocks.push({ x, z, kind });
      if (kind === 'fuel') {
        this.tanks.push({ x: x - 2.6, z: z + 1.5, alive: true, fuse: 0 }, { x: x + 2.6, z: z + 1.5, alive: true, fuse: 0 });
        this.build(x, z - 3.4, 3, 1, () => 1);
      }
      if (kind === 'block') this.fill(x, z, Math.hypot(bx, bz), bz, R);
    }
    this.alive = this.total = this.chunks.length;
  }
  plaza(bx, bz) { return bz === 0 && Math.abs(bx) === 2; }
  fill(x, z, far, bz, R) {
    // Tall in the middle, low at the edges, and lower near the camera so it can see the streets.
    const top = Math.max(2, Math.round(8.5 - far * 1.25 - Math.max(0, bz) * 1.1)), pick = R();
    if (far === 0) { this.build(x, z, 4, 4, (i, k) => ((i === 1 || i === 2) && (k === 1 || k === 2) ? 10 : 3)); return; }
    if (pick < 0.3) { const h = Math.max(2, top - Math.floor(R() * 2)); this.build(x, z, 3, 3, () => h); }
    else if (pick < 0.52) { const h = Math.max(2, top); this.build(x, z, 4, 4, (i, k) => ((i === 1 || i === 2) && (k === 1 || k === 2) ? h : 2)); }
    else if (pick < 0.76) {
      const h = Math.max(2, top - 2), turn = R() < 0.5;
      if (turn) { this.build(x, z - 2.4, 4, 2, () => h); this.build(x, z + 3.0, 4, 1, () => 1 + Math.floor(R() * 2)); }
      else { this.build(x - 2.4, z, 2, 4, () => h); this.build(x + 3.0, z, 1, 4, () => 1 + Math.floor(R() * 2)); }
    } else for (const [i, k] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const h = 1 + Math.floor(R() * Math.min(4, top)); this.build(x + i * 2.7, z + k * 2.7, 2, 2, () => h); }
  }
  build(x, z, nx, nz, height) {
    const b = { i: this.buildings.length, x, z, nx, nz, h: 0, style: Math.floor(this.rnd() * 8), tint: this.rnd(), list: [], map: new Map(), alive: 0, ground: nx * nz, r: Math.hypot(nx, nz) * CELL / 2, dead: false };
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const h = height(i, k); b.h = Math.max(b.h, h);
      for (let y = 0; y < h; y++) {
        const c = { n: this.chunks.length, b, i, k, lvl: y, top: y === h - 1, x: x + (i - (nx - 1) / 2) * CELL, y: (y + 0.5) * CELL, z: z + (k - (nz - 1) / 2) * CELL, alive: true };
        this.chunks.push(c); b.list.push(c); b.map.set(i + k * 8 + y * 64, c); b.alive++;
      }
    }
    this.buildings.push(b);
  }

  /* Knocks out every chunk the test says yes to, then whatever is no longer held up. Returns { hit, fell }. */
  break(x, z, reach, test) {
    const hit = [], fell = [];
    for (const b of this.buildings) {
      if (!b.alive || Math.hypot(b.x - x, b.z - z) > reach + b.r + 1) continue;
      const before = hit.length;
      for (const c of b.list) if (c.alive && test(c)) { c.alive = false; b.alive--; hit.push(c); }
      if (hit.length > before) this.settle(b, fell);
    }
    this.alive -= hit.length + fell.length;
    return { hit, fell };
  }
  /* A chunk stands if there is a chunk under it, or if the chunk beside it stands on something. */
  settle(b, fell) {
    const get = (i, k, y) => { const c = i < 0 || k < 0 ? null : b.map.get(i + k * 8 + y * 64); return c?.alive ? c : null; };
    let base = 0; for (const c of b.list) if (c.alive && c.lvl === 0) base++;
    const doomed = base < b.ground * 0.45;
    for (let y = 1; y < b.h; y++) {
      const firm = new Set();
      for (const c of b.list) if (c.alive && c.lvl === y && !doomed && get(c.i, c.k, y - 1)) firm.add(c);
      for (const c of b.list) {
        if (!c.alive || c.lvl !== y || firm.has(c)) continue;
        const held = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, k]) => { const s = get(c.i + i, c.k + k, y); return s && firm.has(s); });
        if (!held) { c.alive = false; b.alive--; fell.push(c); }
      }
    }
  }
  restore(b) { const back = b.list.filter((c) => !c.alive); for (const c of back) c.alive = true; b.alive = b.list.length; this.alive += back.length; return back; }
}
