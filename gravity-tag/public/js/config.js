/* Every number that changes how the game FEELS lives here. Change one, save, refresh. */
export const CONFIG = {
  WINS_NEEDED: 3,        // rounds to win the match
  HEARTS: 3,             // spike hits you can take in a round
  SAFE_AFTER_HIT: 1.4,   // seconds you can't be hurt after a hit

  GRAVITY: 1650,         // how hard gravity pulls
  MAX_SPEED: 980,
  PLAYER_SIZE: 34,

  FLING_KICK: 300,       // instant shove when you throw your rival
  FLING_CHARGES: 3,      // throws you can save up
  FLING_RECHARGE: 1.7,   // seconds to get one throw back

  STEER_POWER: 2700,     // how well you can move yourself
  STEER_SPEED: 620,
  STEER_VS_GRAVITY: 0.4, // steering straight against gravity is this much weaker

  DASH_SPEED: 1050,
  DASH_TIME: 0.17,
  DASH_COOLDOWN: 1.3,
  BOUNCE_BACK_WINDOW: 0.42, // dash this soon after being thrown and the throw goes back at them

  SUDDEN_DEATH_AT: 25,   // seconds until the spikes start spreading
  SPIKE_SPREAD: 34,      // how fast they spread
  POWERUP_EVERY: 6.5,    // seconds between power-ups
  OVERCHARGE: 1.75,      // how much stronger an overcharged throw is
};

export const COLORS = {
  players: ['#ffb51f', '#22dcff'],
  danger: '#ff2f5f',
  shield: '#7dffb0',
  over: '#ff7bf0',
  ink: '#080b20',
};
