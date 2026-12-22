/* All sound is made from scratch with the browser's synth (Web Audio). No sound files. */
let ctx = null, master, music, sfx, noise, musicFilter;
let step = 0, nextAt = 0, mood = 'lobby', muted = false;

/* Browsers only allow sound after a click or key press. Returns true the first time. */
export function startAudio() {
  if (ctx) { ctx.resume(); return false; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  const squash = ctx.createDynamicsCompressor();
  squash.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(squash);
  musicFilter = ctx.createBiquadFilter(); musicFilter.type = 'lowpass'; musicFilter.frequency.value = 700; musicFilter.connect(master);
  music = ctx.createGain(); music.gain.value = 0.34; music.connect(musicFilter);
  sfx = ctx.createGain(); sfx.gain.value = 0.7; sfx.connect(master);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  nextAt = ctx.currentTime + 0.1;
  setMood(mood);
  setInterval(schedule, 40);
  return true;
}
export const audioOn = () => !!ctx && ctx.state === 'running' && !muted;
export function toggleMute() { muted = !muted; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.02); return muted; }

function tone({ f, to = f, t = 0, len = 0.2, type = 'sine', vol = 0.3, out = sfx, attack = 0.004 }) {
  const at = ctx.currentTime + t, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
}
function hiss({ f = 1200, to = f, t = 0, len = 0.2, vol = 0.3, q = 1, type = 'bandpass', out = sfx }) {
  const at = ctx.currentTime + t, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; s.loop = true; b.type = type; b.Q.value = q;
  b.frequency.setValueAtTime(f, at); b.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + len);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  s.connect(b).connect(g).connect(out); s.start(at, Math.random() * 0.5); s.stop(at + len + 0.02);
}

const SOUNDS = {
  fling: (e) => { const up = e.i ? 1.25 : 1; tone({ f: 190 * up, to: 720 * up, len: 0.16, type: 'sawtooth', vol: 0.16 }); hiss({ f: 500, to: 3800, len: 0.2, vol: 0.32 }); if (e.power > 1.5) tone({ f: 70, to: 35, len: 0.5, type: 'square', vol: 0.3 }); },
  bounceback: () => { [523, 784, 1175, 1568].forEach((f, k) => tone({ f, len: 0.22, t: k * 0.035, type: 'triangle', vol: 0.3 })); hiss({ f: 6000, to: 900, len: 0.3, vol: 0.25 }); },
  dash: () => hiss({ f: 2600, to: 500, len: 0.17, vol: 0.4 }),
  empty: () => tone({ f: 150, to: 110, len: 0.09, type: 'square', vol: 0.1 }),
  land: (e) => { const v = Math.min(1, e.speed / 900); tone({ f: 130, to: 45, len: 0.14, vol: 0.5 * v }); hiss({ f: 400, to: 120, len: 0.1, vol: 0.25 * v }); },
  clash: () => { tone({ f: 320, to: 90, len: 0.16, type: 'square', vol: 0.2 }); hiss({ f: 1800, to: 400, len: 0.14, vol: 0.4 }); },
  bumper: () => { tone({ f: 880, to: 1320, len: 0.12, type: 'square', vol: 0.1 }); tone({ f: 440, to: 660, len: 0.18, type: 'triangle', vol: 0.3 }); },
  hurt: () => { tone({ f: 420, to: 70, len: 0.35, type: 'sawtooth', vol: 0.3 }); hiss({ f: 3000, to: 300, len: 0.25, vol: 0.5 }); },
  shieldbreak: () => { [1900, 1500, 2300, 1200].forEach((f, k) => tone({ f, to: f * 0.7, t: k * 0.03, len: 0.2, type: 'triangle', vol: 0.18 })); hiss({ f: 7000, to: 3000, len: 0.3, vol: 0.3, type: 'highpass' }); },
  die: () => { tone({ f: 160, to: 24, len: 1.1, vol: 0.9 }); tone({ f: 600, to: 40, len: 0.8, type: 'sawtooth', vol: 0.25 }); hiss({ f: 5000, to: 80, len: 1.0, vol: 0.7, type: 'lowpass' }); },
  pickupspawn: () => tone({ f: 660, to: 990, len: 0.25, vol: 0.14 }),
  pickup: () => [660, 880, 1320].forEach((f, k) => tone({ f, t: k * 0.06, len: 0.18, type: 'square', vol: 0.12 })),
  spawn: () => tone({ f: 220, to: 660, len: 0.2, type: 'triangle', vol: 0.15 }),
  count: () => tone({ f: 440, len: 0.16, type: 'square', vol: 0.16 }),
  go: () => { tone({ f: 880, len: 0.4, type: 'square', vol: 0.18 }); tone({ f: 110, to: 50, len: 0.4, vol: 0.6 }); },
  join: () => [392, 523, 784].forEach((f, k) => tone({ f, t: k * 0.07, len: 0.2, type: 'triangle', vol: 0.3 })),
  sudden: () => [0, 0.28, 0.56].forEach((t) => tone({ f: 740, to: 370, t, len: 0.26, type: 'sawtooth', vol: 0.18 })),
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, k) => tone({ f, t: k * 0.11, len: 0.3, type: 'square', vol: 0.13 })),
};
export function play(name, data = {}) { if (ctx && ctx.state === 'running' && SOUNDS[name]) SOUNDS[name](data); }

/* ---------- music: a little sequencer, 16 steps per bar ---------- */
const CHORDS = [[45, 60, 64, 69], [41, 60, 65, 69], [48, 60, 64, 67], [43, 59, 62, 67]]; // Am F C G, as note numbers
const BASS = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1];
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

/* mood: 'lobby' (muffled), 'play', 'sudden' (faster, brighter), 'quiet' (after a knockout) */
export function setMood(m) {
  mood = m;
  if (ctx) musicFilter.frequency.setTargetAtTime({ lobby: 800, play: 5200, sudden: 12000, quiet: 260 }[m], ctx.currentTime, 0.08);
}
function schedule() {
  if (ctx.state !== 'running') return;
  if (nextAt < ctx.currentTime - 0.5) nextAt = ctx.currentTime + 0.05; // the tab was asleep
  while (nextAt < ctx.currentTime + 0.15) {
    const t = Math.max(0, nextAt - ctx.currentTime), s = step % 16, chord = CHORDS[Math.floor(step / 16) % 4];
    if (s % 4 === 0) tone({ f: 150, to: 42, t, len: 0.22, vol: 0.9, out: music });
    if (s % 8 === 4) hiss({ f: 1900, to: 1200, t, len: 0.14, vol: 0.5, out: music });
    if (s % 4 === 2 || (mood === 'sudden' && s % 2)) hiss({ f: 9000, t, len: 0.05, vol: 0.28, type: 'highpass', out: music });
    if (BASS[s]) tone({ f: hz(chord[0] - 12), t, len: 0.16, type: 'sawtooth', vol: 0.42, out: music });
    if (mood !== 'lobby' || s % 2 === 0) tone({ f: hz(chord[1 + ((step * 3) % 7) % 3] + (s % 4 === 3 ? 12 : 0)), t, len: 0.13, type: 'square', vol: 0.11, out: music });
    step++;
    nextAt += 60 / (mood === 'sudden' ? 150 : 128) / 4;
  }
}
