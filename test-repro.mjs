// Minimal repro: crate at 635.28, beam at 597.42 (end of step 1), one step, print contacts.
import { createPhysics, makeBody, makeStatic } from './game/src/physics.js';

globalThis.__PHYS_DEBUG = true;

const p = createPhysics();
p.addBody(makeStatic('box', 440, 692, { w: 880, h: 56, density: 1, restitution: 0.1, friction: 0.8, color: '#000' }));
const c1 = makeBody('crate', 'box', 440, 635.28, { w: 58, h: 58, density: 2.2, restitution: 0.05, friction: 0.55, color: '#000' });
const beam = makeBody('beam', 'box', 440, 597.42, { w: 132, h: 18, density: 1, restitution: 0.08, friction: 0.7, color: '#000' });
const c2 = makeBody('crate', 'box', 440, 559.42, { w: 58, h: 58, density: 2.2, restitution: 0.05, friction: 0.55, color: '#000' });
c1.vy = 0;
beam.vy = 25;
c2.vy = 25;
p.addBody(c1);
p.addBody(beam);
p.addBody(c2);
p.step(1 / 60, null);
console.log('after step: c1 y=', c1.y.toFixed(2), 'vy=', c1.vy.toFixed(1), '| beam y=', beam.y.toFixed(2), 'vy=', beam.vy.toFixed(1));
for (const ct of p.contacts) {
  console.log(`contact ${ct.a.kind}@${ct.a.id} -> ${ct.b.kind}@${ct.b.id} n=(${ct.nx.toFixed(2)},${ct.ny.toFixed(2)}) p=(${ct.px.toFixed(1)},${ct.py.toFixed(1)}) pen=${ct.pen.toFixed(2)} nImp=${ct.normalImpulse.toFixed(1)}`);
}
