// Shared constants for Drop Smash.

export const STORAGE_KEY = 'dropsmash.save.v1';
export const START_COINS = 500;

// World units. The level is simulated in the (x, y) plane with y up; the
// scene gives every piece some depth along z. The stone base the structures
// stand on has its top at y = 0, the ground lies lower down.
export const BASE_W = 6.8;
export const BASE_H = 0.7;
export const GROUND_Y = -BASE_H;
export const CRANE_MIN_X = -2.95; // how far the trolley can run either way
export const CRANE_MAX_X = 2.95;
export const BEAM_Y = 6.5; // the crane arm
export const BALL_Y = 5.0; // centre of the ball hanging under it
export const BALL_R = 0.42;

export const GRAVITY = -22;
export const BREAK_DV = 4.2; // a target breaks when one contact changes its speed this much

export const DENSITY = {
  ball: 7,
  stone: 2.2,
  wood: 0.7,
  target: 0.5,
};

// Colours of the pieces.
export const PALETTE = {
  ball: '#9a45ff',
  wood: '#f0a650',
  stone: '#c9c0d4',
  vase: ['#ff8a72', '#ff6f9b', '#ffb04a'],
  gem: ['#2f93ff', '#4fd032', '#ffc21a', '#a258ff', '#ff4f9f'],
};
