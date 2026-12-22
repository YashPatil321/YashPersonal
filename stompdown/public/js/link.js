/* The big screen's connection to the phones.

   Online, the relay can be running as several copies and each connection is cut after 5 minutes. So this keeps
   a connection to every copy it finds, and opens a fresh one before an old one runs out. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O, they look like 1 and 0
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => LETTERS[b % LETTERS.length]).join('');
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
export const wsURL = (query) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws?${new URLSearchParams(query)}`;
export const MAX_AGE = Number(new URLSearchParams(location.search).get('age')) || 200000; // swap connections after this many ms

export class PhoneLink {
  /* on = { ready(code), join(id, name), leave(id), input(id, message) } */
  constructor(on, saved) {
    this.on = on;
    this.key = saved?.key || newId(); this.code = saved?.code || newCode();
    this.socks = [];       // open connections, newest last
    this.via = new Map();  // phone id -> the connection it is on
    this.opening = 0; this.scoutAt = 0; this.gap = 3000; this.lastUsed = Date.now(); this.asleep = false;
    this.open();
    setInterval(() => this.tick(), 1000);
  }

  open(scouting = false) {
    const query = { role: 'host', code: this.code, key: this.key };
    if (scouting) query.have = this.socks.map((s) => s.copy).join('.');
    const ws = new WebSocket(wsURL(query)), code = this.code;
    ws.born = Date.now(); this.opening++;
    let settled = false; const settle = () => { if (!settled) { settled = true; this.opening--; } };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (code !== this.code) return ws.close();
      if (m.t === 'taken') { if (!this.via.size) { this.code = newCode(); this.socks.forEach((s) => s.close()); } return; }
      if (m.t === 'ready') {
        settle(); ws.copy = m.copy;
        const older = this.socks.filter((s) => s.copy === ws.copy);
        this.socks.push(ws);
        for (const [id, s] of this.via) if (older.includes(s)) this.via.set(id, ws);
        setTimeout(() => older.forEach((s) => s.close()), 1000);
        this.on.ready(this.code);
      }
      if (m.t === 'join') { this.via.set(m.id, ws); this.lastUsed = Date.now(); this.gap = 3000; this.on.join(m.id, m.name); }
      if (m.t === 'in' && this.via.has(m.id)) { if (this.via.get(m.id).copy === ws.copy) this.on.input(m.id, m.m); }
      if (m.t === 'leave' && this.via.get(m.id)?.copy === ws.copy) { this.via.delete(m.id); this.gap = 3000; this.on.leave(m.id); }
    };
    ws.onclose = () => {
      settle();
      this.socks = this.socks.filter((s) => s !== ws);
      const twin = this.socks.find((s) => s.copy === ws.copy);
      for (const [id, s] of [...this.via]) {
        if (s !== ws) continue;
        if (twin) this.via.set(id, twin); else { this.via.delete(id); this.on.leave(id); }
      }
    };
  }

  tick() {
    if (this.asleep) return;
    const now = Date.now();
    if (now - this.lastUsed > 3600e3 && !this.via.size) { this.asleep = true; this.socks.forEach((s) => s.close()); return; } // nobody is here
    if (this.opening) return;
    if (!this.socks.length || now - this.socks[this.socks.length - 1].born > MAX_AGE) { this.open(); return; }
    if (this.via.size < 2 && this.socks.length < 5 && now > this.scoutAt) { this.scoutAt = now + this.gap; this.gap = Math.min(10000, this.gap * 1.3); this.open(true); }
  }
  wake() { this.lastUsed = Date.now(); if (this.asleep) { this.asleep = false; this.open(); } }

  send(id, m) { const ws = this.via.get(id); if (ws?.readyState === 1) ws.send(JSON.stringify({ to: id, m })); }
  refuse(id, why) { const ws = this.via.get(id); if (ws?.readyState === 1) { ws.send(JSON.stringify({ to: id, m: { t: 'nope', why } })); ws.send(JSON.stringify({ to: id, bye: 1 })); } this.via.delete(id); }
}
