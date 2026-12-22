/* Runs the big screen: who is playing, whose turn it is to win, and the main loop. */
import { CONFIG as C, COLORS } from './config.js';
import { ARENAS, LOBBY_ARENA } from './arenas.js';
import { Round } from './sim.js';
import { Bot } from './bot.js';
import { Renderer } from './render.js';
import { PhoneLink } from './link.js';
import { startAudio, audioOn, toggleMute, play, setMood } from './audio.js';

const $ = (id) => document.getElementById(id);
const TICK = 1 / 120;
const KNOCKOUT = ['SPLAT!', 'SKEWERED!', 'GRAVITY WINS!', 'POPPED!', 'OOF!', 'GET DUNKED ON!'];
const TIPS = [
  'Left thumb moves you. Swipe on the right to throw your rival.',
  'Just got thrown? Hit DASH right away and it bounces back at them.',
  'The falling streaks show which way each player is being pulled.',
  'You only get a few throws, then they recharge. Make them count.',
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/* A seat is filled by a 'phone', the 'keys' on this computer, a 'bot', or nobody (null). */
const seats = [0, 1].map((i) => ({ i, id: '', kind: null, name: 'CPU', online: false, ready: false, told: '' }));
const bots = [new Bot(0, 0.35), new Bot(1, 0.35)];
const view = new Renderer($('view'));

let phase = 'lobby'; // lobby -> intro -> play -> after -> intro ... -> over
let round = new Round(LOBBY_ARENA, { practice: true });
let wins = [0, 0], order = [], roundNo = 0, champion = null;
let clock = 0, slowmo = 1, count = 0, leftover = 0, last = performance.now();

/* ---------- match flow ---------- */
function goLobby() {
  phase = 'lobby'; champion = null; wins = [0, 0];
  for (const s of seats) { s.ready = false; if (s.kind === 'bot' || (s.kind === 'phone' && !s.online)) emptySeat(s); }
  view.reset(); view.practice = true; round = new Round(LOBBY_ARENA, { practice: true });
  bots.forEach((b) => { b.skill = 0.12; }); // go easy on people who are still learning
  setMood('lobby'); document.body.classList.add('in-lobby'); showSeats();
}
function emptySeat(s) { Object.assign(s, { id: '', kind: null, name: 'CPU', online: false, ready: false, told: '' }); }

function startMatch() {
  wins = [0, 0]; roundNo = 0; champion = null;
  const rest = ARENAS.slice(1).sort(() => Math.random() - 0.5);
  order = [ARENAS[0], ...rest]; // everyone learns in The Box first
  for (const s of seats) { s.ready = false; if (!s.kind) { s.kind = 'bot'; s.name = 'CPU'; } }
  bots.forEach((b) => { b.skill = 0.5; });
  document.body.classList.remove('in-lobby'); view.practice = false;
  nextRound();
}
function nextRound() {
  const steering = round.players.map((p) => [p.steerX, p.steerY]);
  view.reset(); round = new Round(order[roundNo++ % order.length]);
  steering.forEach(([x, y], i) => round.steer(i, x, y));
  phase = 'intro'; clock = 0; count = 4; slowmo = 1; setMood('play');
  view.say(round.arena.name.toUpperCase(), '#ffffff', 1.1, 130);
  view.banner.sub = `Round ${roundNo}`;
}
function endRound() {
  phase = 'after'; clock = 0; slowmo = 0.14; setMood('quiet');
  const w = round.winner;
  if (w === 'draw') return;
  wins[w]++;
  const loser = round.players[1 - w];
  view.focus = { x: loser.x, y: loser.y, zoom: 1.5 };
  tell(w, { t: 'fx', k: 'point' }); tell(1 - w, { t: 'fx', k: 'die' });
}
function endMatch(w) {
  phase = 'over'; clock = 0; champion = w; setMood('lobby'); play('win');
  for (const s of seats) s.ready = s.kind === 'bot';
  view.focus = null;
  view.say(`${seats[w].name.toUpperCase()} WINS`, COLORS.players[w], 1e9, 150);
  view.banner.sub = seats.some((s) => s.kind === 'keys') ? 'Enter to play again, Esc for the lobby' : 'Tap REMATCH on your phone';
}

function setReady(i) {
  const s = seats[i], other = seats[1 - i];
  if (!s.kind || (phase !== 'lobby' && phase !== 'over')) return;
  s.ready = !s.ready;
  if (s.ready) play('count');
  if (s.ready && other.kind && other.ready) startMatch();
  showSeats();
}
function playBot(i) { if (phase === 'lobby' && !seats[1 - i].kind) startMatch(); }

function flow(dt) {
  clock += dt;
  if (phase === 'intro') {
    const now = clock < 1.1 ? 4 : 3 - Math.floor((clock - 1.1) / 0.6);
    if (now === count) return;
    count = now;
    if (count > 0) { view.say(String(count), '#ffffff', 0.6, 260); play('count'); }
    else { view.say('GO!', '#ffffff', 0.6, 260); play('go'); round.live = true; phase = 'play'; tellAll({ t: 'fx', k: 'go' }); }
  } else if (phase === 'play') {
    if (round.winner !== null) endRound();
  } else if (phase === 'after') {
    if (clock > 0.9) slowmo = Math.min(1, slowmo + dt * 1.6);
    if (clock > 0.55 && !view.banner) {
      const w = round.winner;
      if (w === 'draw') view.say('DOUBLE SPLAT', '#ffffff', 2, 130);
      else { view.say(round.word || (round.word = pick(KNOCKOUT)), COLORS.players[w], 2, 150); view.banner.sub = `${seats[w].name} takes the round, ${wins[w]} to ${wins[1 - w]}`; }
    }
    if (clock > 2.4) {
      const w = wins.findIndex((n) => n >= C.WINS_NEEDED);
      if (w >= 0) endMatch(w); else nextRound();
    }
  } else if (phase === 'over') {
    if (Math.random() < dt * 7) {
      const x = 100 + Math.random() * 1280, y = 80 + Math.random() * 380, c = pick([COLORS.players[champion], '#ffffff', COLORS.over]);
      view.burst(x, y, c, 46, 800, { gravity: 500, life: 1.5, size: 10 }); view.ring(x, y, c, 130, 8); view.ripple(x, y, 700);
    }
    if (!seats.some((s) => s.online || s.kind === 'keys')) goLobby();
  }
}

/* ---------- main loop ---------- */
const missing = () => phase !== 'lobby' && phase !== 'over' && seats.find((s) => s.kind === 'phone' && !s.online);

function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.05, (now - last) / 1000); last = now;
  const gone = missing();
  $('pause').hidden = !gone;
  if (gone) { $('pauseTitle').textContent = `${gone.name}'s phone dropped out`; tellPhones(); return; }

  flow(real);
  leftover += real * slowmo;
  while (leftover >= TICK) {
    leftover -= TICK;
    seats.forEach((s, i) => { if (!s.kind || s.kind === 'bot') bots[i].update(round, TICK); });
    round.step(TICK);
    for (const e of round.events) happened(e);
    round.events.length = 0;
  }
  view.update(round, real * slowmo, real);
  view.draw(round, { lobby: phase === 'lobby', seats, wins });
  tellPhones();
}
function happened(e) {
  view.react(e);
  if (phase !== 'lobby' || !['fling', 'land', 'die', 'empty', 'pickupspawn'].includes(e.type)) play(e.type, e);
  if (e.type === 'sudden') setMood('sudden');
  if (e.type === 'fling' || e.type === 'bounceback') tell(e.to, { t: 'fx', k: 'thrown', dir: e.dir });
  if (['bounceback', 'hurt', 'dash', 'empty', 'pickup', 'shieldbreak'].includes(e.type)) tell(e.i, { t: 'fx', k: e.type });
}

/* ---------- phones ---------- */
let addresses = [], addressNo = 0;
const saved = JSON.parse(sessionStorage.getItem('gravity-room') || 'null'); // so a refresh keeps the room and the seats
const save = () => { if (link) sessionStorage.setItem('gravity-room', JSON.stringify({ key: link.key, code: link.code, seats: seats.map((s) => s.id) })); };
const seatOf = (id) => seats.find((s) => s.kind === 'phone' && s.id === id);

const link = new PhoneLink({
  ready() { save(); showJoin(); },
  join(id, name) {
    // Your old seat, or an empty one, or one played by the computer or keyboard, or one whose phone is gone.
    const old = seatOf(id);
    const s = old || (saved?.seats && !seats[saved.seats.indexOf(id)]?.kind && seats[saved.seats.indexOf(id)])
      || seats.find((x) => !x.kind) || seats.find((x) => x.kind !== 'phone') || seats.find((x) => !x.online);
    if (!s) { link.refuse(id, 'full'); return; }
    const isNew = !s.online || !old;
    Object.assign(s, { id, kind: 'phone', name: name || `Player ${s.i + 1}`, online: true, told: '' });
    link.send(id, { t: 'joined', slot: s.i, name: s.name });
    if (isNew) { play('join'); view.burst(round.players[s.i].x, round.players[s.i].y, COLORS.players[s.i], 40, 700); }
    save(); showSeats();
  },
  leave(id) {
    const s = seatOf(id); if (!s) return;
    s.online = false; s.ready = false; round.steer(s.i, 0, 0);
    if (phase === 'lobby') emptySeat(s);
    showSeats();
  },
  input(id, m) { const s = seatOf(id); if (s) input(s.i, m); },
}, saved);
function input(i, m) {
  if (m.t === 'steer') round.steer(i, +m.x || 0, +m.y || 0);
  if (m.t === 'fling') round.fling(i, m.d);
  if (m.t === 'dash') round.dash(i);
  if (m.t === 'ready') setReady(i);
  if (m.t === 'bot') playBot(i);
  if (m.t === 'lobby' && phase === 'over') goLobby();
}
function tell(i, m) { if (seats[i].kind === 'phone' && seats[i].online) link.send(seats[i].id, m); }
function tellAll(m) { tell(0, m); tell(1, m); }
/* Each phone gets a small status message, only when something on it changed. */
function tellPhones() {
  seats.forEach((s, i) => {
    if (s.kind !== 'phone' || !s.online) return;
    const p = round.players[i], other = seats[1 - i];
    const m = {
      t: 'ui', phase: missing() ? 'pause' : phase, ready: s.ready, alone: !other.kind, rival: other.name, rivalReady: other.ready,
      hearts: p.hearts, throws: Math.floor(p.charges), max: C.FLING_CHARGES, dash: p.dashCooldown <= 0, over: p.over, won: champion === i, wins: wins[i], lost: wins[1 - i],
    };
    const str = JSON.stringify(m);
    if (str !== s.told) { s.told = str; tell(i, m); }
  });
}

/* ---------- lobby panel ---------- */
function joinURL() {
  const base = addresses.length ? `http://${addresses[addressNo]}:${location.port}` : location.origin;
  return `${base}/play#${link.code}`;
}
function showJoin() {
  const qr = qrcode(0, 'M'); qr.addData(joinURL()); qr.make();
  $('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
  $('url').textContent = joinURL().replace(/^https?:\/\//, '').replace(/#.*/, '');
  $('code').textContent = link.code;
}
function showSeats() {
  for (const s of seats) {
    const el = $(`seat${s.i}`);
    el.className = `${s.kind ? 'on' : ''} ${s.ready ? 'ready' : ''}`;
    el.children[0].textContent = s.kind ? s.name : `Player ${s.i + 1}`;
    el.children[1].textContent = !s.kind ? 'Waiting for a phone' : s.ready ? 'Ready!' : s.kind === 'keys' ? 'Press Enter when ready' : 'Tap READY to start';
  }
}
let tip = 0;
function nextTip() {
  const extra = addresses.length > 1 ? ['Phone can’t open the page? Press N to try another address.'] : [];
  const all = [...TIPS, 'No phone? Press K to play on this keyboard.', ...extra];
  $('tip').textContent = all[tip++ % all.length];
}

/* ---------- this computer's keyboard, buttons and mouse ---------- */
const held = new Set();
const FLING_KEYS = { KeyI: 'u', KeyK: 'd', KeyJ: 'l', KeyL: 'r' };
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyM') { $('sound').click(); return; }
  if (startAudio()) soundLabel();
  const me = seats.find((s) => s.kind === 'keys');
  if (e.code === 'KeyF') { $('full').click(); return; }
  if (e.code === 'KeyN' && addresses.length > 1 && phase === 'lobby') { addressNo = (addressNo + 1) % addresses.length; showJoin(); return; }
  if (!me) {
    const free = [...seats].reverse().find((s) => !s.kind);
    if (e.code === 'KeyK' && phase === 'lobby' && free) { Object.assign(free, { kind: 'keys', name: 'Keyboard' }); play('join'); $('tip').textContent = 'WASD moves you, IJKL throws your rival, Space dashes.'; showSeats(); }
    return;
  }
  held.add(e.code); steerKeys(me.i);
  if (FLING_KEYS[e.code]) round.fling(me.i, FLING_KEYS[e.code]);
  if (e.code === 'Space') { e.preventDefault(); round.dash(me.i); }
  if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON') { if (!seats[1 - me.i].kind) playBot(me.i); else setReady(me.i); }
  if (e.code === 'Escape') { if (phase === 'lobby') { emptySeat(me); showSeats(); } else goLobby(); }
});
addEventListener('keyup', (e) => { held.delete(e.code); const me = seats.find((s) => s.kind === 'keys'); if (me) steerKeys(me.i); });
addEventListener('blur', () => { held.clear(); const me = seats.find((s) => s.kind === 'keys'); if (me) steerKeys(me.i); });
function steerKeys(i) { round.steer(i, held.has('KeyD') - held.has('KeyA'), held.has('KeyS') - held.has('KeyW')); }

const soundLabel = () => setTimeout(() => { $('sound').textContent = audioOn() ? 'Mute' : 'Turn sound on'; }, 80);
$('sound').onclick = (e) => { if (!startAudio()) toggleMute(); soundLabel(); e.target.blur(); };
$('full').onclick = (e) => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); e.target.blur(); };
$('toLobby').onclick = goLobby;
addEventListener('pointerdown', (e) => { if (e.target !== $('sound') && startAudio()) soundLabel(); });
let idle;
const awake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2500); };
addEventListener('pointermove', awake); awake();
for (const t of ['pointermove', 'pointerdown', 'keydown', 'focus']) addEventListener(t, () => link.wake());

window.gravity = { get round() { return round; }, get phase() { return phase; }, get wins() { return wins; }, seats, view, link, C }; // for poking at in the console
goLobby(); nextTip(); setInterval(() => phase === 'lobby' && nextTip(), 6000);
// Running on this computer? Then the QR code needs its wifi address, because "localhost" means nothing to a phone.
if (['localhost', '127.0.0.1'].includes(location.hostname)) fetch('lan.json').then((r) => r.json()).then((a) => { addresses = a; showJoin(); }).catch(() => {});
document.fonts.load('900 40px Unbounded').finally(() => requestAnimationFrame(frame));
