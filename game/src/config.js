// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720, groundY: 664 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Gravity in pixels per second squared. */
export const GRAVITY = 1500;

/** How many dynamic bodies can exist at once; the pool is allocated once, at boot. */
export const POOL_SIZE = 140;

/** Solver passes per step: more passes, steadier towers. */
export const SOLVER_ITERATIONS = 16;

/** Positional correction: how much of a penetration is pushed out per pass, and the slack allowed. */
export const CORRECTION_PERCENT = 0.35;
export const CORRECTION_SLOP = 0.4;

/** A contact only bounces when the approach speed passes this (px/s); slower contacts
 * just rest, so a settled stack does not jitter on its own restitution. */
export const RESTITUTION_MIN_SPEED = 60;

/** A body slower than this for this long falls asleep and stops being simulated. */
export const SLEEP_SPEED = 8;
export const SLEEP_ANGULAR = 0.08;
export const SLEEP_TIME = 0.35;

/** How far one Q/E press tilts the part about to be placed, in radians (15°). */
export const PLACE_ROTATE_STEP = Math.PI / 12;

/** Height in "metres": 10 px is one metre, so the ground-to-sky span reads 0–66 m. */
export function pxToMetres(px) {
  return Math.max(0, Math.round((FIELD.groundY - px) / 10));
}

/** The pit in the ground (for the bridge challenge): x-range with no ground. */
export const PIT = { x0: 880, x1: 1060 };

/** Where the bullseye target sits, on its little pedestal. */
export const TARGET = { x: 1180, y: 584 };

/** The ball dispenser on the left: balls roll out of it toward the pit. */
export const DISPENSER = { x: 70, y: 300 };

/** Part catalogue: what the toolbar offers, in order. */
export const PARTS = {
  beam: { name: 'Wood Beam', key: '1', shape: 'box', w: 132, h: 18, density: 1.0, restitution: 0.08, friction: 0.9, color: '#b07a3e' },
  crate: { name: 'Metal Crate', key: '2', shape: 'box', w: 58, h: 58, density: 2.2, restitution: 0.05, friction: 0.8, color: '#7d8aa0' },
  ball: { name: 'Rubber Ball', key: '3', shape: 'circle', r: 22, density: 0.9, restitution: 0.62, friction: 0.5, color: '#e5534b' },
  glass: { name: 'Glass Panel', key: '4', shape: 'box', w: 104, h: 10, density: 0.55, restitution: 0.15, friction: 0.25, color: '#9fd8ef' },
  wheel: { name: 'Wheel', key: '5', shape: 'circle', r: 27, density: 1.1, restitution: 0.25, friction: 0.08, color: '#2e3440' },
  barrel: { name: 'Boom Barrel', key: '6', shape: 'circle', r: 25, density: 1.0, restitution: 0.2, friction: 0.6, color: '#c0392b' },
};

export const TOOLS = {
  grab: { name: 'Grab', key: 'G' },
  erase: { name: 'Erase', key: 'D' },
  pin: { name: 'Pin', key: 'P' },
  bomb: { name: 'Bomb', key: 'B' },
  wind: { name: 'Wind', key: 'W' },
};

/** Blast radius and kick of a barrel or a bomb click, in pixels and px/s. */
export const BLAST = { radius: 260, impulse: 620 };

/** Wind force while the wind tool is held, in px/s^2. */
export const WIND = 900;

export const PALETTE = {
  backdrop: '#101623',
  skyTop: '#1d2b45',
  skyBottom: '#3a5a7a',
  hillFar: '#22344f',
  hillNear: '#1a2a40',
  ground: '#3d2f23',
  groundTop: '#5d8a4a',
  groundLine: '#79a85e',
  pit: '#0a0e16',
  panel: '#1c2436',
  panelEdge: '#33405c',
  text: '#eef1f5',
  muted: '#93a0b5',
  accent: '#f2c94c',
  danger: '#e5534b',
  ok: '#7fce6e',
  ruler: 'rgba(238,241,245,0.35)',
  bestLine: '#f2c94c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best tower height is kept between visits (this browser only). */
export const BEST_KEY = 'tumbleyard.bestHeight';
