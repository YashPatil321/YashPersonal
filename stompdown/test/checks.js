/* Run with: npm test */
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { C, KINDS } from '../public/js/config.js';
import { City } from '../public/js/city.js';
import { Fight } from '../public/js/sim.js';
import { Bot } from '../public/js/bot.js';
import { startServer, lanAddresses } from '../server.js';
import { createRelay } from '../relay.js';

const TICK = 1 / 60;
/* A fight on an empty street, with player 0 facing player 1 from `gap` away. */
const start = (gap = 6, kinds = ['magmaw', 'voltusk']) => { const f = new Fight({ kinds, seed: 4 }); f.live = true; f.city.break(0, 0, 200, () => true); f.city.tanks = []; Object.assign(f.p[0], { x: 0, z: 0 }); Object.assign(f.p[1], { x: gap, z: 0 }); return f; };
const run = (f, seconds, each) => { for (let t = 0; t < seconds; t += TICK) { each?.(f); f.step(TICK); } };
const saw = (f, type) => f.events.some((e) => e.type === type);

test('three smashes in a row are a combo, and the third one launches', () => {
  const f = start(); let launched = false;
  run(f, 1.3, () => { f.press(0, 'smash'); launched ||= f.p[1].state === 'launched'; });
  assert.ok(launched); assert.ok(C.HP - f.p[1].hp >= 20); assert.equal(f.p[0].hp, C.HP); assert.ok(f.p[0].meter > 10);
});
test('dashing through a hit takes no damage', () => {
  const f = start(); f.press(0, 'smash'); run(f, 0.08); f.press(1, 'dash'); run(f, 0.15);
  assert.equal(f.p[1].hp, C.HP);
});
test('grab picks up a rival and throws them; mashing breaks free', () => {
  const f = start(); f.press(0, 'grab'); run(f, 0.4); assert.equal(f.p[1].state, 'held');
  f.steer(0, 1, 0); f.press(0, 'grab'); run(f, 0.1); assert.equal(f.p[1].state, 'launched'); assert.ok(f.p[1].hp < C.HP);
  const g = start(); g.press(0, 'grab'); run(g, 0.4); for (let i = 0; i < 25; i++) g.press(1, 'smash'); run(g, 0.05);
  assert.equal(g.p[1].state, 'free'); assert.equal(g.p[1].hp, C.HP);
});
test('a thrown rock hits, and a well timed smash sends it back', () => {
  const f = start(30); f.press(0, 'grab'); run(f, 0.4); assert.ok(f.p[0].hold.rock); f.press(0, 'grab'); run(f, 1.2); assert.ok(f.p[1].hp < C.HP);
  const g = start(30); g.press(0, 'grab'); run(g, 0.4); g.press(0, 'grab'); run(g, 1.5, () => { const r = g.rocks[0]; if (r && r.by === 0 && Math.hypot(r.x - g.p[1].x, r.z - g.p[1].z) < 11) g.press(1, 'smash'); });
  assert.ok(saw(g, 'return')); assert.ok(g.p[0].hp < C.HP); assert.equal(g.p[1].hp, C.HP);
});
test('swinging at the same moment starts a clash, and the faster masher wins it', () => {
  const f = start(); f.p[1].face = -Math.PI / 2; f.press(0, 'smash'); f.press(1, 'smash'); run(f, 0.2); assert.ok(f.clash);
  run(f, 2.2, () => { if (f.clash && Math.random() < 0.3) f.press(1, 'smash'); }); assert.equal(f.clash, null); assert.ok(f.p[0].hp < C.HP); assert.equal(f.p[1].hp, C.HP);
});
test('every special can hurt a rival who stands still, and empties the meter', () => {
  for (const kind of KINDS) { const f = start(18, [kind, 'magmaw']); f.p[0].meter = 100; f.press(0, 'special'); run(f, 3.6); assert.ok(f.p[1].hp < C.HP - 8, `${kind} did ${C.HP - f.p[1].hp}`); assert.ok(f.p[0].meter < 60, kind); }
});
test('being thrown into the sea costs health, and you climb back out', () => {
  const f = start(); const q = f.p[1]; Object.assign(q, { x: C.EDGE - 1, state: 'launched', vx: 40, vy: 14, y: 1 }); run(f, 1); assert.equal(q.state, 'sea'); run(f, 3); assert.equal(q.state, 'free'); assert.ok(Math.abs(q.x) <= C.EDGE); assert.ok(q.hp < C.HP);
});
test('knocking out the bottom of a building brings the rest down, and nothing floats', () => {
  const c = new City(3), b = c.buildings.find((o) => o.h > 5); const { hit, fell } = c.break(b.x, b.z, 6, (k) => k.b === b && k.lvl === 0);
  assert.ok(hit.length > 0); assert.ok(fell.length > 0); assert.equal(b.alive, 0); assert.equal(c.alive, c.chunks.filter((k) => k.alive).length); assert.equal(c.restore(b).length, b.list.length); assert.equal(c.alive, c.total);
});
test('running out of time gives the round to whoever has more health', () => { const f = start(40); f.p[1].hp = 50; f.left = 0.05; run(f, 0.2); assert.equal(f.winner, 0); });
test('computer players finish every pairing without anything breaking', () => {
  KINDS.forEach((a, i) => KINDS.forEach((b, k) => {
    const f = new Fight({ kinds: [a, b], seed: 10 + i * 4 + k }); f.live = true; const bots = [new Bot(0, 0.6), new Bot(1, 0.6)]; let t = 0;
    while (f.winner === null) { bots.forEach((x) => x.update(f, TICK)); f.step(TICK); f.events.length = 0; t += TICK; assert.ok(t < C.ROUND_TIME + 40, `${a} v ${b} never ended`); for (const p of f.p) assert.ok([p.x, p.y, p.z, p.hp, p.face].every(Number.isFinite), `${a} v ${b}: ${p.state}`); }
  }));
});

/* ---------- server ---------- */
function client(port, query) {
  const ws = new WebSocket(`ws://localhost:${port}/api/ws?${new URLSearchParams(query)}`), inbox = [], waiting = [];
  ws.on('message', (d) => { const m = JSON.parse(d); const i = waiting.findIndex((w) => w.t === m.t); if (i >= 0) waiting.splice(i, 1)[0].ok(m); else inbox.push(m); });
  return { ws, say: (m) => ws.send(JSON.stringify(m)), next: (t) => { const i = inbox.findIndex((m) => m.t === t); return i >= 0 ? Promise.resolve(inbox.splice(i, 1)[0]) : new Promise((ok) => waiting.push({ t, ok })); } };
}
test('relay: joining, messages, reconnecting and files', async (t) => {
  const { server, relays: [relay], port } = await startServer(0);
  t.after(() => { for (const c of relay.wss.clients) c.terminate(); server.close(); });
  const code = 'ABCD', hostQuery = { role: 'host', key: 'k', code }, phone = (id, name = '') => client(port, { role: 'phone', code, id, name });
  const early = phone('a'); await early.next('nohost');
  const host = client(port, hostQuery); const { copy } = await host.next('ready');
  const a = phone('a', 'Ann'); await a.next('ready'); assert.deepEqual(await host.next('join'), { t: 'join', id: 'a', name: 'Ann' });
  a.ws.send('not json'); // must not crash anything
  a.say({ t: 'b', b: 'smash' }); assert.deepEqual(await host.next('in'), { t: 'in', id: 'a', m: { t: 'b', b: 'smash' } });
  host.say({ to: 'a', m: { t: 'ui', x: 1 } }); assert.equal((await a.next('ui')).x, 1);

  const fresh = phone('a', 'Ann'); await fresh.next('ready'); await host.next('join'); // same phone, new connection
  fresh.say({ t: 'b', b: 'dash' }); assert.equal((await host.next('in')).m.b, 'dash');

  const thief = client(port, { ...hostQuery, key: 'other' }); await thief.next('taken');
  const scout = client(port, { ...hostQuery, have: copy }); await scout.next('dup');
  const host2 = client(port, hostQuery); await host2.next('ready'); host.ws.close(); // big screen swaps connections
  fresh.say({ t: 'b', b: 'dash' }); await host2.next('in');
  fresh.ws.close(); assert.equal((await host2.next('leave')).id, 'a');

  for (const [path, status] of [['/', 200], ['/play', 200], ['/js/sim.js', 200], ['/lan.json', 200], ['/nope', 404], ['/..%2fserver.js', 403]]) {
    assert.equal((await fetch(`http://localhost:${port}${path}`)).status, status, path);
  }
});
test('relay: works when Vercel runs several copies', async (t) => {
  const { server, relays, port } = await startServer(0, [createRelay(), createRelay()]);
  t.after(() => { for (const r of relays) for (const c of r.wss.clients) c.terminate(); server.close(); });
  const have = [];
  for (let tries = 0; have.length < 2 && tries < 200; tries++) {
    const h = client(port, { role: 'host', key: 'k', code: 'ABCD', have: have.join('.') });
    const m = await Promise.race([h.next('ready'), h.next('dup')]);
    if (m.copy) have.push(m.copy);
  }
  assert.equal(have.length, 2);
  for (let n = 0; n < 8; n++) await client(port, { role: 'phone', code: 'ABCD', id: `p${n}` }).next('ready');
});
test('server: picks the real wifi address over virtual ones', () => {
  const ip = (address, internal = false) => [{ family: 'IPv4', address, internal }];
  assert.deepEqual(lanAddresses({ lo: ip('127.0.0.1', true), 'vEthernet (WSL)': ip('172.20.1.1'), 'Wi-Fi': ip('10.0.0.7') }), ['10.0.0.7', '172.20.1.1']);
});
