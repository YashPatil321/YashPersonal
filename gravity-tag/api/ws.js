/* The relay on Vercel. Everything interesting is in ../relay.js */
import { createServer } from 'node:http';
import { createRelay } from '../relay.js';

const relay = createRelay();
const server = createServer((req, res) => { res.setHeader('cache-control', 'no-store'); res.end('Gravity Tag relay'); });
server.on('upgrade', relay.upgrade);
export default server;
