// Bisect the stack: ground + crate + beam only, then ground + crate + beam + crate.
import { createPhysics, makeBody, makeStatic } from './game/src/physics.js';

function ground(p) {
  p.addBody(makeStatic('box', 440, 692, { w: 880, h: 56, density: 1, restitution: 0.1, friction: 0.8, color: '#000' }));
}
function crate(x, y) {
  return makeBody('crate', 'box', x, y, { w: 58, h: 58, density: 2.2, restitution: 0.05, friction: 0.55, color: '#000' });
}
function beam(x, y) {
  return makeBody('beam', 'box', x, y, { w: 132, h: 18, density: 1, restitution: 0.08, friction: 0.7, color: '#000' });
}

function run(label, bodies, steps) {
  const p = createPhysics();
  ground(p);
  for (const b of bodies) p.addBody(b);
  console.log(`--- ${label} ---`);
  for (let i = 0; i < steps; i += 1) {
    p.step(1 / 60, null);
    if (i % 10 === 9 || i < 4) {
      console.log(`step ${i + 1}: ` + bodies.map((b) => `${b.kind} y=${b.y.toFixed(1)} vy=${b.vy.toFixed(0)}`).join(' | '));
    }
  }
}

run('crate + beam (no top crate)', [crate(440, 635), beam(440, 597)], 60);
run('crate + beam + crate', [crate(440, 635), beam(440, 597), crate(440, 559)], 60);

// A full 4-level tower, as the build shot places it, over the shot's 2.2 s.
function tower4() {
  const p = createPhysics();
  ground(p);
  const parts = [];
  for (let level = 0; level < 4; level += 1) {
    const y = 664 - 29 - level * 76;
    parts.push(crate(380, y));
    if (level < 3) parts.push(beam(380, y - 38));
  }
  for (const b of parts) p.addBody(b);
  for (let i = 0; i < 132; i += 1) {
    p.step(1 / 60, null);
    if (i % 22 === 21) {
      console.log(`step ${i + 1}: angles ` + parts.map((b) => ((b.angle * 180 / Math.PI).toFixed(1))).join(', ') + ` | top crate y=${parts[parts.length - 1].y.toFixed(1)}`);
    }
  }
  console.log('--- 4-level tower after 2.2 s ---');
  for (const b of parts) console.log(`  ${b.kind} x=${b.x.toFixed(1)} y=${b.y.toFixed(1)} angle=${(b.angle * 180 / Math.PI).toFixed(1)}deg sleep=${b.sleeping}`);
}
tower4();

// Circles: a ball dropped on the ground and a star resting on a pedestal must stay put.
function ball(x, y) {
  return makeBody('ball', 'circle', x, y, { r: 22, density: 0.9, restitution: 0.62, friction: 0.5, color: '#000' });
}
function runCircles() {
  const p = createPhysics();
  ground(p);
  p.addBody(makeStatic('box', 1180, 624, { w: 26, h: 80, density: 1, restitution: 0.1, friction: 0.7, color: '#000' }));
  const b = ball(300, 300);
  const star = makeBody('target', 'circle', 1180, 564, { r: 20, density: 0.8, restitution: 0.3, friction: 0.5, color: '#000' });
  p.addBody(b);
  p.addBody(star);
  for (let i = 0; i < 120; i += 1) p.step(1 / 60, null);
  console.log(`--- circles --- ball y=${b.y.toFixed(1)} (expect ~642, resting on ground) | star y=${star.y.toFixed(1)} x=${star.x.toFixed(1)} (expect ~564, 1180, still on pedestal)`);
}
runCircles();
