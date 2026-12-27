// Touch Football Australia (8th Ed.) / NRL Touch dimensions & constants.
// Metric, metres. Field length runs along Z, width along X.
export const HALF_L = 35;        // scoreline to scoreline = 70m
export const HALF_W = 25;        // sideline to sideline  = 50m
export const TRY_DEPTH = 5;      // touchdown zone depth
export const TRY_END = HALF_L + TRY_DEPTH;

export const MAX_TOUCHES = 6;
export const RETREAT_ROLL = 5;   // defenders retire 5m at a roll ball
export const RETREAT_TAP = 10;   // defenders retire 10m at a tap
export const TOUCH_RADIUS = 1.2; // metres
export const PLAYER_RADIUS = 0.45;

// speeds in m/s
// player skills / movement tuning
export const MOVES = {
  stepImpulse: 5.4,     // m/s added on a sidestep
  stepCooldown: 0.85,
  stepBoost: 0.4,       // seconds of top-speed boost after a step
  stepStamina: 7,
  dummyCooldown: 1.35,
  dummyRadius: 5.5,
  dummyFool: 0.38,
  diveImpulse: 2.8,
  longPassBonus: 1.9,
};
export const STAMINA = { max: 100, drain: 15, regen: 19, sprintFloor: 4 };

export const SPEED = {
  human: 7.4,
  humanSprint: 9.1,
  humanBall: 7.1,
  humanBallSprint: 8.6,
};

export const DIFFICULTY = {
  easy: {
    label: 'Junior',
    speed: 6.5, sprint: 7.6, accel: 13, react: 0.55, lineSpeed: 0.60,
    passRate: 0.7, interceptRate: 0.5, touchReach: 1.05, support: 0.75,
  },
  normal: {
    label: 'Club',
    speed: 7.1, sprint: 8.3, accel: 16, react: 0.32, lineSpeed: 0.76,
    passRate: 1.0, interceptRate: 1.0, touchReach: 1.15, support: 0.95,
  },
  hard: {
    label: 'NRL Touch',
    speed: 7.7, sprint: 9.0, accel: 19, react: 0.16, lineSpeed: 0.86,
    passRate: 1.25, interceptRate: 1.7, touchReach: 1.25, support: 1.1,
  },
};

// Fictional clubs, NRL-flavoured home cities & colours.
export const CLUBS = [
  { id: 'sabres',  name: 'Sydney Sabres',      short: 'SYD', city: 'Sydney',      primary: 0xc8102e, secondary: 0xffffff, accent: 0x101820 },
  { id: 'bandits', name: 'Brisbane Bandits',   short: 'BRI', city: 'Brisbane',    primary: 0x6c1d45, secondary: 0xf2c14e, accent: 0x2b0a1c },
  { id: 'miners',  name: 'Melbourne Miners',   short: 'MEL', city: 'Melbourne',   primary: 0x1b2a6b, secondary: 0x29c5f6, accent: 0x0b1230 },
  { id: 'pelicans',name: 'Perth Pelicans',     short: 'PER', city: 'Perth',       primary: 0x0e7c66, secondary: 0xf5f7f2, accent: 0x064036 },
  { id: 'numbats', name: 'Newcastle Numbats',  short: 'NEW', city: 'Newcastle',   primary: 0xf07c1a, secondary: 0x1d1d1f, accent: 0x7a3606 },
  { id: 'orcas',   name: 'Auckland Orcas',     short: 'AKL', city: 'Auckland',    primary: 0x14181f, secondary: 0x8fd8ff, accent: 0x000000 },
];

export const MATCH_LENGTHS = [
  { id: 'quick',    label: 'Quick',    seconds: 90 },
  { id: 'standard', label: 'Standard', seconds: 180 },
  { id: 'full',     label: 'Full',     seconds: 420 },
];

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
export const dist = (ax, az, bx, bz) => Math.sqrt(dist2(ax, az, bx, bz));
export const clampFieldX = (x) => clamp(x, -HALF_W + 0.7, HALF_W - 0.7);
export const clampFieldZ = (z) => clamp(z, -TRY_END + 0.8, TRY_END - 0.8);

export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Attacking direction along Z for team index: team 0 attacks -Z, team 1 +Z.
export const teamDir = (team) => (team === 0 ? -1 : 1);
// The try line a team scores on.
export const targetLine = (team) => teamDir(team) * HALF_L;
// The try line a team defends.
export const ownLine = (team) => -teamDir(team) * HALF_L;

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
