/* Every number that changes how the game plays. Distances are in game units: a monster is about 9 tall. */
export const C = {
  WINS_NEEDED: 2, ROUND_TIME: 80, STORM_AT: 28,        // the meteor storm starts when this many seconds are left
  HP: 180, RADIUS: 2.5, EDGE: 54,                      // past EDGE is the sea
  SPEED: 19, ACCEL: 110, CRUSH_SPEED: 0.5,             // walking through buildings slows you down
  GRAVITY: 62,
  DASH_SPEED: 50, DASH_TIME: 0.26, DASH_WAIT: 0.85, DASH_SAFE: 0.24,
  // The three hits of a SMASH combo. hit = when it lands, next = when the following hit may start.
  COMBO: [
    { hit: 0.13, next: 0.27, end: 0.42, dmg: 5, reach: 4.6, r: 4.3, push: 9, stun: 0.36, lunge: 17 },
    { hit: 0.13, next: 0.29, end: 0.46, dmg: 6, reach: 4.8, r: 4.3, push: 10, stun: 0.4, lunge: 17 },
    { hit: 0.22, next: 0.55, end: 0.62, dmg: 10, reach: 5.2, r: 5.0, push: 34, up: 15, lunge: 21 },
  ],
  GRAB_REACH: 7.6, HOLD_TIME: 1.7, THROW_DMG: 11, THROW_SPEED: 42,
  ROCK_SPEED: 52, ROCK_DMG: 12, ROCK_R: 4.6, SLAM_DMG: 3, SLAM_MAX: 9, SEA_DMG: 9,
  METER_HIT: 1.0, METER_HURT: 0.7, METER_CHUNK: 0.24, CORE_TIMES: [18, 48],
  CLASH_TIME: 2.0, CLASH_WAIT: 11, CLASH_DMG: 13, CLASH_WINDOW: 0.13,
  TANK_R: 9.5, TANK_HURT_R: 12, TANK_DMG: 14, METEOR_R: 6, METEOR_DMG: 12,
};

/* speed and power are multipliers. color is the glow, body is the hide. */
export const TITANS = {
  magmaw:    { name: 'Magmaw',    tag: 'Lava lizard',    special: 'Meltdown',      does: 'A fire beam that melts whole streets', color: '#ff6a1f', hot: '#ffd23e', body: '#5e4447', speed: 1,    power: 1.02 },
  voltusk:   { name: 'Voltusk',   tag: 'Storm mammoth',  special: 'Thunderdrop',   does: 'A giant leap that lands as a shockwave', color: '#8f6bff', hot: '#dff1ff', body: '#6f7cc4', speed: 0.96, power: 1.1 },
  thornback: { name: 'Thornback', tag: 'Boulder beast',  special: 'Wrecking Ball', does: 'Curl up and roll through everything', color: '#9dff3a', hot: '#f3ffb0', body: '#8a7448', speed: 0.97, power: 0.96 },
  brinefang: { name: 'Brinefang', tag: 'Deep sea horror', special: 'Tide Bombs',   does: 'Rain exploding water on your rival', color: '#1fe6d2', hot: '#c9fff8', body: '#2a7f97', speed: 1.08, power: 1.03 },
};
export const KINDS = Object.keys(TITANS);
export const SEAT_COLORS = ['#ff9a1f', '#2fd4ff'];
