/* The phone controller. It only sends what your thumbs do; the big screen decides what happens. */
import { KINDS, SEAT_COLORS, TITANS } from './config.js';
import { newId, wsURL, MAX_AGE } from './link.js';

const $ = (id) => document.getElementById(id);
const memory = (box) => ({ get: (k) => { try { return box().getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { box().setItem(k, v); } catch { /* private tab */ } } });
const keep = memory(() => localStorage), tab = memory(() => sessionStorage);

let id = keep.get('stomp-id');
if (!id) { id = newId(); keep.set('stomp-id', id); }
let code = location.hash.slice(1).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
let ws = null, next = null, wanted = false, retry = null, slot = 0, seated = false, lostAt = 0;

const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const buzz = (n) => { try { navigator.vibrate?.(n); } catch { /* iPhones cannot */ } }; // Android only
const cover = (text) => { $('cover').hidden = !text; $('coverText').textContent = text || ''; };

/* ---------- joining ---------- */
$('name').value = keep.get('stomp-name'); $('code').value = code; $('code').hidden = !!code;
$('join').onsubmit = (e) => {
  e.preventDefault();
  code = $('code').value.toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { $('error').textContent = 'The room code is the 4 letters on the big screen.'; $('code').hidden = false; $('code').focus(); return; }
  keep.set('stomp-name', $('name').value.trim()); document.activeElement?.blur();
  if (navigator.userAgent.includes('Android')) document.documentElement.requestFullscreen?.().catch(() => {});
  start();
};
function start() {
  history.replaceState(null, '', `#${code}`); tab.set('stomp-in', code);
  wanted = true; seated = false; lostAt = Date.now(); $('join').hidden = true; $('error').textContent = ''; cover('Connecting…'); connect(); stayAwake();
}
function backToJoin(why) {
  wanted = false; ws?.close(); tab.set('stomp-in', ''); cover(''); $('pad').hidden = true; $('join').hidden = false; $('code').hidden = false; $('error').textContent = why;
}
/* ws is the connection in use. next is a fresh one being opened, which takes over once it is ready:
   online, connections are cut after 5 minutes, and this way you never notice. */
function connect() {
  clearTimeout(retry);
  if (next || !wanted) return;
  const w = next = new WebSocket(wsURL({ role: 'phone', code, id, name: keep.get('stomp-name') }));
  w.born = Date.now();
  const slow = setTimeout(() => w.close(), 8000);
  w.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'ready') { clearTimeout(slow); next = null; const old = ws; ws = w; old?.close(); }
    else if (ws === w) message(m);
  };
  w.onclose = (e) => {
    clearTimeout(slow);
    if (next === w) next = null;
    if (!wanted) return;
    if (ws === w) {
      if (next && e.code === 4001) return; // our own fresh connection is taking over
      ws = null; lostAt = Date.now(); letGo();
      if (e.code === 4001) { backToJoin('This phone joined from another tab.'); return; }
      if (e.code === 4006) return;
    }
    if (ws) return; // the fresh one failed but the old one still works. tick() tries again
    // The big screen may be refreshing, or on another copy of the relay for a moment, so keep trying.
    if (Date.now() - lostAt > (seated ? 120000 : 20000)) { backToJoin(seated ? 'The big screen is gone. Check it and join again.' : 'No room with that code. Check the big screen.'); return; }
    cover(!seated ? 'Connecting…' : e.code === 4005 || e.code === 4004 ? 'Waiting for the big screen…' : 'Reconnecting…');
    retry = setTimeout(connect, 600);
  };
}
setInterval(() => { if (wanted && ws?.readyState === 1 && Date.now() - ws.born > MAX_AGE) connect(); }, 2000);
function message(m) {
  if (m.t === 'nope') backToJoin('Two players are already in this room.');
  if (m.t === 'joined') {
    slot = m.slot; seated = true; $('me').textContent = m.name;
    document.documentElement.style.setProperty('--me', SEAT_COLORS[slot]);
    $('pad').hidden = false; cover('');
    send({ t: 's', x: sentX, y: sentY });
  }
  if (m.t === 'ui') show(m);
  if (m.t === 'fx') effect(m);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); else if (wanted) { if (ws?.readyState !== 1) { lostAt = Date.now(); connect(); } stayAwake(); } });
async function stayAwake() { try { await navigator.wakeLock?.request('screen'); } catch { /* needs https, touching the screen keeps it on anyway */ } }

/* ---------- what the phone shows ---------- */
$('picker').innerHTML = KINDS.map((k) => `<button data-k="${k}" style="--k:${TITANS[k].color}"><img src="img/${k}.webp" alt=""><b>${TITANS[k].name}</b></button>`).join('');
$('picker').onclick = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k) { send({ t: 'pick', k }); buzz(15); } };
const key = (b) => document.querySelector(`[data-b=${b}]`);
function show(m) {
  const t = TITANS[m.titan], waiting = m.phase === 'lobby' || m.phase === 'over'; document.documentElement.style.setProperty('--t', t.color);
  $('hp').firstChild.style.transform = `scaleX(${m.hp})`; $('hp').classList.toggle('low', m.hp < 0.28);
  key('special').querySelector('.fill').style.transform = `scaleY(${m.meter / 100})`; key('special').classList.toggle('full', m.meter >= 100); $('move').textContent = t.special;
  $('grab').textContent = m.hold ? 'Throw' : 'Grab'; key('dash').classList.toggle('wait', !m.dash);
  $('pad').classList.toggle('choosing', waiting); for (const b of $('picker').children) b.classList.toggle('on', b.dataset.k === m.titan);
  $('mash').hidden = !m.mash; if (m.mash) $('mash').firstChild.textContent = m.mash === 'held' ? 'Break free' : 'Mash!';
  $('bar').classList.toggle('show', waiting); $('ready').hidden = m.phase === 'lobby' && m.alone; $('bot').hidden = !(m.phase === 'lobby' && m.alone); $('lobby').hidden = m.phase !== 'over';
  $('ready').textContent = m.ready ? `Waiting for ${m.rival}` : m.phase === 'over' ? 'Rematch' : 'Ready'; $('ready').classList.toggle('on', m.ready);
  $('note').textContent = m.phase === 'over' ? (m.won ? 'You win!' : 'You lose') : m.phase === 'pause' ? 'Paused' : m.phase === 'lobby' ? (m.alone ? 'Practice time' : m.rivalReady ? `${m.rival} is ready` : 'Practice time') : `${m.wins} : ${m.lost}`;
}
function replay(el, name) { el.classList.remove(name); void el.offsetWidth; el.classList.add(name); }
function glow(color) { document.body.style.setProperty('--fx', color); replay(document.body, 'fx'); }
function effect(m) {
  if (m.k === 'hit') buzz(m.big ? 60 : 22);
  if (m.k === 'hurt') { glow('#ff3b2f'); if (m.big) replay(document.body, 'shake'); buzz(m.big ? 170 : 60); }
  if (m.k === 'die') { glow('#ff3b2f'); replay(document.body, 'shake'); buzz([250, 60, 350]); }
  if (m.k === 'point' || m.k === 'full') { glow(SEAT_COLORS[slot]); buzz([50, 50, 50]); }
  if (m.k === 'clash') buzz([80, 40, 80]); if (m.k === 'slam') buzz(90); if (m.k === 'rumble') buzz(45); if (m.k === 'roar') buzz([30, 20, 260]); if (m.k === 'no') buzz(12);
}

/* ---------- left thumb: a stick that appears wherever you put your thumb ---------- */
let stickTouch = null, ox = 0, oy = 0, sentX = 0, sentY = 0, sentAt = 0, later = null;
const REACH = 56;
function steer(x, y, now = false) {
  clearTimeout(later);
  if (x === sentX && y === sentY) return;
  const wait = 25 - (performance.now() - sentAt);
  if (!now && wait > 0) { later = setTimeout(() => steer(x, y, true), wait); return; }
  sentX = x; sentY = y; sentAt = performance.now(); send({ t: 's', x, y });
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

/* ---------- right thumb: the four buttons. They fire the moment you touch them, and you can slide from one to another ---------- */
const touching = new Map();
function touch(e) {
  const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-b]') || null, was = touching.get(e.pointerId); if (b === was) return;
  was?.classList.remove('down'); touching.set(e.pointerId, b); if (b) { b.classList.add('down'); send({ t: 'b', b: b.dataset.b }); buzz(12); }
}
$('keys').addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId); touching.set(e.pointerId, null); touch(e); });
addEventListener('pointermove', (e) => { if (touching.has(e.pointerId)) touch(e); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { touching.get(e.pointerId)?.classList.remove('down'); touching.delete(e.pointerId); $('mash').classList.remove('down'); });
$('mash').addEventListener('pointerdown', (e) => { e.preventDefault(); send({ t: 'b', b: 'smash' }); buzz(10); $('mash').classList.add('down'); });
$('ready').onclick = () => send({ t: 'ready' });
$('bot').onclick = () => send({ t: 'bot' });
$('lobby').onclick = () => send({ t: 'lobby' });

// Stop the browser from scrolling, zooming or going back while you play.
document.addEventListener('touchstart', (e) => { if (!$('pad').hidden && !e.target.closest('#bar, #picker')) e.preventDefault(); }, { passive: false });
for (const t of ['gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault());

if (code && tab.get('stomp-in') === code) start(); // the page was refreshed mid-game
