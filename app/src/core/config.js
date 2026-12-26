// Tuning shared by the rules, the bot and the renderer. Distances are metres, times are seconds.
export const LANE = 2.1;          // lane spacing
export const TILE = 6;            // length of one floor tile
export const PATH_W = 7.2;        // walkable width
export const HALF_J = PATH_W / 2; // half of the square junction platform
export const GAP_RIM = 0.8;       // floor left standing on each side of a gap

export const JUMP_TIME = 0.72;
export const JUMP_HEIGHT = 2.0;
export const GRAVITY = (8 * JUMP_HEIGHT) / (JUMP_TIME * JUMP_TIME);
export const JUMP_V = (4 * JUMP_HEIGHT) / JUMP_TIME;
export const SLIDE_TIME = 0.62;
export const LANE_TIME = 0.17;
export const COYOTE = 0.07;       // still counts as grounded this long after leaving an edge
export const BUFFER = 0.16;       // an early press is remembered this long

export const HURDLE_H = 0.95;
export const BEAM_CLEAR = 1.05;

export const MODES = {
  fun: {
    v0: 11.5, v1: 20, ramp: 2600, hardAt: 5200, hardMax: 0.72,
    chaseTime: 5, tripAlways: true,   // clipping a low obstacle head-on is a stumble, not a loss
  },
  gritty: {
    v0: 13, v1: 26, ramp: 2400, hardAt: 2600, hardMax: 1,
    chaseTime: 8, tripAlways: false,
  },
};

export const POWERS = {
  magnet: { base: 8, per: 2 },
  ward: { base: 14, per: 4 },
  double: { base: 10, per: 2.5 },
};
export const BURST = { need: 60, needPer: 6, time: 4.2, timePer: 0.35, boost: 1.65 };
export const MAX_LEVEL = 5;
export const REVIVE_COST = 150;

export const speedAt = (mode, dist) => {
  const m = MODES[mode];
  return m.v0 + (m.v1 - m.v0) * (1 - Math.exp(-dist / m.ramp));
};
export const hardnessAt = (mode, dist) => {
  const m = MODES[mode];
  return Math.min(1, dist / m.hardAt) * m.hardMax;
};
