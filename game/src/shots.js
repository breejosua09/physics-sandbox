// The screenshot scenes behind ?shot=build|collapse|vehicle|bridge. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, placing parts the way
// a player would, so the frame is what a short game really looks like and the same seed
// always gives the same frame. The toolbar and status bar are DOM, so they are in every
// shot automatically. Parts are placed with angle 0 in the shots: a staged scene must be
// exactly repeatable, and a tower built square is what a careful player builds.
import { FIELD, STEP } from './config.js';
import { SCREEN_PLAY } from './render.js';

/** Steps of the world forward by `seconds`, with no wind. */
function advance(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) world.step(STEP, null);
}

/** A crate-and-beam tower at (x, ground), `levels` high: crate 58 + beam 18 per level. */
function tower(world, x, levels) {
  for (let level = 0; level < levels; level += 1) {
    const y = FIELD.groundY - 29 - level * 76;
    world.spawnPart('crate', x, y, 0);
    if (level < levels - 1) world.spawnPart('beam', x, y - 38, 0);
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * Any other name is the build scene.
 */
export function stageShot(name, world) {
  world.reset();
  // The shots show the build tool in use: the Beam part button is the active one.
  world.state.tool = 'spawn';
  world.state.selectedPart = 'beam';
  if (name === 'collapse') {
    tower(world, 560, 6);
    advance(world, 2.2);
    const barrel = world.spawnPart('barrel', 622, FIELD.groundY - 26, 0);
    advance(world, 0.25);
    world.detonate(barrel);
    advance(world, 0.45);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'vehicle') {
    // A raised platform of pinned beams, and a car on it: a beam chassis resting on two
    // wheels, all kicked at the same speed. It starts near the platform's edge so it
    // leaves quickly, then flies in formation, caught mid-air.
    const platformA = world.spawnPart('beam', 250, 520, 0);
    const platformB = world.spawnPart('beam', 382, 520, 0);
    world.togglePin(platformA);
    world.togglePin(platformB);
    const chassis = world.spawnPart('beam', 380, 448, 0);
    const wheelA = world.spawnPart('wheel', 350, 484, 0);
    const wheelB = world.spawnPart('wheel', 410, 484, 0);
    for (const body of [chassis, wheelA, wheelB]) {
      body.vx = 400;
    }
    advance(world, 0.22);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'bridge') {
    // A bridge across the pit: two beams end to end, their inner ends resting on a
    // crate pier standing on the pit floor, their outer ends on the ground. A ball
    // hops on and rolls across it, and a small tower on the left so the height meter
    // reads. The beams must not overlap in x — overlapping beams spawn interpenetrating
    // and shove each other into the pit.
    world.spawnPart('crate', 970, FIELD.groundY + 27, 0);
    world.spawnPart('beam', 890, FIELD.groundY - 12, 0);
    world.spawnPart('beam', 1050, FIELD.groundY - 12, 0);
    tower(world, 300, 3);
    advance(world, 1.6);
    const ball = world.rollBall();
    ball.x = 830;
    ball.y = FIELD.groundY - 40;
    ball.vx = 220;
    ball.vy = -40;
    advance(world, 1.1);
    return { screen: SCREEN_PLAY };
  }
  // build: a tower going up, a beam still falling in, a wheel and a ball on the move —
  // each in its own lane, so nothing knocks anything else over.
  tower(world, 380, 4);
  world.spawnPart('crate', 700, FIELD.groundY - 29, 0);
  world.spawnPart('beam', 700, FIELD.groundY - 67, 0);
  world.spawnPart('beam', 540, 200, 0);
  const wheel = world.spawnPart('wheel', 180, FIELD.groundY - 27, 0);
  wheel.vx = 50;
  const ball = world.spawnPart('ball', 860, 180, 0);
  ball.vx = -40;
  advance(world, 2.2);
  return { screen: SCREEN_PLAY };
}
