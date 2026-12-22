/* The phone controller. It only sends what your thumbs do; the big screen decides what happens. */
import { COLORS } from './config.js';

const $ = (id) => document.getElementById(id);
const memory = (box) => ({ get: (k) => { try { return box().getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { box().setItem(k, v); } catch { /* private tab */ } } });
const keep = memory(() => localStorage), tab = memory(() => sessionStorage);

let id = keep.get('gravity-id');
if (!id) { id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); keep.set('gravity-id', id); }
let code = location.hash.slice(1).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
let ws = null, wanted = false, retry = null, slot = 0, hostHere = true;

const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const buzz = (n) => { try { navigator.vibrate?.(n); } catch { /* iPhones cannot */ } }; // Android only
const cover = (text) => { $('cover').hidden = !text; $('coverText').textContent = text || ''; };

/* ---------- joining ---------- */
$('name').value = keep.get('gravity-name'); $('code').value = code; $('code').hidden = !!code;
$('join').onsubmit = (e) => {
  e.preventDefault();
  code = $('code').value.toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { $('error').textContent = 'The room code is the 4 letters on the big screen.'; $('code').hidden = false; $('code').focus(); return; }
  keep.set('gravity-name', $('name').value.trim()); document.activeElement?.blur();
  if (navigator.userAgent.includes('Android')) document.documentElement.requestFullscreen?.().catch(() => {});
  start();
};
function start() {
  history.replaceState(null, '', `#${code}`); tab.set('gravity-in', code);
  wanted = true; $('join').hidden = true; $('error').textContent = ''; cover('Connecting…'); connect(); stayAwake();
}
function backToJoin(why) {
  wanted = false; tab.set('gravity-in', ''); cover(''); $('pad').hidden = true; $('join').hidden = false; $('code').hidden = false; $('error').textContent = why;
}
function connect() {
  clearTimeout(retry);
  if (ws && ws.readyState < 2) return;
  const q = new URLSearchParams({ role: 'phone', code, id, name: keep.get('gravity-name') });
  const w = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?${q}`);
  w.onmessage = (e) => { if (ws === w) message(JSON.parse(e.data)); };
  w.onclose = (e) => {
    if (ws !== w || !wanted) return;
    letGo();
    if (e.code === 4001) { backToJoin('This phone joined from another tab.'); return; }
    if (e.code === 4004) { backToJoin('That room has closed. Check the code on the big screen.'); return; }
    cover('Reconnecting…'); retry = setTimeout(connect, 700);
  };
}
function message(m) {
  if (m.t === 'nope') backToJoin(m.why === 'full' ? 'Two players are already in this room.' : 'No room with that code. Check the big screen.');
  if (m.t === 'joined') {
    slot = m.slot; hostHere = m.host; $('me').textContent = m.name;
    document.documentElement.style.setProperty('--me', COLORS.players[slot]);
    document.documentElement.style.setProperty('--them', COLORS.players[1 - slot]);
    $('pad').hidden = false; cover(hostHere ? '' : 'Waiting for the big screen…');
  }
  if (m.t === 'host') { hostHere = m.on; cover(m.on ? '' : 'Waiting for the big screen…'); }
  if (m.t === 'ui') show(m);
  if (m.t === 'fx') effect(m);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); else if (wanted) { connect(); stayAwake(); } });
async function stayAwake() { try { await navigator.wakeLock?.request('screen'); } catch { /* needs https, touching the screen keeps it on anyway */ } }

/* ---------- what the phone shows ---------- */
function show(m) {
  $('hearts').textContent = '♥'.repeat(Math.max(0, m.hearts));
  $('pips').innerHTML = Array.from({ length: m.max }, (_, i) => `<i class="${i < m.throws ? 'on' : ''}"></i>`).join('');
  $('throw').className = `${m.throws < 1 ? 'empty' : ''} ${m.over ? 'over' : ''}`;
  $('throwLabel').textContent = m.over ? 'Next throw is MEGA' : m.throws < 1 ? 'Recharging' : `Swipe to throw ${m.alone ? 'your rival' : m.rival}`;
  $('dash').classList.toggle('wait', !m.dash);
  const waiting = m.phase === 'lobby' || m.phase === 'over';
  $('bar').classList.toggle('show', waiting);
  $('ready').hidden = m.phase === 'lobby' && m.alone;
  $('bot').hidden = !(m.phase === 'lobby' && m.alone);
  $('lobby').hidden = m.phase !== 'over';
  $('ready').textContent = m.ready ? `Waiting for ${m.rival}` : m.phase === 'over' ? 'Rematch' : 'Ready';
  $('ready').classList.toggle('on', m.ready);
  $('note').textContent = m.phase === 'over' ? (m.won ? 'You win!' : 'You lose')
    : m.phase === 'pause' ? 'Paused' : m.phase === 'lobby' ? (m.alone ? 'Practice while you wait' : m.rivalReady ? `${m.rival} is ready` : 'Practice, then hit Ready') : `${m.wins} : ${m.lost}`;
}
const TURN = { u: 0, r: 90, d: 180, l: 270 };
function replay(el, name) { el.classList.remove(name); void el.offsetWidth; el.classList.add(name); }
function glow(color) { document.body.style.setProperty('--fx', color); replay(document.body, 'fx'); }
function effect(m) {
  if (m.k === 'thrown') { glow(COLORS.players[1 - slot]); buzz(35); }
  if (m.k === 'bounceback') { glow('#ffffff'); buzz([20, 30, 60]); }
  if (m.k === 'hurt') { glow(COLORS.danger); replay(document.body, 'shake'); buzz(160); }
  if (m.k === 'die') { glow(COLORS.danger); replay(document.body, 'shake'); buzz([250, 60, 250]); }
  if (m.k === 'point') { glow(COLORS.players[slot]); buzz([60, 60, 60]); }
  if (m.k === 'pickup' || m.k === 'shieldbreak') { glow(m.k === 'pickup' ? COLORS.over : COLORS.shield); buzz(40); }
  if (m.k === 'empty') buzz(12);
}

/* ---------- left thumb: a stick that appears wherever you put your thumb ---------- */
let stickTouch = null, ox = 0, oy = 0, sentX = 0, sentY = 0, sentAt = 0, later = null;
const REACH = 56;
function steer(x, y, now = false) {
  clearTimeout(later);
  if (x === sentX && y === sentY) return;
  const wait = 25 - (performance.now() - sentAt);
  if (!now && wait > 0) { later = setTimeout(() => steer(x, y, true), wait); return; }
  sentX = x; sentY = y; sentAt = performance.now(); send({ t: 'steer', x, y });
}
function moveStick(e) {
  let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy);
  if (d > REACH) { // drag the centre along, so turning around is instant
    ox += dx * (1 - REACH / d); oy += dy * (1 - REACH / d); dx *= REACH / d; dy *= REACH / d;
  }
  const b = $('stick').getBoundingClientRect();
  $('stick').style.setProperty('--ox', `${ox - b.left}px`); $('stick').style.setProperty('--oy', `${oy - b.top}px`);
  $('knob').style.left = `${ox + dx - b.left}px`; $('knob').style.top = `${oy + dy - b.top}px`;
  steer(+(dx / REACH).toFixed(2), +(dy / REACH).toFixed(2));
}
function letGo() {
  stickTouch = null; steer(0, 0, true);
  for (const v of ['--ox', '--oy']) $('stick').style.removeProperty(v);
  $('knob').style.left = $('knob').style.top = '';
}
$('stick').addEventListener('pointerdown', (e) => { if (stickTouch !== null) return; stickTouch = e.pointerId; $('stick').setPointerCapture(e.pointerId); ox = e.clientX; oy = e.clientY; moveStick(e); });
$('stick').addEventListener('pointermove', (e) => { if (e.pointerId === stickTouch) moveStick(e); });
for (const t of ['pointerup', 'pointercancel']) $('stick').addEventListener(t, (e) => { if (e.pointerId === stickTouch) letGo(); });

/* ---------- right thumb: swipe to throw. Fires during the swipe, not after, so it feels instant ---------- */
const swipes = new Map(), SWIPE = 26;
$('throw').addEventListener('pointerdown', (e) => { $('throw').setPointerCapture(e.pointerId); swipes.set(e.pointerId, { x: e.clientX, y: e.clientY, last: '' }); });
$('throw').addEventListener('pointermove', (e) => {
  const s = swipes.get(e.pointerId); if (!s) return;
  const dx = e.clientX - s.x, dy = e.clientY - s.y;
  if (Math.hypot(dx, dy) < SWIPE) return;
  const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'd' : 'u');
  s.x = e.clientX; s.y = e.clientY;
  if (d === s.last) return; // one long swipe is one throw; change direction for another
  s.last = d; send({ t: 'fling', d }); buzz(15);
  $('arrow').style.setProperty('--turn', `${TURN[d]}deg`); $('arrow').classList.remove('go'); void $('arrow').getBoundingClientRect(); $('arrow').classList.add('go');
});
for (const t of ['pointerup', 'pointercancel']) $('throw').addEventListener(t, (e) => swipes.delete(e.pointerId));

$('dash').addEventListener('pointerdown', (e) => { e.preventDefault(); send({ t: 'dash' }); buzz(15); $('dash').classList.add('down'); });
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) $('dash').addEventListener(t, () => $('dash').classList.remove('down'));
$('ready').onclick = () => send({ t: 'ready' });
$('bot').onclick = () => send({ t: 'bot' });
$('lobby').onclick = () => send({ t: 'lobby' });

// Stop the browser from scrolling, zooming or going back while you play.
document.addEventListener('touchstart', (e) => { if (!$('pad').hidden && !e.target.closest('#bar')) e.preventDefault(); }, { passive: false });
for (const t of ['gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault());

if (code && tab.get('gravity-in') === code) start(); // the page was refreshed mid-game
