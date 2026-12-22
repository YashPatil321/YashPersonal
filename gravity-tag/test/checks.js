/* Run with: npm test */
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { ARENAS } from '../public/js/arenas.js';
import { CONFIG as C } from '../public/js/config.js';
import { Round, DIRS } from '../public/js/sim.js';
import { Bot } from '../public/js/bot.js';
import { startServer, lanAddresses } from '../server.js';

const TICK = 1 / 120;
const start = (arena = ARENAS[0]) => { const r = new Round(arena); r.live = true; return r; };
const run = (r, seconds) => { for (let t = 0; t < seconds; t += TICK) r.step(TICK); };
const saw = (r, type) => r.events.some((e) => e.type === type);

test('a throw moves the rival, costs a charge, and leaves you alone', () => {
  const r = start();
  assert.ok(r.fling(0, 'u'));
  assert.equal(r.players[1].g, 'u'); assert.equal(r.players[0].g, 'd');
  r.fling(0, 'l'); r.fling(0, 'u');
  assert.equal(r.fling(0, 'd'), false, 'out of throws');
  run(r, C.FLING_RECHARGE + 0.1);
  assert.ok(r.players[0].charges >= 1);
});
test('a quick dash bounces the throw back, a slow one does not', () => {
  const quick = start(); quick.fling(0, 'l'); run(quick, 0.1); quick.dash(1);
  assert.ok(saw(quick, 'bounceback')); assert.equal(quick.players[0].g, 'l'); assert.equal(quick.players[1].g, 'd');
  const slow = start(); slow.fling(0, 'l'); run(slow, C.BOUNCE_BACK_WINDOW + 0.05); slow.dash(1);
  assert.ok(!saw(slow, 'bounceback')); assert.equal(slow.players[0].g, 'd');
});
test('spikes cost a heart, a shield saves one, and the last heart ends the round', () => {
  const r = start(), p = r.players[0];
  const poke = () => { Object.assign(p, { x: 740, y: 710, vx: 0, vy: 0, safeUntil: 0 }); r.step(TICK); };
  p.shield = true; poke(); assert.equal(p.hearts, C.HEARTS); assert.equal(p.shield, false);
  poke(); assert.equal(p.hearts, C.HEARTS - 1); assert.equal(p.g, 'u', 'pulled away from the spikes');
  while (p.alive) poke();
  assert.equal(p.hearts, 0); assert.equal(r.winner, 1);
});
test('nothing moves during the countdown', () => {
  const r = new Round(ARENAS[0]), y = r.players[0].y;
  assert.equal(r.fling(0, 'u'), false); run(r, 1); assert.equal(r.players[0].y, y);
});
for (const arena of ARENAS) {
  test(`arena "${arena.name}": safe start, and every round ends`, () => {
    const calm = start(arena); run(calm, 2);
    assert.deepEqual(calm.players.map((p) => p.hearts), [C.HEARTS, C.HEARTS], 'nobody is hurt just by spawning');
    for (let n = 0; n < 8; n++) {
      const r = start(arena), bots = [new Bot(0, 0.9), new Bot(1, 0.9)];
      while (r.winner === null && r.time < 90) {
        bots.forEach((b) => b.update(r, TICK)); r.step(TICK);
        for (const p of r.players) assert.ok(Number.isFinite(p.x + p.y + p.vx + p.vy) && DIRS[p.g]);
      }
      assert.notEqual(r.winner, null, `still going after ${r.time}s`);
    }
  });
}

/* ---------- server ---------- */
function client(port, query) {
  const ws = new WebSocket(`ws://localhost:${port}/ws?${new URLSearchParams(query)}`), inbox = [], waiting = [];
  ws.on('message', (d) => { const m = JSON.parse(d); const i = waiting.findIndex((w) => w.t === m.t); if (i >= 0) waiting.splice(i, 1)[0].ok(m); else inbox.push(m); });
  return { ws, say: (m) => ws.send(JSON.stringify(m)), next: (t) => { const i = inbox.findIndex((m) => m.t === t); return i >= 0 ? Promise.resolve(inbox.splice(i, 1)[0]) : new Promise((ok) => waiting.push({ t, ok })); } };
}
test('server: rooms, seats, reconnecting, and files', async (t) => {
  const { server, wss, port } = await startServer(0);
  t.after(() => { for (const c of wss.clients) c.terminate(); server.close(); });
  const host = client(port, { role: 'host', key: 'k' }), { code } = await host.next('room');
  const a = client(port, { role: 'phone', code, id: 'a', name: 'Ann' }); assert.equal((await a.next('joined')).slot, 0);
  const b = client(port, { role: 'phone', code: code.toLowerCase(), id: 'b' }); assert.equal((await b.next('joined')).name, 'Player 2');
  await host.next('join'); await host.next('join');
  a.say({ t: 'fling', d: 'u' }); assert.deepEqual(await host.next('in'), { t: 'in', slot: 0, m: { t: 'fling', d: 'u' } });
  host.say({ to: 1, m: { t: 'ui', x: 1 } }); assert.equal((await b.next('ui')).x, 1);
  a.ws.send('not json'); // must not crash anything

  const c = client(port, { role: 'phone', code, id: 'c' }); assert.equal((await c.next('nope')).why, 'full');
  const d = client(port, { role: 'phone', code: 'ZZZZ', id: 'd' }); assert.equal((await d.next('nope')).why, 'noroom');

  a.ws.close(); assert.equal((await host.next('leave')).slot, 0);
  const again = client(port, { role: 'phone', code, id: 'a', name: 'Ann' }); assert.equal((await again.next('joined')).slot, 0);
  host.ws.close(); assert.equal((await again.next('host')).on, false);
  const back = client(port, { role: 'host', key: 'k', code }); assert.equal((await back.next('room')).code, code);
  const thief = client(port, { role: 'host', key: 'other', code }); assert.notEqual((await thief.next('room')).code, code);

  for (const [path, status] of [['/', 200], ['/play', 200], ['/js/sim.js', 200], ['/nope', 404], ['/..%2fserver.js', 403]]) {
    assert.equal((await fetch(`http://localhost:${port}${path}`)).status, status, path);
  }
});
test('server: picks the real wifi address over virtual ones', () => {
  const ip = (address, internal = false) => [{ family: 'IPv4', address, internal }];
  assert.deepEqual(lanAddresses({ lo: ip('127.0.0.1', true), 'vEthernet (WSL)': ip('172.20.1.1'), 'Wi-Fi': ip('10.0.0.7') }), ['10.0.0.7', '172.20.1.1']);
});
