/* The relay: passes messages between a big screen and the phones in its room. It knows nothing about the game.
   Used by server.js (on your computer) and api/ws.js (on the internet, on Vercel).

   Vercel can run several copies of this at once, and cuts every connection after 5 minutes. So the big screen
   connects to every copy it can find (see public/js/link.js), and everyone reconnects before time runs out. */
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';

const MAX_PHONES = 8; // seats are handed out by the big screen, this only stops floods
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const parse = (raw) => { try { const m = JSON.parse(raw); return m && typeof m === 'object' ? m : null; } catch { return null; } };

export function createRelay() {
  const copy = randomUUID().slice(0, 8); // which copy of the relay this is
  const rooms = new Map(); // code -> { key, hosts: [sockets, newest last], phones: Map(id -> socket) }
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  function hostJoins(ws, query, code) {
    const key = (query.get('key') || '').slice(0, 64);
    if (!key) return ws.close(4000);
    if ((query.get('have') || '').split('.').includes(copy)) { send(ws, { t: 'dup' }); return ws.close(4003); }
    let room = rooms.get(code);
    if (room && room.key !== key) { send(ws, { t: 'taken' }); return ws.close(4009); }
    if (!room) rooms.set(code, (room = { key, hosts: [], phones: new Map() }));
    room.hosts.push(ws);
    send(ws, { t: 'ready', copy });
    ws.on('message', (raw) => {
      const m = parse(raw);
      if (m?.t === 'ping') return send(ws, { t: 'pong' });
      const phone = m && room.phones.get(m.to);
      if (!phone) return;
      if (m.m) send(phone, m.m);
      if (m.bye) phone.close(4006);
    });
    ws.on('close', () => {
      room.hosts = room.hosts.filter((h) => h !== ws);
      if (room.hosts.length) return;
      if (rooms.get(code) === room) rooms.delete(code);
      for (const p of room.phones.values()) p.close(4005); // they will look for the big screen again
    });
  }

  function phoneJoins(ws, query, code) {
    const room = rooms.get(code), id = (query.get('id') || '').slice(0, 64);
    if (!room || !id || (room.phones.size >= MAX_PHONES && !room.phones.has(id))) { send(ws, { t: 'nohost' }); return ws.close(4004); }
    const name = (query.get('name') || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 10);
    const old = room.phones.get(id), host = () => room.hosts[room.hosts.length - 1];
    room.phones.set(id, ws);
    old?.close(4001);
    send(ws, { t: 'ready' });
    send(host(), { t: 'join', id, name });
    ws.on('message', (raw) => {
      const m = parse(raw);
      if (m && room.phones.get(id) === ws) send(host(), { t: 'in', id, m });
    });
    ws.on('close', () => {
      if (room.phones.get(id) !== ws) return; // a newer connection already took over
      room.phones.delete(id);
      send(host(), { t: 'leave', id });
    });
  }

  wss.on('connection', (ws, req) => {
    const query = new URL(req.url, 'http://x').searchParams, code = (query.get('code') || '').toUpperCase();
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    if (!/^[A-Z]{4}$/.test(code)) return ws.close(4000);
    if (query.get('role') === 'host') hostJoins(ws, query, code); else phoneJoins(ws, query, code);
  });
  // A phone that locks or walks off never says goodbye, so check on everyone.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false; ws.ping();
    }
  }, 4000);
  beat.unref();
  return { copy, wss, upgrade: (req, socket, head) => wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req)) };
}
