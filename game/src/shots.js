// shots.js — the four deterministic screenshot scenes.
//
// Each scene stages a yard with fixed spawns and steps the simulation a
// fixed number of fixed steps, so the rendered frame is identical on
// every run: parts in motion for the cover, a tower mid-collapse, a car
// mid-flight off its ramp, and a ball crossing the pit bridge. Random
// decoration (impact particles, bursts) is muted while staging.

import { GROUND_TOP, STEP, BLAST_POWER } from './config.js';
import { Body, PointJoint } from './physics.js';
import { buildVehicle } from './parts.js';

// A ramp the renderer can see: a long beam held by two pin joints (a
// static body would be invisible — only yard furniture is drawn
// specially, and a toolbar beam is too short to launch a car).
function pinnedRamp(game, cx, cy, angle) {
  const beam = new Body({
    label: 'beam', kind: 'beam', shape: 'box', x: cx, y: cy, w: 315, h: 18, angle,
    density: 0.9, friction: 0.58, restitution: 0.03,
    data: { fill: '#c99a58', edge: '#8a6535', trim: '#a87c42' },
  });
  game.world.add(beam);
  const c = Math.cos(angle), s = Math.sin(angle);
  for (const d of [-120, 120]) {
    const px = cx + d * c, py = cy + d * s;
    game.world.joints.push(new PointJoint(beam, null, px, py, px, py));
  }
  return beam;
}

function run(game, steps) {
  for (let i = 0; i < steps; i++) game.update(STEP, null);
}

function sceneBuild(game) {
  // A construction in progress: two crates, a beam across them, a crate
  // and a glass panel on top, spares waiting at the side, and a ball
  // still falling towards the pile.
  game.spawnPart('crate', 336, GROUND_TOP - 30, 0);
  game.spawnPart('crate', 408, GROUND_TOP - 30, 0);
  game.spawnPart('beam', 372, GROUND_TOP - 70, 0);
  game.spawnPart('crate', 372, GROUND_TOP - 110, 0);
  game.spawnPart('glass', 372, GROUND_TOP - 132, -0.1);
  game.spawnPart('barrel', 528, GROUND_TOP - 29, 0);
  game.spawnPart('wheel', 600, GROUND_TOP - 27, 0);
  game.spawnPart('ball', 250, GROUND_TOP - 22, 0);
  game.spawnPart('ball', 478, 150, 0);
  run(game, 30);
}

function sceneCollapse(game) {
  // A seven-storey tower built slightly crooked, then a bomb blast at
  // its base: the frame catches it mid-topple. The blast's spin uses
  // Math.random, so it is wrapped in a seeded generator — same seed,
  // same collapse, every run.
  const kinds = ['crate', 'beam', 'crate', 'beam', 'crate', 'beam', 'crate'];
  const lean = [0, 2, -2, 4, -4, 7, -9];
  kinds.forEach((kind, i) => {
    const halfH = kind === 'crate' ? 30 : 10;
    const y = GROUND_TOP - halfH - i * 40;
    game.spawnPart(kind, 400 + lean[i], y, lean[i] * 0.004);
  });
  run(game, 24);
  let s = 1234567;
  const originalRandom = Math.random;
  Math.random = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  game.world.applyBlast(318, 520, 150, BLAST_POWER);
  Math.random = originalRandom;
  run(game, 36);
}

function sceneVehicle(game) {
  // A ramp down towards the pit and a little car launched off it: the car
  // starts parked on the ramp's top surface, rolls down gathering speed,
  // and the frame catches it airborne past the ramp's end.
  const rampAngle = 0.307;
  pinnedRamp(game, 620, 552, rampAngle);
  const car = buildVehicle(game.world, 543, 465, rampAngle);
  car.chassis.vx = 29; car.chassis.vy = 9;
  for (const wheel of car.wheels) { wheel.vx = 29; wheel.vy = 9; wheel.w = 3; }
  game.spawnPart('crate', 210, GROUND_TOP - 30, 0);
  game.spawnPart('barrel', 262, GROUND_TOP - 29, 0);
  run(game, 70);
}

function sceneBridge(game) {
  // A bridge a player could really build: two crates stacked in the pit
  // as a pier, two beams laid from the lips onto the pier, and the ball
  // already rolling across the deck towards the star. The frame is
  // taken early, while everything is exactly where it was built.
  const deckY = GROUND_TOP - 10;
  game.spawnPart('crate', 964, GROUND_TOP + 88, 0);
  game.spawnPart('crate', 964, GROUND_TOP + 28, 0);
  // The beams abut over the pier instead of overlapping: two boxes
  // spawned inside each other would be shoved apart by the solver.
  game.spawnPart('beam', 889, deckY, 0);
  game.spawnPart('beam', 1042, deckY, 0);
  game.spawnPart('crate', 300, GROUND_TOP - 30, 0);
  game.spawnPart('crate', 300, GROUND_TOP - 90, 0);
  const ball = game.spawnPart('ball', 840, deckY - 32, 0);
  run(game, 4);
  ball.vx = 210;
  run(game, 30);
}

const SCENES = {
  build: sceneBuild,
  collapse: sceneCollapse,
  vehicle: sceneVehicle,
  bridge: sceneBridge,
};

export function stageShot(game, name) {
  const scene = SCENES[name];
  if (!scene) return;
  game.world.onImpact = null;      // no impact particles in a still
  game.burst = () => {};           // no random bursts either
  scene(game);
  game.announcements.length = 0;
}
