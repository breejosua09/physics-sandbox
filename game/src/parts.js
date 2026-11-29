// parts.js — turns the part catalogue into physics bodies, and builds the
// one compound machine the yard knows about: a little car you can drive.
//
// Every part body carries a `data` payload with its skin (colours from the
// catalogue) so the renderer never has to know part physics, and a `kind`
// so the game rules can tell a ball from a barrel.

import { PARTS, STAR_R } from './config.js';
import { Body, PointJoint } from './physics.js';

export function makePart(kind, x, y, angle = 0) {
  const def = PARTS[kind];
  if (!def) throw new Error('unknown part kind: ' + kind);
  const body = new Body({
    label: kind,
    kind,
    shape: def.shape,
    x, y, angle,
    w: def.w, h: def.h, r: def.r,
    density: def.density,
    friction: def.friction,
    restitution: def.restitution,
    data: { fill: def.fill, edge: def.edge, trim: def.trim },
  });
  return body;
}

export function makeStar(x, y) {
  return new Body({
    label: 'star',
    kind: 'star',
    shape: 'circle',
    x, y, r: STAR_R,
    density: 0.9,
    friction: 0.45,
    restitution: 0.25,
    data: { fill: '#f5c542', edge: '#b8860b', trim: '#fff3c4' },
  });
}

// A drivable car: a beam for a chassis, two wheels bolted on with axle
// joints. The wheels keep their own spin, so driving torque goes straight
// to the wheels (see input.js) and the chassis just rides along. The
// whole car can be placed at an angle (e.g. sitting on a ramp): wheel
// positions and axle anchors are rotated with the chassis from the start,
// so the joints never have to yank anything into place.
export function buildVehicle(world, x, y, angle = 0) {
  const chassis = makePart('beam', x, y, angle);
  chassis.data = { fill: '#3f7fbf', edge: '#26507c', trim: '#dceefc' };
  world.add(chassis);
  const c = Math.cos(angle), s = Math.sin(angle);
  const place = (lx, ly) => [x + (lx * c - ly * s), y + (lx * s + ly * c)];
  const wheels = [];
  for (const dx of [-52, 52]) {
    const [wx, wy] = place(dx, 24);
    const wheel = makePart('wheel', wx, wy, angle);
    world.add(wheel);
    const [ax, ay] = place(dx, 10);
    world.joints.push(new PointJoint(wheel, chassis, wx, wy, ax, ay));
    wheels.push(wheel);
  }
  return { chassis, wheels };
}

// A plain static block for the yard's furniture (ground, pedestal, walls).
export function staticBox(label, cx, cy, w, h) {
  return new Body({
    label, shape: 'box', x: cx, y: cy, w, h,
    isStatic: true, friction: 0.7, restitution: 0,
  });
}
