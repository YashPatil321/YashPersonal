/* Gravity Tag server. It does two small jobs:
     1. hands out the files in public/
     2. passes messages between the big screen and the two phones in a room
   The game itself runs on the big screen (public/js/sim.js), not here. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { randomInt } from 'node:crypto';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O, they look like 1 and 0
const SLOTS = 2;
const KEEP_ROOM_MS = 2 * 60 * 1000; // how long a room survives if the big screen is refreshed

/* ---------- 1. files ---------- */
async function serveFile(req, res) {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch { res.writeHead(400).end(); return; }
  if (path === '/') path = '/index.html';
  if (path === '/play') path = '/phone.html';
  const file = normalize(join(PUBLIC, path));
  if (!file.startsWith(PUBLIC + sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404).end('Not found'); }
}

/* Addresses phones on the same wifi can use, most likely one first. */
export function lanAddresses(nets = networkInterfaces()) {
  const found = [];
  for (const [name, list] of Object.entries(nets)) {
    for (const n of list || []) {
      if ((n.family !== 'IPv4' && n.family !== 4) || n.internal || n.address.startsWith('169.254.')) continue;
      let score = 0;
      if (n.address.startsWith('192.168.')) score += 3;
      else if (n.address.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(n.address)) score += 2;
      if (/^(en|eth|wl|wi-?fi|ethernet)/i.test(name)) score += 2;
      if (/virtual|vmware|vbox|vethernet|docker|wsl|tailscale|utun|bridge|^br-/i.test(name)) score -= 6;
      found.push({ address: n.address, score });
    }
  }
  return found.sort((a, b) => b.score - a.score).map((f) => f.address);
}

/* ---------- 2. rooms ---------- */
const rooms = new Map(); // code -> { code, key, host, phones: [slot0, slot1], timer }
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const parse = (raw) => { try { const m = JSON.parse(raw); return m && typeof m === 'object' ? m : null; } catch { return null; } };

function newCode() {
  let code;
  do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  while (rooms.has(code));
  return code;
}

function hostJoins(ws, query, port) {
  const key = (query.get('key') || '').slice(0, 64);
  if (!key) return ws.close(4000);
  let room = rooms.get(query.get('code') || '');
  if (!room || room.key !== key) {
    const code = newCode();
    room = { code, key, host: null, phones: Array(SLOTS).fill(null), timer: null };
    rooms.set(code, room);
  }
  clearTimeout(room.timer);
  const old = room.host;
  room.host = ws;
  if (old) old.close(4001);
  send(ws, { t: 'room', code: room.code, addresses: lanAddresses(), port });
  room.phones.forEach((p, slot) => {
    if (p?.ws) { send(ws, { t: 'join', slot, name: p.name }); send(p.ws, { t: 'host', on: true }); }
  });

  ws.on('message', (raw) => {
    const m = parse(raw);
    if (m && m.m && room.phones[m.to]) send(room.phones[m.to].ws, m.m);
  });
  ws.on('close', () => {
    if (room.host !== ws) return;
    room.host = null;
    for (const p of room.phones) send(p?.ws, { t: 'host', on: false });
    room.timer = setTimeout(() => {
      rooms.delete(room.code);
      for (const p of room.phones) p?.ws?.close(4004);
    }, KEEP_ROOM_MS);
    room.timer.unref();
  });
}

function phoneJoins(ws, query) {
  const room = rooms.get((query.get('code') || '').toUpperCase());
  const id = (query.get('id') || '').slice(0, 64);
  const name = (query.get('name') || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 10);
  const refuse = (why) => { send(ws, { t: 'nope', why }); ws.close(4004); };
  if (!room || !id) return refuse('noroom');

  // Same phone coming back gets its old seat. Otherwise: an empty seat, then one whose phone is gone.
  let slot = room.phones.findIndex((p) => p?.id === id);
  if (slot < 0) slot = room.phones.findIndex((p) => !p);
  if (slot < 0) slot = room.phones.findIndex((p) => !p.ws);
  if (slot < 0) return refuse('full');

  const old = room.phones[slot];
  const seat = (room.phones[slot] = { id, name: name || `Player ${slot + 1}`, ws });
  if (old?.ws) old.ws.close(4001);
  send(ws, { t: 'joined', slot, name: seat.name, host: !!room.host });
  send(room.host, { t: 'join', slot, name: seat.name });

  ws.on('message', (raw) => {
    const m = parse(raw);
    if (m && room.phones[slot] === seat) send(room.host, { t: 'in', slot, m });
  });
  ws.on('close', () => {
    if (room.phones[slot] !== seat) return; // a newer connection already took over
    seat.ws = null;
    send(room.host, { t: 'leave', slot });
  });
}

export function startServer(port = 3000) {
  const server = createServer(serveFile);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  wss.on('error', () => {}); // the http server reports it
  wss.on('connection', (ws, req) => {
    const query = new URL(req.url, 'http://x').searchParams;
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    if (query.get('role') === 'host') hostJoins(ws, query, server.address().port);
    else phoneJoins(ws, query);
  });
  // A phone that locks or walks off never says goodbye, so check on everyone.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false; ws.ping();
    }
  }, 4000);
  server.on('close', () => clearInterval(beat));
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, () => ok({ server, wss, port: server.address().port }));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 3000;
  try {
    await startServer(port);
    console.log(`\n  GRAVITY TAG is running.\n\n  1. On this computer, open   http://localhost:${port}`);
    console.log('  2. Put both phones on the same wifi and scan the QR code on the screen.\n\n  Press Ctrl+C to stop.\n');
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    console.error(`\n  Port ${port} is already in use. Is the game already running in another window?\n  Close it, or use another port:  PORT=3001 npm start\n`);
    process.exit(1);
  }
}
