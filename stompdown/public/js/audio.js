/* All sound is made from scratch with the browser's synth (Web Audio). No sound files. */
let ctx = null, master, music, sfx, wet, noise, tone1, dirt, step = 0, nextAt = 0, mood = 'lobby', muted = false, loops = {};
const R = Math.random;

/* Browsers only allow sound after a click or key press. Returns true the first time. */
export function startAudio() {
  if (ctx) { ctx.resume(); return false; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
  ctx = new AC();
  const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -16; squash.ratio.value = 6; squash.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85; master.connect(squash);
  tone1 = ctx.createBiquadFilter(); tone1.type = 'lowpass'; tone1.frequency.value = 700; tone1.connect(master);
  music = ctx.createGain(); music.gain.value = 0.3; music.connect(tone1); sfx = ctx.createGain(); sfx.gain.value = 0.75; sfx.connect(master);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  // a big empty-street echo
  const room = ctx.createConvolver(), ir = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate); for (let c = 0; c < 2; c++) { const a = ir.getChannelData(c); for (let i = 0; i < a.length; i++) a[i] = (R() * 2 - 1) * (1 - i / a.length) ** 3.2; }
  room.buffer = ir; wet = ctx.createGain(); wet.gain.value = 0.32; const dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 2600; wet.connect(dull).connect(room).connect(master); sfx.connect(wet); const send = ctx.createGain(); send.gain.value = 0.5; music.connect(send).connect(wet);
  dirt = ctx.createWaveShaper(); const k = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; k[i] = Math.tanh(x * 4.5); } dirt.curve = k; dirt.connect(sfx);
  nextAt = ctx.currentTime + 0.1; setMood(mood); setInterval(schedule, 40); return true;
}
export const audioOn = () => !!ctx && ctx.state === 'running' && !muted;
export function toggleMute() { muted = !muted; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.02); return muted; }

const place = (x) => { if (x == null) return null; const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.7, Math.min(0.7, x / 60)); return p; };
function tone({ f, to = f, t = 0, len = 0.2, type = 'sine', vol = 0.3, out = sfx, attack = 0.004, x }) {
  const at = ctx.currentTime + t, o = ctx.createOscillator(), g = ctx.createGain(), p = place(x); o.type = type; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(Math.max(18, to), at + len);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(g); (p ? g.connect(p) : g).connect(out); o.start(at); o.stop(at + len + 0.02);
}
function hiss({ f = 1200, to = f, t = 0, len = 0.2, vol = 0.3, q = 1, type = 'bandpass', out = sfx, attack = 0.002, x }) {
  const at = ctx.currentTime + t, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), p = place(x); s.buffer = noise; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, at); b.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + len);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + len); s.connect(b).connect(g); (p ? g.connect(p) : g).connect(out); s.start(at, R() * 1.5); s.stop(at + len + 0.02);
}
const thump = (vol, f = 110, len = 0.35, x) => { tone({ f, to: 26, len, vol, x }); hiss({ f: 380, to: 70, len: len * 0.7, vol: vol * 0.5, type: 'lowpass', x }); };
const rubble = (vol, n, x) => { for (let i = 0; i < n; i++) hiss({ f: 500 + R() * 2200, to: 200, t: i * 0.05 + R() * 0.06, len: 0.07 + R() * 0.12, vol: vol * (0.4 + R() * 0.6), q: 1.6, x }); };

/* A monster's voice: a rough low note pushed through two throat-shaped filters. */
const VOICE = { magmaw: [92, 1.0, 620, 1500], voltusk: [70, 1.25, 380, 900], thornback: [58, 0.9, 460, 1100], brinefang: [150, 1.05, 900, 2500] };
function roar(kind, vol = 0.5, long = 1, x) {
  const [f, stretch, a, b] = VOICE[kind], at = ctx.currentTime, len = 1.15 * stretch * long, g = ctx.createGain(), mix = ctx.createGain(), p = place(x || 0); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.07); g.gain.setValueAtTime(vol, at + len * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  for (const [k, type] of [[1, 'sawtooth'], [1.51, 'square'], [0.5, 'sawtooth']]) { const o = ctx.createOscillator(), w = ctx.createOscillator(), d = ctx.createGain(), v = ctx.createGain(); o.type = type; v.gain.value = k === 1.51 ? 0.18 : 0.4; o.frequency.setValueAtTime(f * k * 0.8, at); o.frequency.exponentialRampToValueAtTime(f * k * 1.7, at + len * 0.22); o.frequency.exponentialRampToValueAtTime(f * k * 0.62, at + len); w.frequency.value = 27 + R() * 9; d.gain.value = f * k * 0.3; w.connect(d).connect(o.frequency); o.connect(v).connect(mix); o.start(at); w.start(at); o.stop(at + len); w.stop(at + len); }
  const s = ctx.createBufferSource(), sg = ctx.createGain(); s.buffer = noise; s.loop = true; sg.gain.value = 0.4; s.connect(sg).connect(mix); s.start(at, R()); s.stop(at + len);
  for (const [c, q, v] of [[a, 3, 1.4], [b, 4, 0.7], [160, 1, 0.9]]) { const n = ctx.createBiquadFilter(), v2 = ctx.createGain(); n.type = 'bandpass'; n.Q.value = q; n.frequency.setValueAtTime(c * 0.7, at); n.frequency.exponentialRampToValueAtTime(c * 1.35, at + len * 0.25); n.frequency.exponentialRampToValueAtTime(c * 0.6, at + len); v2.gain.value = v; mix.connect(n).connect(v2).connect(g); }
  g.connect(p).connect(dirt);
}
function loop(name, on, make) { if (on && !loops[name]) loops[name] = make(); if (!on && loops[name]) { const l = loops[name]; delete loops[name]; l.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08); setTimeout(() => l.list.forEach((s) => s.stop()), 500); } }
function drone(freqs, type, cut, vol, nf) { const g = ctx.createGain(), f = ctx.createBiquadFilter(), list = []; g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.setTargetAtTime(vol, ctx.currentTime, 0.05); f.type = 'lowpass'; f.frequency.value = cut; f.connect(g).connect(dirt); for (const q of freqs) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = q; const w = ctx.createOscillator(), d = ctx.createGain(); w.frequency.value = 9 + R() * 14; d.gain.value = q * 0.06; w.connect(d).connect(o.frequency); o.connect(f); o.start(); w.start(); list.push(o, w); } const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), v = ctx.createGain(); s.buffer = noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = nf; b.Q.value = 0.7; v.gain.value = 1.1; s.connect(b).connect(v).connect(f); s.start(); list.push(s); return { g, list }; }

let lastBreak = 0, lastStep = 0;
const SOUNDS = {
  step: (e) => { if (ctx.currentTime - lastStep < 0.07) return; lastStep = ctx.currentTime; thump(0.32, 78 + R() * 14, 0.24, e.x); },
  swing: (e) => { hiss({ f: 380, to: 1500 + e.step * 300, len: 0.17, vol: 0.32, q: 1.4, attack: 0.05 }); if (e.step === 2) roar(e.kind, 0.2, 0.45); },
  hurt: (e) => { if (e.how === 'beam') { hiss({ f: 2600, to: 900, len: 0.08, vol: 0.16, x: e.x }); return; } const v = e.big ? 1 : 0.62; tone({ f: 190, to: 38, len: e.big ? 0.42 : 0.2, vol: 0.85 * v, x: e.x }); hiss({ f: e.big ? 3200 : 2300, to: 240, len: e.big ? 0.32 : 0.15, vol: 0.62 * v, type: 'lowpass', x: e.x }); tone({ f: 95, to: 45, len: 0.16, type: 'square', vol: 0.24 * v, out: dirt, x: e.x }); if (e.big && R() < 0.6) roar(e.kind, 0.16, 0.4, e.x); },
  break: (e) => { const now = ctx.currentTime, n = e.hit.length + e.fell.length; if (now - lastBreak < 0.06) return; lastBreak = now; const v = Math.min(1, 0.25 + n * 0.05); hiss({ f: 900, to: 110, len: 0.24 + v * 0.3, vol: 0.4 * v, type: 'lowpass', x: e.x }); rubble(0.16 * v, Math.min(6, 2 + n), e.x); if (R() < 0.6) for (let i = 0; i < 3; i++) tone({ f: 2600 + R() * 3200, t: R() * 0.12, len: 0.09, type: 'triangle', vol: 0.05, x: e.x }); if (e.fell.length > 8) { tone({ f: 60, to: 24, len: 1.1, vol: 0.5, x: e.x }); hiss({ f: 420, to: 60, t: 0.15, len: 1.2, vol: 0.45, type: 'lowpass', attack: 0.15, x: e.x }); } },
  strike: (e) => { if (e.step === 2) thump(0.6, 120, 0.4, e.x); },
  dash: (e) => { hiss({ f: 2200, to: 300, len: 0.28, vol: 0.42, x: e.x }); tone({ f: 130, to: 60, len: 0.2, vol: 0.3, x: e.x }); },
  rip: (e) => { hiss({ f: 260, to: 1400, len: 0.35, vol: 0.5, q: 0.8, x: e.x }); rubble(0.2, 7, e.x); tone({ f: 50, to: 90, len: 0.3, type: 'sawtooth', vol: 0.16, out: dirt, x: e.x }); },
  caught: (e) => { thump(0.45, 140, 0.2, e.x); tone({ f: 240, to: 420, len: 0.12, type: 'square', vol: 0.1 }); },
  heave: (e) => { hiss({ f: 300, to: 1900, len: 0.3, vol: 0.4, attack: 0.08 }); roar(e.kind, 0.14, 0.35); },
  return: () => { tone({ f: 1200, to: 300, len: 0.25, type: 'square', vol: 0.16 }); tone({ f: 170, to: 50, len: 0.3, vol: 0.9 }); hiss({ f: 5200, to: 600, len: 0.3, vol: 0.45 }); },
  burst: (e) => { thump(0.7, 130, 0.45, e.x); rubble(0.24, 9, e.x); },
  land: (e) => { thump(0.8, 90, 0.5, e.x); rubble(0.14, 4, e.x); },
  slam: (e) => { hiss({ f: 1500, to: 160, len: 0.22, vol: 0.5, type: 'lowpass', x: e.x }); tone({ f: 150, to: 50, len: 0.18, vol: 0.5, x: e.x }); },
  sea: (e) => { hiss({ f: 500, to: 2600, len: 0.9, vol: 0.6, q: 0.5, attack: 0.05, x: e.x }); tone({ f: 80, to: 30, len: 0.6, vol: 0.6 }); }, surface: (e) => hiss({ f: 1800, to: 500, len: 0.6, vol: 0.4, q: 0.5, x: e.x }),
  boom: (e) => { tone({ f: 90, to: 20, len: 1.4, vol: 1, x: e.x }); hiss({ f: 4200, to: 60, len: 1.3, vol: 0.9, type: 'lowpass', x: e.x }); hiss({ f: 6500, to: 1200, len: 0.14, vol: 0.5, x: e.x }); rubble(0.2, 8, e.x); },
  meteor: (e) => { tone({ f: 100, to: 22, len: 0.9, vol: 0.8, x: e.x }); hiss({ f: 2600, to: 70, len: 0.8, vol: 0.65, type: 'lowpass', x: e.x }); },
  splashdown: (e) => { hiss({ f: 700, to: 2800, len: 0.5, vol: 0.45, q: 0.5, x: e.x }); tone({ f: 160, to: 38, len: 0.35, vol: 0.65, x: e.x }); },
  special: (e) => { roar(e.kind, 0.55, 1, e.x); tone({ f: 55, to: 220, len: 0.5, type: 'sawtooth', vol: 0.2, out: dirt }); hiss({ f: 300, to: 5200, len: 0.5, vol: 0.35, attack: 0.3 }); },
  beam: (e) => { loop(`beam${e.i}`, e.on, () => drone([55, 82.5, 110.6, 221], 'sawtooth', 2400, 0.26, 1500)); if (e.on) { tone({ f: 1400, to: 90, len: 0.5, type: 'sawtooth', vol: 0.24, out: dirt }); thump(0.8, 120, 0.5); } },
  roll: (e) => loop(`roll${e.i}`, e.on, () => drone([38, 57], 'sawtooth', 340, 0.42, 240)), bonk: (e) => { thump(0.8, 180, 0.3, e.x); tone({ f: 620, to: 180, len: 0.16, type: 'square', vol: 0.12 }); },
  leap: () => { hiss({ f: 300, to: 3200, len: 0.6, vol: 0.45, attack: 0.2 }); thump(0.6, 100, 0.4); },
  thunder: () => { hiss({ f: 9000, to: 200, len: 0.25, vol: 0.9 }); tone({ f: 75, to: 20, len: 1.8, vol: 1 }); hiss({ f: 1600, to: 50, len: 2, vol: 0.8, type: 'lowpass' }); for (let i = 0; i < 6; i++) hiss({ f: 5000 + R() * 3000, t: 0.06 + R() * 0.5, len: 0.05, vol: 0.3 }); },
  spit: () => { tone({ f: 240, to: 900, len: 0.16, vol: 0.4 }); hiss({ f: 900, to: 2400, len: 0.14, vol: 0.3 }); },
  clash: () => { tone({ f: 900, to: 120, len: 0.6, type: 'square', vol: 0.16 }); thump(1, 140, 0.5); hiss({ f: 7000, to: 700, len: 0.5, vol: 0.55 }); }, clashwon: (e) => { roar(e.kind, 0.5, 0.8); thump(1, 120, 0.7); hiss({ f: 3800, to: 90, len: 0.8, vol: 0.7, type: 'lowpass' }); },
  tap: () => { tone({ f: 300 + R() * 160, to: 160, len: 0.05, type: 'square', vol: 0.1 }); hiss({ f: 2600, len: 0.03, vol: 0.14 }); },
  core: () => [330, 440, 554, 660].forEach((f, k) => tone({ f, to: f * 1.01, t: k * 0.09, len: 0.7, type: 'triangle', vol: 0.18 })), gotcore: () => { [440, 660, 880, 1320].forEach((f, k) => tone({ f, t: k * 0.05, len: 0.35, type: 'square', vol: 0.1 })); hiss({ f: 500, to: 7000, len: 0.5, vol: 0.3, attack: 0.2 }); },
  full: () => [523, 784, 1047].forEach((f, k) => tone({ f, t: k * 0.06, len: 0.22, type: 'triangle', vol: 0.2 })), notyet: () => tone({ f: 130, to: 95, len: 0.12, type: 'square', vol: 0.1 }),
  ko: () => { tone({ f: 120, to: 18, len: 2.4, vol: 1 }); hiss({ f: 6000, to: 50, len: 2.2, vol: 0.9, type: 'lowpass' }); tone({ f: 58, to: 29, t: 0.1, len: 2, type: 'sawtooth', vol: 0.3, out: dirt }); },
  roar: (e) => roar(e.kind, 0.62, 1.15, e.x), swap: (e) => { roar(e.kind, 0.28, 0.6, e.x); hiss({ f: 500, to: 3000, len: 0.25, vol: 0.25 }); },
  count: () => { tone({ f: 220, len: 0.2, type: 'square', vol: 0.12 }); thump(0.5, 100, 0.25); }, go: () => { tone({ f: 440, to: 445, len: 0.6, type: 'sawtooth', vol: 0.16, out: dirt }); tone({ f: 660, to: 664, len: 0.6, type: 'sawtooth', vol: 0.12, out: dirt }); thump(1, 120, 0.7); },
  join: () => [294, 440, 587].forEach((f, k) => tone({ f, t: k * 0.07, len: 0.25, type: 'triangle', vol: 0.3 })), storm: () => { for (const t of [0, 0.7, 1.4]) { tone({ f: 330, to: 620, t, len: 0.35, type: 'sawtooth', vol: 0.12, attack: 0.05 }); tone({ f: 620, to: 330, t: t + 0.35, len: 0.35, type: 'sawtooth', vol: 0.12, attack: 0.02 }); } },
  win: () => { [294, 294, 294, 440, 587, 880].forEach((f, k) => { const t = [0, 0.13, 0.26, 0.4, 0.62, 0.9][k]; for (const m of [1, 1.5, 0.5]) tone({ f: f * m, t, len: k > 3 ? 0.7 : 0.16, type: 'sawtooth', vol: 0.09, out: dirt, attack: 0.015 }); }); },
};
export function play(name, data = {}) { if (ctx && ctx.state === 'running' && SOUNDS[name]) SOUNDS[name](data); }
export function hush() { for (const n of Object.keys(loops)) loop(n, false); }

/* ---------- music: war drums, a growling bass line and brass. 16 steps to a bar ---------- */
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const BASS = [38, 0, 38, 38, 0, 38, 0, 41, 38, 0, 38, 0, 44, 43, 41, 0], ROOTS = [0, 0, -2, -4, 0, 0, 1, 3], BRASS = [[0, 7, 12, 15], [0, 7, 12, 15], [0, 7, 10, 14], [0, 7, 12, 16]], LINE = [74, 0, 0, 72, 0, 0, 69, 0, 70, 0, 0, 69, 0, 0, 65, 0];
/* mood: 'lobby' (far away), 'play', 'storm' (faster, everything on), 'quiet' (after a knockout) */
export function setMood(m) { mood = m; if (ctx) tone1.frequency.setTargetAtTime({ lobby: 900, play: 5200, storm: 9000, quiet: 220 }[m], ctx.currentTime, m === 'quiet' ? 0.05 : 0.4); }
function schedule() {
  if (ctx.state !== 'running') return; if (nextAt < ctx.currentTime - 0.5) nextAt = ctx.currentTime + 0.05;
  while (nextAt < ctx.currentTime + 0.15) {
    const t = Math.max(0, nextAt - ctx.currentTime), s = step % 16, bar = Math.floor(step / 16), root = ROOTS[bar % 8], hard = mood === 'storm', o = music;
    if (s === 0 || s === 6 || s === 10 || (hard && s % 4 === 0)) { tone({ f: 135, to: 38, t, len: 0.32, vol: 1, out: o }); hiss({ f: 240, to: 90, t, len: 0.12, vol: 0.5, type: 'lowpass', out: o }); }
    if (s === 4 || s === 12) { hiss({ f: 1500, to: 600, t, len: 0.24, vol: 0.8, q: 0.6, out: o }); tone({ f: 210, to: 120, t, len: 0.16, vol: 0.6, out: o }); }
    if (bar % 4 === 3 && s > 10) tone({ f: 110 + (16 - s) * 22, to: 60, t, len: 0.2, vol: 0.8, out: o });
    if (s % 2 === 0 || hard) hiss({ f: 8000, t, len: 0.035, vol: s % 4 === 2 ? 0.3 : 0.14, type: 'highpass', out: o });
    if (BASS[s]) { const f = hz(BASS[s] + root); tone({ f, t, len: 0.17, type: 'sawtooth', vol: 0.5, out: o }); tone({ f: f / 2, t, len: 0.19, type: 'square', vol: 0.28, out: o }); }
    if (mood !== 'lobby' && bar % 2 === 1 && (s === 0 || s === 3 || s === 6)) for (const n of BRASS[(bar >> 1) % 4]) tone({ f: hz(50 + root + n), to: hz(50 + root + n) * 1.004, t, len: s === 6 ? 0.55 : 0.16, type: 'sawtooth', vol: 0.12, attack: 0.02, out: o });
    if ((hard || bar % 8 > 3) && LINE[s] && mood !== 'lobby') tone({ f: hz(LINE[s] + root), t, len: 0.26, type: 'square', vol: 0.1, attack: 0.01, out: o });
    step++; nextAt += 60 / (hard ? 156 : 132) / 4;
  }
}
