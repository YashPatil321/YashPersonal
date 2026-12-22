/* Runs the big screen: who is playing, the rounds, and the main loop. */
import { C, KINDS, TITANS, SEAT_COLORS } from './config.js';
import { Fight } from './sim.js';
import { Bot } from './bot.js';
import { View } from './view.js';
import { prebuild } from './monsters.js';
import { PhoneLink } from './link.js';
import { startAudio, audioOn, toggleMute, play, setMood, hush } from './audio.js';

const $ = (id) => document.getElementById(id), pick = (a) => a[Math.floor(Math.random() * a.length)];
const TICK = 1 / 90, LOOKS = ['dusk', 'night', 'dawn'];
const KNOCKOUT = ['Flattened!', 'Demolished!', 'Stomped!', 'Leveled!', 'Wrecked!'];
const TIPS = [
  'SMASH three times in a row. The third hit sends them flying.',
  'GRAB your rival and throw them through a building. It hurts more.',
  'Nobody close? GRAB rips up the city, and pressing it again throws it.',
  'Swing at a flying rock with good timing and it goes straight back.',
  'Breaking buildings and landing hits fills your special.',
  'DASH makes you untouchable for a moment. Go through attacks, not away.',
  'Fuel tanks explode. Make sure your rival is the one next to them.',
  'A beam of blue light? First one there gets a full special.',
];

/* A seat is filled by a 'phone', the 'keys' on this computer, a 'bot', or nobody (null). */
const seats = [0, 1].map((i) => ({ i, id: '', kind: null, name: 'CPU', online: false, ready: false, told: '', titan: KINDS[i] }));
const bots = [new Bot(0, 0.3), new Bot(1, 0.3)];
let view; try { view = new View($('view')); } catch (e) { $('nogl').hidden = false; throw e; }

let phase = 'lobby'; // lobby -> intro -> play -> after -> intro ... -> over
let fight, wins = [0, 0], roundNo = 0, champion = null, totals = [], looks = LOOKS;
let clock = 0, slow = 1, freeze = 0, beat = 0, last = performance.now(), full = [false, false];
const seed = () => Math.floor(Math.random() * 1e9);

/* ---------- match flow ---------- */
function setPhase(p) { phase = p; clock = 0; beat = 0; document.body.classList.toggle('in-lobby', p === 'lobby'); document.body.classList.toggle('fighting', p === 'play' || p === 'after'); }
function newFight(practice, look) {
  hush(); const old = fight?.p.map((p) => [p.sx, p.sz]); fight = new Fight({ kinds: seats.map((s) => s.titan), seed: seed(), practice }); old?.forEach(([x, z], i) => fight.steer(i, x, z));
  view.newRound(fight, look); view.moods = [null, null]; view.film = false; full = [false, false]; freeze = 0; slow = 1; setDamage(true);
}
function emptySeat(s) { Object.assign(s, { id: '', kind: null, name: 'CPU', online: false, ready: false, told: '' }); }
function goLobby() {
  setPhase('lobby'); champion = null; wins = [0, 0]; say(''); card(null); $('over').hidden = true;
  for (const s of seats) { s.ready = false; if (s.kind === 'bot' || (s.kind === 'phone' && !s.online)) emptySeat(s); }
  newFight(true, 'dusk'); view.side = 0.37; view.calm = true; view.cut = true; bots.forEach((b) => { b.skill = 0.12; }); setMood('lobby'); showSeats();
}
function startMatch() {
  wins = [0, 0]; roundNo = 0; champion = null; $('over').hidden = true; totals = seats.map(() => ({ dealt: 0, smashed: 0, best: 0 })); looks = [...LOOKS].sort(() => Math.random() - 0.5);
  for (const s of seats) { s.ready = false; if (!s.kind) { s.kind = 'bot'; s.name = 'CPU'; s.titan = pick(KINDS.filter((k) => k !== seats[1 - s.i].titan)); } }
  bots.forEach((b) => { b.skill = 0.5; }); view.side = 0; view.calm = false; nextRound();
}
function nextRound() {
  newFight(false, looks[roundNo % 3]); roundNo++; setPhase('intro'); setMood('play'); say(''); view.cut = true; view.film = roundNo === 1;
  if (roundNo > 1) { clock = 3.7; view.pan = null; }
}
const hero = (i, dist = 25, high = 0.1, low = 4.6) => (t) => { const p = fight.p[i]; return { x: p.x, y: low, z: p.z, dist, high, yaw: Math.sin(p.face) * 0.75 + Math.sin(t * 0.35) * 0.12, rate: 5 }; };
function intro() { // each monster gets its moment, then the countdown
  const on = (n, at, what) => { if (beat === n && clock >= at) { beat++; what(); } };
  if (roundNo > 1 && beat === 0) beat = 4;
  const show = (i) => { view.pan = hero(i); view.cut = true; const s = seats[i], t = TITANS[s.titan]; card(i, t.name, `${s.name}'s ${t.tag.toLowerCase()}`, t.color); };
  const shout = (i) => { view.moods[i] = 'roar'; play('roar', { kind: seats[i].titan }); view.bump(0.55); const p = fight.p[i]; view.fx.dustPuff(p.x, 0.4, p.z, 24, 4, 20); view.fx.ring(p.x, p.z, 17, TITANS[seats[i].titan].color, 0.7); view.world.kick(p.x, p.z, 9, 9); tell(i, { t: 'fx', k: 'roar' }); };
  on(0, 0, () => show(0)); on(1, 0.35, () => shout(0));
  on(2, 1.85, () => { view.moods[0] = null; show(1); }); on(3, 2.2, () => shout(1));
  on(4, 3.7, () => { view.moods = [null, null]; card(null); view.pan = null; view.cut = true; view.film = false; say(wins[0] === 1 && wins[1] === 1 ? 'Final round' : `Round ${roundNo}`, '#ffffff'); play('count'); });
  on(5, 4.9, () => { say('Smash!', '#ffffff', '', 0.7); play('go'); fight.live = true; setPhase('play'); tellAll({ t: 'fx', k: 'go' }); });
}
function endRound() {
  setPhase('after'); slow = 0.12; setMood('quiet'); hush(); const w = fight.winner;
  fight.p.forEach((p, i) => { totals[i].dealt += p.dealt; totals[i].smashed += p.smashed; totals[i].best = Math.max(totals[i].best, p.best); });
  const loser = w === 'draw' ? null : fight.p[1 - w], knocked = loser?.state === 'ko';
  if (w !== 'draw') { wins[w]++; tell(w, { t: 'fx', k: 'point' }); tell(1 - w, { t: 'fx', k: 'die' }); }
  if (knocked) { const y0 = view.yaw || 0; view.pan = () => ({ x: loser.x, y: 4 + loser.y * 0.5, z: loser.z, dist: 32, high: 0.3, yaw: y0 + clock * 0.35, rate: 9 }); } else slow = 0.4;
}
function after(dt) {
  const w = fight.winner; if (clock > 1.1) slow = Math.min(1, slow + dt * 1.8);
  if (beat === 0 && clock > 0.75) { beat = 1; if (w === 'draw') say('Draw!', '#ffffff', 'Nobody scores. Go again.', 2.2); else say(fight.p[1 - w].state === 'ko' ? pick(KNOCKOUT) : 'Time!', SEAT_COLORS[w], `${seats[w].name} takes the round, ${wins[w]} to ${wins[1 - w]}`, 2.2); }
  if (beat === 1 && clock > 2 && w !== 'draw') { beat = 2; view.moods[w] = 'win'; view.pan = hero(w, 30, 0.18); play('roar', { kind: seats[w].titan }); }
  if (clock > 4) { const c = wins.findIndex((n) => n >= C.WINS_NEEDED); if (c >= 0) endMatch(c); else nextRound(); }
}
function endMatch(w) {
  setPhase('over'); champion = w; say(''); play('win'); setMood('lobby'); for (const s of seats) s.ready = s.kind === 'bot'; view.moods[w] = 'win'; view.pan = hero(w, 30, 0.12, 2.2); view.film = false;
  const [a, b] = totals, row = (l, x, y) => `<b class="a">${x}</b><span>${l}</span><b class="b">${y}</b>`, o = $('over'); o.hidden = false; o.children[0].textContent = `${seats[w].name} wins`; o.children[0].style.color = SEAT_COLORS[w];
  $('stats').innerHTML = row('Rounds won', wins[0], wins[1]) + row('Damage dealt', Math.round(a.dealt), Math.round(b.dealt)) + row('City smashed', a.smashed, b.smashed) + row('Longest combo', a.best, b.best);
  $('again').textContent = seats.some((s) => s.kind === 'keys') ? 'Enter to play again, Esc for the lobby' : 'Tap Rematch on your phone';
}
function setReady(i) {
  const s = seats[i], other = seats[1 - i]; if (!s.kind || (phase !== 'lobby' && phase !== 'over')) return;
  s.ready = !s.ready; if (s.ready) play('count'); if (s.ready && other.kind && other.ready) startMatch(); showSeats();
}
function playBot(i) { if (phase === 'lobby' && !seats[1 - i].kind) startMatch(); }
function choose(i, kind) { if (!TITANS[kind] || (phase !== 'lobby' && phase !== 'over')) return; const s = seats[i]; if (s.titan === kind) return; s.titan = kind; if (phase === 'lobby') { fight.setKind(i, kind); play('swap', { kind, x: fight.p[i].x }); } showSeats(); }
function flow(dt) {
  clock += dt;
  if (phase === 'intro') intro(); else if (phase === 'play') { if (fight.winner !== null) endRound(); } else if (phase === 'after') after(dt);
  else if (phase === 'over') {
    if (Math.random() < dt * 5) { const p = fight.p[champion], a = Math.random() * 6.3, r = 12 + Math.random() * 22, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = 14 + Math.random() * 16, c = pick([SEAT_COLORS[champion], '#ffffff', TITANS[seats[champion].titan].color]); view.fx.sparks(x, y, z, 46, c, 20, 0.3); view.fx.glow(x, y, z, 6, c, 0.3); view.fx.light(x, y, z, c, 2500, 0.4); }
    if (!seats.some((s) => s.online || s.kind === 'keys')) goLobby();
  }
}

/* ---------- main loop ---------- */
const missing = () => phase !== 'lobby' && phase !== 'over' && seats.find((s) => s.kind === 'phone' && !s.online);
function advance(real) {
  flow(real); let dt = real * slow; if (freeze > 0) { const f = Math.min(freeze, real); freeze -= f; dt *= 1 - f / real; }
  const n = Math.max(1, Math.ceil(dt / TICK)), h = dt / n;
  if (dt > 0) for (let k = 0; k < n; k++) { seats.forEach((s, i) => { if (!s.kind || s.kind === 'bot') { if (fight.live) bots[i].update(fight, h); else fight.steer(i, 0, 0); } }); fight.step(h); for (const e of fight.events) happened(e); fight.events.length = 0; }
  if (view.cut) { view.snap = true; view.cut = false; }
  view.update(fight, dt, real);
}
function frame(now) {
  requestAnimationFrame(frame); const ms = now - last, real = Math.min(0.05, ms / 1000); last = now; if (real <= 0) return;
  const gone = missing(); if ($('pause').hidden === !!gone) { $('pause').hidden = !gone; if (gone) { hush(); $('pauseTitle').textContent = `${gone.name}'s phone dropped out`; } }
  if (gone) { tellPhones(); return; }
  advance(real); view.draw(); view.watch(ms); hud(real); tellPhones();
}
function happened(e) {
  if (e.i != null) e.kind ??= fight.p[e.i].kind; view.react(e, fight);
  if (e.type === 'strike' || e.type === 'swing' || phase !== 'lobby' || e.type !== 'step') play(e.type, e.x == null && e.i != null ? { ...e, x: fight.p[e.i].x } : e);
  switch (e.type) {
    case 'hurt': if (e.how !== 'beam') { freeze = Math.max(freeze, e.big ? 0.085 : 0.04); if (e.by != null) { hits(e.by, e.chain); tell(e.by, { t: 'fx', k: 'hit', big: e.big }); } } else if (e.chain % 4 === 0) hits(e.by, e.chain); tell(e.i, { t: 'fx', k: 'hurt', big: e.big }); if (phase !== 'lobby') view.hurt = Math.min(0.7, view.hurt + (e.big ? 0.4 : 0.15)); break;
    case 'ko': freeze = 0.22; break; case 'clash': freeze = 0.12; tellAll({ t: 'fx', k: 'clash' }); break; case 'return': freeze = 0.1; tell(e.i, { t: 'fx', k: 'hit', big: true }); break;
    case 'storm': say('Meteor storm', '#ff6a3a', 'Watch the red circles', 1.7); setMood('storm'); break; case 'core': say('Power core', '#59c8ff', 'First one there gets a full special', 1.5); break; case 'gotcore': tell(e.i, { t: 'fx', k: 'full' }); break;
    case 'land': case 'slam': case 'boom': case 'meteor': if (e.i != null) tell(e.i, { t: 'fx', k: 'slam' }); else tellAll({ t: 'fx', k: 'rumble' }); break; case 'notyet': tell(e.i, { t: 'fx', k: 'no' }); break;
  }
}
view.onFoot = (i, x) => { if (phase !== 'lobby') play('step', { x }); };

/* ---------- on-screen text and bars ---------- */
let sayFor = 0;
function say(text, color = '#fff', sub = '', secs = 1.2) { const b = $('banner'); b.hidden = !text; if (!text) return; const h = b.children[0], n = h.cloneNode(); n.textContent = text; b.replaceChild(n, h); b.children[1].textContent = sub; b.style.setProperty('--c', color); sayFor = secs; }
function card(i, name, sub, color) { const c = $('card'); c.hidden = i == null; if (i == null) return; c.className = i ? 'right' : ''; const n = c.cloneNode(true); n.children[0].textContent = name; n.children[1].textContent = sub; n.style.setProperty('--c', color); c.replaceWith(n); }
const comboFor = [0, 0];
function hits(i, n) { if (n < 2) return; const c = $(`combo${i}`); c.children[0].textContent = n; c.classList.add('on'); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); comboFor[i] = 1.2; }
const shown = [{}, {}], put = (o, k, v, f) => { if (o[k] !== v) { o[k] = v; f(v); } };
function setDamage() { for (const s of seats) { const el = $(`side${s.i}`), t = TITANS[s.titan]; el.style.setProperty('--t', t.color); el.querySelector('img').src = `img/${s.titan}.webp`; el.querySelector('b').textContent = s.name; el.querySelector('small').textContent = t.name; el.querySelector('.pips').innerHTML = Array.from({ length: C.WINS_NEEDED }, (_, k) => `<i class="${k < wins[s.i] ? 'on' : ''}"></i>`).join(''); shown[s.i] = {}; } }
function hud(dt) {
  if (sayFor > 0 && (sayFor -= dt) <= 0) $('banner').hidden = true;
  fight.p.forEach((p, i) => {
    const el = $(`side${i}`), o = shown[i], tag = $(`tag${i}`);
    put(o, 'hp', Math.round(p.hp / C.HP * 200) / 200, (v) => { for (const b of el.querySelectorAll('.hp i')) b.style.transform = `scaleX(${v})`; el.classList.toggle('low', v < 0.28); });
    put(o, 'm', Math.round(p.meter), (v) => { el.querySelector('.meter i').style.transform = `scaleX(${v / 100})`; el.classList.toggle('full', v >= 100); });
    put(o, 'w', wins[i], () => [...el.querySelectorAll('.pips i')].forEach((d, k) => d.classList.toggle('on', k < wins[i])));
    if (p.meter >= 100 !== full[i]) { full[i] = p.meter >= 100; if (full[i] && phase === 'play') { play('full'); tell(i, { t: 'fx', k: 'full' }); } }
    const s = view.spot(p); put(o, 'n', seats[i].kind || phase !== 'lobby' ? seats[i].name : '', (v) => { tag.textContent = v; }); tag.classList.toggle('off', !o.n || p.state === 'ko' || p.state === 'sea' || fight.clash || (phase !== 'lobby' && s.y < 0.17)); tag.style.transform = `translate(${(s.x * innerWidth).toFixed(1)}px, ${(s.y * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
    if (comboFor[i] > 0 && (comboFor[i] -= dt) <= 0) $(`combo${i}`).classList.remove('on');
  });
  put(shown[0], 't', Math.ceil(fight.left), (v) => { $('clock').children[0].textContent = v; $('clock').classList.toggle('hot', v <= 10); if (v <= 5 && v > 0 && phase === 'play') play('count'); });
  put(shown[0], 'c', !!fight.clash, (v) => { $('clash').hidden = !v; if (v) $('banner').hidden = true; }); if (fight.clash) $('clash').querySelector('i').style.width = `${50 + fight.clash.push * 42}%`;
}

/* ---------- phones ---------- */
let addresses = [], addressNo = 0;
const saved = JSON.parse(sessionStorage.getItem('stomp-room') || 'null'); // so a refresh keeps the room and the seats
const save = () => { if (link) sessionStorage.setItem('stomp-room', JSON.stringify({ key: link.key, code: link.code, seats: seats.map((s) => s.id) })); };
const seatOf = (id) => seats.find((s) => s.kind === 'phone' && s.id === id);
const link = new PhoneLink({
  ready() { save(); showJoin(); },
  join(id, name) {
    // Your old seat, or an empty one, or one played by the computer or keyboard, or one whose phone is gone.
    const old = seatOf(id), was = saved?.seats && seats[saved.seats.indexOf(id)];
    const s = old || (was && !was.kind && was) || seats.find((x) => !x.kind) || seats.find((x) => x.kind !== 'phone') || seats.find((x) => !x.online);
    if (!s) { link.refuse(id, 'full'); return; }
    const isNew = !s.online || !old; Object.assign(s, { id, kind: 'phone', name: name || `Player ${s.i + 1}`, online: true, told: '' }); link.send(id, { t: 'joined', slot: s.i, name: s.name });
    if (isNew && phase === 'lobby') { play('join'); const p = fight.p[s.i]; view.fx.ring(p.x, p.z, 14, SEAT_COLORS[s.i], 0.7); view.fx.sparks(p.x, 6, p.z, 40, SEAT_COLORS[s.i], 26, 0.3); } save(); showSeats();
  },
  leave(id) { const s = seatOf(id); if (!s) return; s.online = false; s.ready = false; fight.steer(s.i, 0, 0); if (phase === 'lobby') emptySeat(s); showSeats(); },
  input(id, m) { const s = seatOf(id); if (s) input(s.i, m); },
}, saved);
const BUTTONS = ['smash', 'grab', 'dash', 'special'];
function input(i, m) {
  if (m.t === 's') fight.steer(i, +m.x || 0, +m.y || 0);
  if (m.t === 'b' && BUTTONS.includes(m.b)) fight.press(i, m.b);
  if (m.t === 'pick') choose(i, String(m.k)); if (m.t === 'ready') setReady(i); if (m.t === 'bot') playBot(i); if (m.t === 'lobby' && phase === 'over') goLobby();
}
function tell(i, m) { if (seats[i].kind === 'phone' && seats[i].online) link.send(seats[i].id, m); }
function tellAll(m) { tell(0, m); tell(1, m); }
/* Each phone gets a small status message, only when something on it changed. */
function tellPhones() {
  seats.forEach((s, i) => {
    if (s.kind !== 'phone' || !s.online) return; const p = fight.p[i], other = seats[1 - i], playing = phase === 'play' || phase === 'lobby';
    const m = { t: 'ui', phase: missing() ? 'pause' : phase, ready: s.ready, alone: !other.kind, rival: other.name, rivalReady: other.ready, titan: s.titan, hp: Math.ceil(p.hp / C.HP * 20) / 20, meter: Math.floor(p.meter / 4) * 4, dash: p.dashWait <= 0,
      hold: p.state === 'carry', mash: !playing ? '' : fight.clash ? 'clash' : p.state === 'held' ? 'held' : '', won: champion === i, wins: wins[i], lost: wins[1 - i] };
    const str = JSON.stringify(m); if (str !== s.told) { s.told = str; tell(i, m); }
  });
}

/* ---------- lobby panel ---------- */
function joinURL() { const base = addresses.length ? `http://${addresses[addressNo]}:${location.port}` : location.origin; return `${base}/play#${link.code}`; }
function showJoin() {
  const q = qrcode(0, 'M'); q.addData(joinURL()); q.make(); $('qr').innerHTML = $('qr2').innerHTML = q.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
  $('url').textContent = joinURL().replace(/^https?:\/\//, '').replace(/#.*/, ''); $('code').textContent = link.code;
}
function showSeats() {
  for (const s of seats) { const el = $(`seat${s.i}`), t = TITANS[s.titan]; el.className = `${s.kind ? 'on' : ''} ${s.ready ? 'ready' : ''}`; el.children[0].src = `img/${s.titan}.webp`; el.children[1].children[0].textContent = s.kind ? s.name : `Player ${s.i + 1}`; el.children[1].children[1].textContent = !s.kind ? 'Waiting for a phone' : `${t.name}, ${s.ready ? 'ready!' : s.kind === 'keys' ? 'Enter when ready' : 'tap Ready to start'}`; }
}
let tip = 0; function nextTip() { const all = [...TIPS, 'No phone? Press K to play on this keyboard.', ...(addresses.length > 1 ? ['Phone can’t open the page? Press N to try another address.'] : [])]; $('tip').textContent = all[tip++ % all.length]; }

/* ---------- this computer's keyboard, buttons and mouse ---------- */
const held = new Set(), KEYS = { KeyJ: 'smash', KeyK: 'grab', KeyL: 'dash', KeyI: 'special', Space: 'smash' }, mine = () => seats.find((s) => s.kind === 'keys');
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'KeyM') { $('sound').click(); return; } if (startAudio()) soundLabel(); const me = mine();
  if (e.code === 'KeyF') { $('full').click(); return; } if (e.code === 'KeyN' && addresses.length > 1 && phase === 'lobby') { addressNo = (addressNo + 1) % addresses.length; showJoin(); return; }
  if (!me) { const free = [...seats].reverse().find((s) => !s.kind); if (e.code === 'KeyK' && phase === 'lobby' && free) { Object.assign(free, { kind: 'keys', name: 'Keyboard' }); play('join'); $('tip').textContent = 'WASD moves. J smash, K grab, L dash, I special. 1 to 4 picks your monster.'; showSeats(); } return; }
  held.add(e.code); steerKeys(me.i); if (KEYS[e.code]) { e.preventDefault(); fight.press(me.i, KEYS[e.code]); } if (/^Digit[1-4]$/.test(e.code)) choose(me.i, KINDS[e.code.slice(5) - 1]);
  if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON') { if (!seats[1 - me.i].kind) playBot(me.i); else setReady(me.i); } if (e.code === 'Escape') { if (phase === 'lobby') { emptySeat(me); showSeats(); } else goLobby(); }
});
addEventListener('keyup', (e) => { held.delete(e.code); const me = mine(); if (me) steerKeys(me.i); }); addEventListener('blur', () => { held.clear(); const me = mine(); if (me) steerKeys(me.i); });
function steerKeys(i) { const k = (a, b) => held.has(a) || held.has(b); fight.steer(i, k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp')); }
const soundLabel = () => setTimeout(() => { $('sound').textContent = audioOn() ? 'Mute' : 'Turn sound on'; }, 80);
$('sound').onclick = (e) => { if (!startAudio()) toggleMute(); soundLabel(); e.target.blur(); };
$('full').onclick = (e) => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); e.target.blur(); };
$('toLobby').onclick = goLobby; addEventListener('pointerdown', (e) => { if (e.target !== $('sound') && startAudio()) soundLabel(); });
let idle; const awake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2500); }; addEventListener('pointermove', awake); awake();
for (const t of ['pointermove', 'pointerdown', 'keydown', 'focus']) addEventListener(t, () => link.wake());

window.stomp = { get fight() { return fight; }, get phase() { return phase; }, get wins() { return wins; }, seats, view, link, C, advance, bots, freezeFrames(on) { last = on ? Infinity : performance.now(); } }; // for poking at in the console
goLobby(); nextTip(); setInterval(() => phase === 'lobby' && nextTip(), 6000);
// Running on this computer? Then the QR code needs its wifi address, because "localhost" means nothing to a phone.
if (['localhost', '127.0.0.1'].includes(location.hostname)) fetch('lan.json').then((r) => r.json()).then((a) => { addresses = a; showJoin(); }).catch(() => {});
KINDS.forEach((k, i) => setTimeout(() => prebuild(k), 1500 + i * 400)); // so picking a monster is instant
document.fonts.load('900 40px Unbounded').finally(() => requestAnimationFrame(frame));
