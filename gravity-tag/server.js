/* Runs Gravity Tag on your own computer. It hands out the files in public/ and starts the relay (relay.js).
   The game itself runs on the big screen (public/js/sim.js), not here. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRelay } from './relay.js';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

async function serveFile(req, res) {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch { res.writeHead(400).end(); return; }
  if (path === '/lan.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(lanAddresses()));
    return;
  }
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

/* `relays` is only more than one in the tests, to act like Vercel running several copies. */
export function startServer(port = 3000, relays = [createRelay()]) {
  const server = createServer(serveFile);
  server.on('upgrade', (req, socket, head) => {
    if (!req.url.startsWith('/api/ws')) { socket.destroy(); return; }
    relays[Math.floor(Math.random() * relays.length)].upgrade(req, socket, head);
  });
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, () => ok({ server, relays, port: server.address().port }));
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
