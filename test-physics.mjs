// Isolated physics test: a crate falling onto a static ground box, and a crate resting
// on a beam resting on a crate (the tower unit). Run with node from build-physics-sandbox.
import { createPhysics, makeBody, makeStatic } from './game/src/physics.js';

globalThis.__PHYS_DEBUG = true;

function testFall() {
  const p = createPhysics();
  p.addBody(makeStatic('box', 440, 692, { w: 880, h: 56, density: 1, restitution: 0.1, friction: 0.8, color: '#000' }));
  const crate = makeBody('crate', 'box', 440, 500, { w: 58, h: 58, density: 2.2, restitution: 0.05, friction: 0.55, color: '#000' });
  p.addBody(crate);
  for (let i = 0; i < 120; i += 1) p.step(1 / 60, null);
  console.log('fall test: crate y =', crate.y.toFixed(1), 'vy =', crate.vy.toFixed(1), 'sleep =', crate.sleeping, '(expect y ~635, vy ~0)');
}

function testTower() {
  const p = createPhysics();
  p.addBody(makeStatic('box', 440, 692, { w: 880, h: 56, density: 1, restitution: 0.1, friction: 0.8, color: '#000' }));
  const c1 = makeBody('crate', 'box', 440, 635, { w: 58, h: 58, density: 2.2, restitution: 0.05, friction: 0.55, color: '#000' });
  const beam = makeBody('beam', 'box', 440, 597, { w: 132, h: 18, density: 1, restitution: 0.08, friction: 0.7, color: '#000' });
  const c2 = makeBody('crate', 'box', 440, 559, { w: 58, h: 58, density: 2.2, restitution: 0.05, friction: 0.55, color: '#000' });
  p.addBody(c1);
  p.addBody(beam);
  p.addBody(c2);
  p.step(1 / 60, null);
  for (const b of p.bodies) {
    console.log(`after step 1: ${b.kind}@${b.id} x=${b.x.toFixed(2)} y=${b.y.toFixed(2)} angle=${b.angle.toFixed(4)} vx=${b.vx.toFixed(2)} vy=${b.vy.toFixed(2)} w=${b.w.toFixed(4)}`);
  }
  for (let i = 1; i < 31; i += 1) {
    p.step(1 / 60, null);
    console.log(`step ${i + 1}: c1 y=${c1.y.toFixed(1)} vy=${c1.vy.toFixed(0)} | beam y=${beam.y.toFixed(1)} vy=${beam.vy.toFixed(0)} a=${beam.angle.toFixed(3)} | c2 y=${c2.y.toFixed(1)} vy=${c2.vy.toFixed(0)} a=${c2.angle.toFixed(3)}`);
  }
  console.log('tower test: c1 y =', c1.y.toFixed(1), 'beam y =', beam.y.toFixed(1), 'angle =', beam.angle.toFixed(3), 'c2 y =', c2.y.toFixed(1), 'angle =', c2.angle.toFixed(3));
  console.log('  (expect c1 ~635, beam ~597, c2 ~559, angles ~0)');
}

function testBounce() {
  // A rubber ball dropped from height must actually bounce: restitution is fixed
  // from the approach speed when the contact is found, so the rebound should be a
  // good fraction of the impact speed (it used to be exactly zero — every solver
  // pass recomputed restitution from the shrinking vn and ate the whole bounce).
  // And it must still settle to sleep afterwards, not bounce forever.
  const p = createPhysics();
  p.addBody(makeStatic('box', 440, 692, { w: 880, h: 56, density: 1, restitution: 0.1, friction: 0.8, color: '#000' }));
  const ball = makeBody('ball', 'circle', 300, 300, { r: 22, density: 0.9, restitution: 0.62, friction: 0.5, color: '#000' });
  p.addBody(ball);
  let impact = 0;
  let rebound = 0;
  for (let i = 0; i < 240; i += 1) {
    const before = ball.vy;
    p.step(1 / 60, null);
    if (impact === 0 && before > 200 && ball.vy < before - 100) {
      impact = before;
      rebound = ball.vy;
    }
  }
  const ratio = impact > 0 ? -rebound / impact : 0;
  console.log(`bounce test: impact vy = ${impact.toFixed(0)}, rebound vy = ${rebound.toFixed(0)}, effective restitution = ${ratio.toFixed(2)} (expect ~0.62, and > 0.4), settled sleeping = ${ball.sleeping} at y = ${ball.y.toFixed(1)} (expect ~642)`);
}

function testWindWake() {
  // A sleeping body must feel the wind: blowing wakes it and pushes it, instead of
  // the wind tool doing nothing to a settled scene.
  const p = createPhysics();
  p.addBody(makeStatic('box', 440, 692, { w: 880, h: 56, density: 1, restitution: 0.1, friction: 0.8, color: '#000' }));
  const ball = makeBody('ball', 'circle', 300, 642, { r: 22, density: 0.9, restitution: 0.62, friction: 0.5, color: '#000' });
  p.addBody(ball);
  for (let i = 0; i < 90; i += 1) p.step(1 / 60, null);
  const wasSleeping = ball.sleeping;
  for (let i = 0; i < 30; i += 1) p.step(1 / 60, { x: 900, y: 0 });
  console.log(`wind test: sleeping before = ${wasSleeping}, after wind vx = ${ball.vx.toFixed(0)} x = ${ball.x.toFixed(0)} (expect vx > 200, x moved right of 300)`);
}

testFall();
testTower();
testBounce();
testWindWake();
