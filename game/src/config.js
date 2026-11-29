// config.js — every tuning number for TumbleYard in one place.
//
// The yard is a 1280x800 canvas. Units are pixels and seconds. The ground's
// top surface sits at GROUND_TOP; the pit cuts through it for the bridge
// challenge, and the star pedestal stands on the far side of the pit.

export const VIEW_W = 1280;
export const VIEW_H = 800;

export const GROUND_TOP = 664;      // y of the ground surface
export const PIT_LEFT = 872;        // the pit spans PIT_LEFT..PIT_RIGHT
export const PIT_RIGHT = 1056;
export const PIT_FLOOR = 782;       // a dropped part lands here and is lost
export const PEDESTAL_X = 1180;     // star pedestal centre
export const PEDESTAL_TOP = 584;    // y of the pedestal surface
export const PEDESTAL_HALF_W = 46;

export const GRAVITY = 1600;        // px/s^2, downward
export const STEP = 1 / 60;         // fixed physics step the loop feeds
export const SUBSTEPS = 2;          // solver substeps inside one STEP
export const SOLVER_PASSES = 10;    // velocity iterations per substep

// Restitution: a contact locks its bounce target from the approach speed
// measured before the solver runs. Approaches slower than REST_MIN_SPEED
// get no bounce at all, so resting stacks do not jitter or creep apart.
export const REST_MIN_SPEED = 60;

// Sleeping: a body whose speed stays under SLEEP_SPEED (and spin under
// SLEEP_SPIN) for SLEEP_DELAY seconds falls asleep and stops integrating
// until something wakes it — an impact, a grab, a blast, or the wind tool.
export const SLEEP_SPEED = 9;
export const SLEEP_SPIN = 0.18;
export const SLEEP_DELAY = 0.45;

// Contact softness: penetration past SLOP is pushed out at BAUMGARTE of the
// error per step. Small values keep tall stacks calm instead of springy.
export const SLOP = 0.5;
export const BAUMGARTE = 0.18;

// The part catalogue. Keys 1-6 in the toolbar pick these. Sizes are full
// width/height for boxes and radius for round parts. density is relative:
// mass = density * area / 1000. friction/restitution are surface numbers
// the solver mixes per contact (friction multiplies, restitution maxes).
export const PARTS = {
  crate: {
    key: '1', name: 'Wood Crate', shape: 'box', w: 70, h: 60,
    density: 1.0, friction: 0.62, restitution: 0.04,
    fill: '#b07a3f', edge: '#7c5225', trim: '#8f6130',
  },
  beam: {
    key: '2', name: 'Wood Beam', shape: 'box', w: 156, h: 20,
    density: 0.9, friction: 0.58, restitution: 0.03,
    fill: '#c99a58', edge: '#8a6535', trim: '#a87c42',
  },
  ball: {
    key: '3', name: 'Rubber Ball', shape: 'circle', r: 22,
    density: 0.8, friction: 0.42, restitution: 0.62,
    fill: '#d94f3d', edge: '#9c3226', trim: '#f2f0e6',
  },
  glass: {
    key: '4', name: 'Glass Panel', shape: 'box', w: 96, h: 14,
    density: 0.55, friction: 0.22, restitution: 0.08,
    fill: '#a8d4de', edge: '#5f8b96', trim: '#dff2f5',
  },
  wheel: {
    key: '5', name: 'Wheel', shape: 'circle', r: 27,
    density: 1.1, friction: 0.95, restitution: 0.18,
    fill: '#3d3d42', edge: '#232327', trim: '#c8c8ce',
  },
  barrel: {
    key: '6', name: 'Boom Barrel', shape: 'box', w: 46, h: 58,
    density: 1.3, friction: 0.5, restitution: 0.06,
    fill: '#c23b2e', edge: '#7e231b', trim: '#f0b429',
  },
};

// The gold star of the challenges: a round body that lives on the pedestal.
export const STAR_R = 20;

// Tool tuning.
export const BLAST_RADIUS = 190;
export const BLAST_POWER = 620;     // px/s of velocity at the blast centre
export const WIND_RADIUS = 240;
export const WIND_POWER = 1500;     // px/s^2 of push at full drag strength
export const GRAB_STIFFNESS = 26;   // mouse spring, 1/s towards the pointer
export const GRAB_DAMPING = 8;

// Challenge targets.
export const TOWER_TARGET_PX = 480; // "Tower 48 m": 10 px to a metre
export const TOWER_HOLD_S = 3;
export const SCORE_TOWER = 200;
export const SCORE_BRIDGE = 150;
export const SCORE_STAR = 100;

// Palette for sky, yard and interface.
export const COLORS = {
  skyTop: '#8ec9e8',
  skyBottom: '#dff2fb',
  hillFar: '#a9cf9e',
  hillNear: '#7fb573',
  ground: '#8a6844',
  groundTop: '#a37c50',
  pitWall: '#6e5133',
  pedestal: '#7d7d85',
  pedestalTop: '#9a9aa2',
  ink: '#22303a',
  panel: 'rgba(24, 36, 46, 0.88)',
  panelEdge: 'rgba(255, 255, 255, 0.25)',
  accent: '#f0b429',
  good: '#57b25e',
  bad: '#d94f3d',
};
