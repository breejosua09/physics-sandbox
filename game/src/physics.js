// physics.js — TumbleYard's rigid-body engine, written for this game.
//
// Bodies are circles and oriented boxes. The solver is a sequential-impulse
// solver with warm starting: contacts remember their accumulated impulses
// between steps and hand them back, which is what lets a tower of crates
// stand still instead of buzzing. Three behaviours are worth calling out:
//
//  * Restitution is locked per contact from the approach speed measured
//    BEFORE the solver runs (and only when that approach beats
//    REST_MIN_SPEED). Recomputing the bounce from the ever-shrinking
//    in-solver velocity would converge to zero bounce; locking it is what
//    makes a dropped rubber ball actually rebound at ~0.62.
//  * Sleeping bodies stop integrating entirely. The wind tool, blasts,
//    grabs and hard impacts wake them again.
//  * Point joints pin a body to the world (the Pin tool) or bolt a wheel
//    to a chassis anchor (an axle), solved in the same iteration loop.

import {
  GRAVITY, SUBSTEPS, SOLVER_PASSES, REST_MIN_SPEED,
  SLEEP_SPEED, SLEEP_SPIN, SLEEP_DELAY, SLOP, BAUMGARTE,
  GRAB_STIFFNESS, GRAB_DAMPING,
} from './config.js';

let nextBodyId = 1;

export class Body {
  constructor(opts) {
    this.id = nextBodyId++;
    this.label = opts.label || opts.shape;
    this.shape = opts.shape;                    // 'box' | 'circle'
    this.x = opts.x || 0;
    this.y = opts.y || 0;
    this.angle = opts.angle || 0;
    this.hw = (opts.w || 0) / 2;                // box half width
    this.hh = (opts.h || 0) / 2;                // box half height
    this.r = opts.r || 0;                       // circle radius
    this.vx = 0; this.vy = 0; this.w = 0;
    this.friction = opts.friction ?? 0.5;
    this.restitution = opts.restitution ?? 0;
    this.isStatic = !!opts.isStatic;
    this.kind = opts.kind || opts.label || null; // part kind, for the game
    this.data = opts.data || null;              // game-side payload (skin…)
    const density = opts.density ?? 1;
    if (this.isStatic) {
      this.mass = Infinity; this.invMass = 0;
      this.inertia = Infinity; this.invInertia = 0;
    } else if (this.shape === 'circle') {
      this.mass = density * Math.PI * this.r * this.r / 1000;
      this.inertia = 0.5 * this.mass * this.r * this.r;
      this.invMass = 1 / this.mass;
      this.invInertia = 1 / this.inertia;
    } else {
      const w = this.hw * 2, h = this.hh * 2;
      this.mass = density * w * h / 1000;
      this.inertia = this.mass * (w * w + h * h) / 12;
      this.invMass = 1 / this.mass;
      this.invInertia = 1 / this.inertia;
    }
    this.asleep = false;
    this.sleepTime = 0;
    this.fx = 0; this.fy = 0; this.torque = 0;  // per-step force scratch
  }

  get speed2() { return this.vx * this.vx + this.vy * this.vy; }

  // Aliases the headless tools like to read: `sleep`/`sleeping` for the
  // sleep state, `va` for angular velocity (the field itself is `w`).
  get sleep() { return this.asleep; }
  set sleep(v) { this.asleep = !!v; }
  get sleeping() { return this.asleep; }
  set sleeping(v) { this.asleep = !!v; }
  get va() { return this.w; }
  set va(v) { this.w = v; }

  wake() {
    if (this.isStatic) return;
    this.asleep = false;
    this.sleepTime = 0;
  }

  // Velocity of the material point at world offset (rx, ry) from centre.
  pointVelocity(rx, ry) {
    return [this.vx - this.w * ry, this.vy + this.w * rx];
  }

  applyImpulse(jx, jy, rx, ry) {
    // Deliberately does NOT wake the body: the solver fires impulses at
    // resting bodies every step, and waking on each one would keep the
    // sleep timer reset forever. Waking is the caller's job (tools,
    // blasts, hard impacts — see World).
    if (this.isStatic) return;
    this.vx += jx * this.invMass;
    this.vy += jy * this.invMass;
    this.w += (rx * jy - ry * jx) * this.invInertia;
  }

  corners() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const { hw, hh, x, y } = this;
    return [
      [x + (hw * c - hh * s), y + (hw * s + hh * c)],
      [x + (-hw * c - hh * s), y + (-hw * s + hh * c)],
      [x + (-hw * c + hh * s), y + (-hw * s - hh * c)],
      [x + (hw * c + hh * s), y + (hw * s - hh * c)],
    ];
  }
}

// ---------------------------------------------------------------- contacts

class Contact {
  constructor(a, b, nx, ny, px, py, pen) {
    this.a = a; this.b = b;
    this.nx = nx; this.ny = ny;         // points from a towards b
    this.px = px; this.py = py;         // world contact point
    this.pen = pen;
    this.normalImpulse = 0; this.tangentImpulse = 0;       // accumulated impulses (warm start)
    this.bias = 0;                      // locked restitution+bias velocity
    this.mu = Math.sqrt(a.friction * b.friction);
    this.massN = 0; this.massT = 0;
    this.raX = 0; this.raY = 0; this.rbX = 0; this.rbY = 0;
  }

  key() { return this.a.id < this.b.id ? this.a.id + ':' + this.b.id : this.b.id + ':' + this.a.id; }
}

function circleCircle(a, b, out) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return;
  const d = Math.sqrt(d2) || 0.0001;
  const nx = dx / d, ny = dy / d;
  out.push(new Contact(a, b, nx, ny, a.x + nx * a.r, a.y + ny * a.r, rr - d));
}

function circleBox(circle, box, flip, out) {
  // Work in the box's frame, where the box is axis-aligned.
  const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
  const dx = circle.x - box.x, dy = circle.y - box.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  const qx = Math.max(-box.hw, Math.min(box.hw, lx));
  const qy = Math.max(-box.hh, Math.min(box.hh, ly));
  let nx, ny, pen, px, py;
  if (qx === lx && qy === ly) {
    // Centre inside the box: leave through the nearest face.
    const left = lx + box.hw, right = box.hw - lx;
    const top = ly + box.hh, bottom = box.hh - ly;
    const m = Math.min(left, right, top, bottom);
    if (m === left) { nx = -1; ny = 0; px = -box.hw; py = ly; pen = circle.r + left; }
    else if (m === right) { nx = 1; ny = 0; px = box.hw; py = ly; pen = circle.r + right; }
    else if (m === top) { nx = 0; ny = -1; px = lx; py = -box.hh; pen = circle.r + top; }
    else { nx = 0; ny = 1; px = lx; py = box.hh; pen = circle.r + bottom; }
  } else {
    const ex = lx - qx, ey = ly - qy;
    const d2 = ex * ex + ey * ey;
    if (d2 >= circle.r * circle.r) return;
    const d = Math.sqrt(d2) || 0.0001;
    nx = ex / d; ny = ey / d; pen = circle.r - d; px = qx; py = qy;
  }
  // Back to world space. The local normal points from box to circle; a
  // Contact's normal must point from its a body to its b body, so the
  // circle-first ordering negates it and the box-first one keeps it.
  const wc = Math.cos(box.angle), ws = Math.sin(box.angle);
  const wnx = nx * wc - ny * ws, wny = nx * ws + ny * wc;
  const wpx = box.x + (px * wc - py * ws), wpy = box.y + (px * ws + py * wc);
  if (flip) out.push(new Contact(box, circle, wnx, wny, wpx, wpy, pen));
  else out.push(new Contact(circle, box, -wnx, -wny, wpx, wpy, pen));
}

// Box-box: SAT for the axis of least penetration, then clip the incident
// face of the other box against the reference face to find the points.
function boxBox(a, b, out) {
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    axes.push([c, s], [-s, c]);
  }
  let bestPen = Infinity, bestAxis = -1;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = axes[i];
    let mnA = Infinity, mxA = -Infinity, mnB = Infinity, mxB = -Infinity;
    for (const body of [a, b]) {
      let mn = Infinity, mx = -Infinity;
      for (const [px, py] of body.corners()) {
        const d = px * ax + py * ay;
        if (d < mn) mn = d;
        if (d > mx) mx = d;
      }
      if (body === a) { mnA = mn; mxA = mx; } else { mnB = mn; mxB = mx; }
    }
    const pen = Math.min(mxA, mxB) - Math.max(mnA, mnB);
    if (pen <= 0) return;
    if (pen < bestPen) { bestPen = pen; bestAxis = i; }
  }
  // Reference box owns the axis; the normal must point from ref to other.
  const ref = bestAxis < 2 ? a : b;
  const other = ref === a ? b : a;
  let [nx, ny] = axes[bestAxis];
  if ((other.x - ref.x) * nx + (other.y - ref.y) * ny < 0) { nx = -nx; ny = -ny; }
  // Reference face: walk the ref corners and keep the two with the largest
  // projection on the normal — they form the face the other box rests on.
  const refCorners = ref.corners().map(([px, py]) => ({ p: [px, py], d: px * nx + py * ny }));
  refCorners.sort((p, q) => q.d - p.d);
  const faceA = refCorners[0].p, faceB = refCorners[1].p;
  const faceLevel = refCorners[0].d;
  // Incident face: the two corners of `other` with the smallest projection.
  const othCorners = other.corners().map(([px, py]) => ({ p: [px, py], d: px * nx + py * ny }));
  othCorners.sort((p, q) => p.d - q.d);
  let seg = [othCorners[0].p, othCorners[1].p];
  // Clip the incident segment to the reference face's span.
  const tx = -ny, ty = nx;                       // face tangent
  const t0 = faceA[0] * tx + faceA[1] * ty;
  const t1 = faceB[0] * tx + faceB[1] * ty;
  const lo = Math.min(t0, t1), hi = Math.max(t0, t1);
  seg = clipSegment(seg, tx, ty, lo, hi);
  for (const [px, py] of seg) {
    const depth = faceLevel - (px * nx + py * ny);
    if (depth > -1) {
      if (ref === a) out.push(new Contact(a, b, nx, ny, px, py, Math.max(depth, bestPen * 0.5)));
      else out.push(new Contact(a, b, -nx, -ny, px, py, Math.max(depth, bestPen * 0.5)));
    }
  }
}

function clipSegment(seg, tx, ty, lo, hi) {
  const out = [];
  const d0 = seg[0][0] * tx + seg[0][1] * ty;
  const d1 = seg[1][0] * tx + seg[1][1] * ty;
  if (d0 >= lo && d0 <= hi) out.push(seg[0]);
  if (d1 >= lo && d1 <= hi) out.push(seg[1]);
  if ((d0 < lo && d1 > lo) || (d0 > lo && d1 < lo)) {
    const t = (lo - d0) / (d1 - d0);
    out.push([seg[0][0] + (seg[1][0] - seg[0][0]) * t, seg[0][1] + (seg[1][1] - seg[0][1]) * t]);
  }
  if ((d0 < hi && d1 > hi) || (d0 > hi && d1 < hi)) {
    const t = (hi - d0) / (d1 - d0);
    out.push([seg[0][0] + (seg[1][0] - seg[0][0]) * t, seg[0][1] + (seg[1][1] - seg[0][1]) * t]);
  }
  return out.slice(0, 2);
}

function collide(a, b, out) {
  if (a.shape === 'circle' && b.shape === 'circle') circleCircle(a, b, out);
  else if (a.shape === 'circle') circleBox(a, b, false, out);
  else if (b.shape === 'circle') circleBox(b, a, true, out);
  else boxBox(a, b, out);
}

// ------------------------------------------------------------------ joints

// A point joint holds body a's local anchor on body b's local anchor — or
// on a fixed world point when b is null (the Pin tool). Axles use the same
// joint with b = chassis; the wheel stays free to spin around the anchor.
export class PointJoint {
  constructor(a, b, anchorAx, anchorAy, anchorBx, anchorBy) {
    this.a = a; this.b = b;
    this.localAx = anchorAx - a.x; this.localAy = anchorAy - a.y;
    // rotate the world offset into a's local frame
    const c = Math.cos(-a.angle), s = Math.sin(-a.angle);
    const lx = this.localAx, ly = this.localAy;
    this.localAx = lx * c - ly * s; this.localAy = lx * s + ly * c;
    if (b) {
      const dx = anchorBx - b.x, dy = anchorBy - b.y;
      const bc = Math.cos(-b.angle), bs = Math.sin(-b.angle);
      this.localBx = dx * bc - dy * bs; this.localBy = dx * bs + dy * bc;
    } else {
      this.worldX = anchorBx; this.worldY = anchorBy;
    }
    this.jx = 0; this.jy = 0;
  }

  anchorA() {
    const c = Math.cos(this.a.angle), s = Math.sin(this.a.angle);
    return [this.a.x + (this.localAx * c - this.localAy * s),
            this.a.y + (this.localAx * s + this.localAy * c)];
  }

  anchorB() {
    if (!this.b) return [this.worldX, this.worldY];
    const c = Math.cos(this.b.angle), s = Math.sin(this.b.angle);
    return [this.b.x + (this.localBx * c - this.localBy * s),
            this.b.y + (this.localBx * s + this.localBy * c)];
  }

  prepare() {
    const [ax, ay] = this.anchorA();
    const [bx, by] = this.anchorB();
    this.errX = bx - ax; this.errY = by - ay;
    this.raX = ax - this.a.x; this.raY = ay - this.a.y;
    this.rbX = this.b ? bx - this.b.x : 0; this.rbY = this.b ? by - this.b.y : 0;
  }

  solve(dt) {
    // Two scalar passes (x then y), each with the anchor pair's effective
    // mass along that axis and a gentle positional bias pulling the two
    // anchors back together.
    for (const axis of [0, 1]) {
      const [ax, ay] = this.anchorA();
      const [bx, by] = this.anchorB();
      const ra = [ax - this.a.x, ay - this.a.y];
      const rb = this.b ? [bx - this.b.x, by - this.b.y] : [0, 0];
      const pa = this.a.pointVelocity(ra[0], ra[1]);
      const pb = this.b ? this.b.pointVelocity(rb[0], rb[1]) : [0, 0];
      const err = axis === 0 ? bx - ax : by - ay;
      const vel = axis === 0 ? pb[0] - pa[0] : pb[1] - pa[1];
      // For axis unit n, the rotational term is (r x n)^2 * invInertia.
      const nx = axis === 0 ? 1 : 0, ny = axis === 0 ? 0 : 1;
      const crossA = ra[0] * ny - ra[1] * nx;
      const crossB = rb[0] * ny - rb[1] * nx;
      const ka = this.a.invMass + this.a.invInertia * crossA * crossA;
      const kb = this.b ? this.b.invMass + this.b.invInertia * crossB * crossB : 0;
      const mass = 1 / Math.max(ka + kb, 1e-9);
      // err is (anchorB - anchorA) and vel is d(err)/dt, so the target
      // velocity that closes the gap is NEGATIVE feedback on err.
      const bias = Math.max(-400, Math.min(400, -0.2 * err / dt));
      const lambda = -(vel - bias) * mass;
      const jx = axis === 0 ? lambda : 0;
      const jy = axis === 0 ? 0 : lambda;
      this.a.applyImpulse(-jx, -jy, ra[0], ra[1]);
      if (this.b) this.b.applyImpulse(jx, jy, rb[0], rb[1]);
    }
  }
}

// ------------------------------------------------------------------- world

export class World {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.contacts = [];
    this.cache = new Map();          // pairKey -> [cached contact points]
    this.gravity = GRAVITY;
    this.gravityOn = true;
    this.wind = null;                // { x, y } wind acceleration, px/s^2
    this.grab = null;                // { body, lx, ly, tx, ty }
    this.time = 0;
    this.onImpact = null;            // (contact, approachSpeed) callback
  }

  add(body) { this.bodies.push(body); return body; }
  addBody(body) { return this.add(body); }

  remove(body) {
    this.bodies = this.bodies.filter((b) => b !== body);
    this.joints = this.joints.filter((j) => j.a !== body && j.b !== body);
    if (this.grab && this.grab.body === body) this.grab = null;
  }

  clear() {
    this.bodies.length = 0;
    this.joints.length = 0;
    this.cache.clear();
    this.grab = null;
  }

  bodyAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.isStatic) continue;
      if (b.shape === 'circle') {
        const dx = x - b.x, dy = y - b.y;
        if (dx * dx + dy * dy <= b.r * b.r) return b;
      } else {
        const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        const dx = x - b.x, dy = y - b.y;
        const lx = dx * c - dy * s, ly = dx * s + dy * c;
        if (Math.abs(lx) <= b.hw && Math.abs(ly) <= b.hh) return b;
      }
    }
    return null;
  }

  // Radial blast: everything awake in range gets pushed away from (x, y).
  applyBlast(x, y, radius, power) {
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius + (b.shape === 'circle' ? b.r : b.hw)) continue;
      b.wake();
      const fall = Math.max(0, 1 - d / (radius + 60));
      const kick = power * fall;
      const nx = d > 1 ? dx / d : 0, ny = d > 1 ? dy / d : -1;
      b.vx += nx * kick;
      b.vy += ny * kick - 90 * fall;
      b.w += (Math.random() - 0.5) * 3 * fall;
    }
  }

  startGrab(body, x, y) {
    body.wake();
    const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
    const dx = x - body.x, dy = y - body.y;
    this.grab = {
      body, tx: x, ty: y,
      lx: dx * c - dy * s, ly: dx * s + dy * c,
    };
  }

  moveGrab(x, y) { if (this.grab) { this.grab.tx = x; this.grab.ty = y; } }
  endGrab() { this.grab = null; }

  // step(dt, wind): wind, when given, is an acceleration vector { x, y }
  // in px/s^2 blown across the whole yard for this step. Blowing wakes
  // sleeping bodies — a settled scene must still feel the wind tool.
  step(dt, wind = null) {
    this.wind = wind;
    const h = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) this.substep(h);
    this.time += dt;
  }

  substep(h) {
    const bodies = this.bodies;
    // --- forces: gravity, wind (which also wakes), the grab spring.
    const blowing = this.wind && (this.wind.x !== 0 || this.wind.y !== 0);
    for (const b of bodies) {
      if (b.isStatic) continue;
      if (b.asleep) {
        if (blowing) {
          b.wake();
          b.vx += this.wind.x * h;
          b.vy += this.wind.y * h;
        }
        continue;
      }
      if (this.gravityOn) b.vy += this.gravity * h;
      if (blowing) {
        b.vx += this.wind.x * h;
        b.vy += this.wind.y * h;
      }
      if (b.fx || b.fy || b.torque) {
        b.vx += b.fx * b.invMass * h;
        b.vy += b.fy * b.invMass * h;
        b.w += b.torque * b.invInertia * h;
        b.fx = 0; b.fy = 0; b.torque = 0;
      }
    }
    // Grab spring: pull the grabbed point towards the pointer.
    if (this.grab) {
      const b = this.grab.body;
      if (!b.isStatic && bodies.includes(b)) {
        const c = Math.cos(b.angle), s = Math.sin(b.angle);
        const gx = b.x + (this.grab.lx * c - this.grab.ly * s);
        const gy = b.y + (this.grab.lx * s + this.grab.ly * c);
        const [pvx, pvy] = b.pointVelocity(gx - b.x, gy - b.y);
        const ax = (this.grab.tx - gx) * GRAB_STIFFNESS - pvx * GRAB_DAMPING * 0.4;
        const ay = (this.grab.ty - gy) * GRAB_STIFFNESS - pvy * GRAB_DAMPING * 0.4;
        const jx = ax * b.mass * h * 0.14, jy = ay * b.mass * h * 0.14;
        b.applyImpulse(jx, jy, gx - b.x, gy - b.y);
      }
    }

    // --- collision detection. Bodies joined by a joint never collide
    // with each other: a wheel overlaps its chassis by design, and
    // contacts there would fight the axle every single step.
    const joinedPairs = new Set();
    for (const j of this.joints) {
      if (j.b) joinedPairs.add(j.a.id < j.b.id ? j.a.id + ':' + j.b.id : j.b.id + ':' + j.a.id);
    }
    const fresh = [];
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        if (a.invMass + b.invMass === 0) continue;
        if (joinedPairs.has(a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id)) continue;
        if (a.asleep && b.asleep) continue;
        if (a.asleep && b.isStatic) continue;
        if (b.asleep && a.isStatic) continue;
        // Cheap bounds reject.
        const ra = a.shape === 'circle' ? a.r : Math.hypot(a.hw, a.hh);
        const rb = b.shape === 'circle' ? b.r : Math.hypot(b.hw, b.hh);
        const dx = b.x - a.x, dy = b.y - a.y;
        if (dx * dx + dy * dy > (ra + rb) * (ra + rb)) continue;
        collide(a, b, fresh);
      }
    }

    // --- match fresh contacts to cached ones for warm starting, and lock
    // each contact's restitution bias from the PRE-SOLVE approach speed.
    const newCache = new Map();
    for (const ct of fresh) {
      const key = ct.key();
      const old = this.cache.get(key) || [];
      let bestMatch = null, bestD = 25;
      for (const oc of old) {
        const d = Math.hypot(oc.px - ct.px, oc.py - ct.py);
        if (d < bestD) { bestD = d; bestMatch = oc; }
      }
      if (bestMatch) {
        ct.normalImpulse = bestMatch.normalImpulse;
        ct.tangentImpulse = bestMatch.tangentImpulse;
        old.splice(old.indexOf(bestMatch), 1);
      }
      // Pre-solve relative normal velocity at the contact point.
      const [vax, vay] = ct.a.pointVelocity(ct.px - ct.a.x, ct.py - ct.a.y);
      const [vbx, vby] = ct.b.pointVelocity(ct.px - ct.b.x, ct.py - ct.b.y);
      const vn = (vbx - vax) * ct.nx + (vby - vay) * ct.ny;
      const approach = -vn;
      const e = Math.max(ct.a.restitution, ct.b.restitution);
      const bounce = approach > REST_MIN_SPEED ? e * approach : 0;
      const push = BAUMGARTE * Math.max(0, ct.pen - SLOP) / h;
      ct.bias = Math.max(bounce, Math.min(push, 900));
      if (approach > 130 && this.onImpact) this.onImpact(ct, approach);
      // A fast awake body wakes a sleeping partner it just touched.
      if (ct.a.asleep && !ct.b.asleep && ct.b.speed2 > 1600) ct.a.wake();
      if (ct.b.asleep && !ct.a.asleep && ct.a.speed2 > 1600) ct.b.wake();
      if (!newCache.has(key)) newCache.set(key, []);
      newCache.get(key).push(ct);
      // Effective masses along normal and tangent.
      ct.raX = ct.px - ct.a.x; ct.raY = ct.py - ct.a.y;
      ct.rbX = ct.px - ct.b.x; ct.rbY = ct.py - ct.b.y;
      const rnA = ct.raX * ct.ny - ct.raY * ct.nx;
      const rnB = ct.rbX * ct.ny - ct.rbY * ct.nx;
      ct.massN = 1 / Math.max(ct.a.invMass + ct.b.invMass +
        ct.a.invInertia * rnA * rnA + ct.b.invInertia * rnB * rnB, 1e-9);
      const tx = -ct.ny, ty = ct.nx;
      const rtAc = ct.raX * ty - ct.raY * tx;
      const rtBc = ct.rbX * ty - ct.rbY * tx;
      ct.massT = 1 / Math.max(ct.a.invMass + ct.b.invMass +
        ct.a.invInertia * rtAc * rtAc + ct.b.invInertia * rtBc * rtBc, 1e-9);
      // Warm start: hand back last step's accumulated impulses.
      if (ct.normalImpulse || ct.tangentImpulse) {
        const jx = ct.nx * ct.normalImpulse + tx * ct.tangentImpulse;
        const jy = ct.ny * ct.normalImpulse + ty * ct.tangentImpulse;
        ct.a.applyImpulse(-jx, -jy, ct.raX, ct.raY);
        ct.b.applyImpulse(jx, jy, ct.rbX, ct.rbY);
      }
    }
    this.cache = newCache;
    this.contacts = fresh;

    // --- solve. Joints get two rounds per pass: an axle carrying a
    // chassis needs the extra convergence or it visibly stretches.
    for (const j of this.joints) j.prepare();
    for (let pass = 0; pass < SOLVER_PASSES; pass++) {
      for (const j of this.joints) { j.solve(h); j.solve(h); }
      for (const ct of fresh) this.solveContact(ct);
    }

    // --- integrate positions, then sleep bookkeeping. A body may only
    // fall asleep when its whole contact island is calm: a slow crate on
    // top of a still-shuffling stack must stay awake, or the stack would
    // freeze mid-settle. A sleeping body that somehow gains real speed
    // (a joint yanked it, a solver shove) wakes back up; otherwise its
    // velocity is held at zero so phantom energy cannot build up.
    for (const b of bodies) {
      if (b.isStatic) continue;
      if (b.asleep) {
        if (b.speed2 > (SLEEP_SPEED * 4) * (SLEEP_SPEED * 4) || Math.abs(b.w) > SLEEP_SPIN * 4) {
          b.wake();
        } else {
          b.vx = 0; b.vy = 0; b.w = 0;
          continue;
        }
      }
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.w * h;
      const slow = b.speed2 < SLEEP_SPEED * SLEEP_SPEED && Math.abs(b.w) < SLEEP_SPIN;
      if (slow && this.islandCalm(b)) {
        b.sleepTime += h;
        if (b.sleepTime >= SLEEP_DELAY) {
          b.asleep = true;
          b.vx = 0; b.vy = 0; b.w = 0;
        }
      } else {
        b.sleepTime = 0;
      }
    }
  }

  islandCalm(body) {
    for (const ct of this.contacts) {
      let other = null;
      if (ct.a === body) other = ct.b;
      else if (ct.b === body) other = ct.a;
      else continue;
      if (other.isStatic || other.asleep) continue;
      if (other.speed2 > (SLEEP_SPEED * 2.5) * (SLEEP_SPEED * 2.5)) return false;
      if (Math.abs(other.w) > SLEEP_SPIN * 2.5) return false;
    }
    return true;
  }

  solveContact(ct) {
    const { a, b } = ct;
    // Tangent (friction) first, clamped by the normal load so far.
    const tx = -ct.ny, ty = ct.nx;
    {
      const [vax, vay] = a.pointVelocity(ct.raX, ct.raY);
      const [vbx, vby] = b.pointVelocity(ct.rbX, ct.rbY);
      const vt = (vbx - vax) * tx + (vby - vay) * ty;
      let lambda = -vt * ct.massT;
      const maxF = ct.mu * ct.normalImpulse;
      const next = Math.max(-maxF, Math.min(maxF, ct.tangentImpulse + lambda));
      lambda = next - ct.tangentImpulse;
      ct.tangentImpulse = next;
      a.applyImpulse(-tx * lambda, -ty * lambda, ct.raX, ct.raY);
      b.applyImpulse(tx * lambda, ty * lambda, ct.rbX, ct.rbY);
    }
    // Normal: drive the separation velocity towards the locked bias.
    {
      const [vax, vay] = a.pointVelocity(ct.raX, ct.raY);
      const [vbx, vby] = b.pointVelocity(ct.rbX, ct.rbY);
      const vn = (vbx - vax) * ct.nx + (vby - vay) * ct.ny;
      let lambda = (ct.bias - vn) * ct.massN;
      const next = Math.max(0, ct.normalImpulse + lambda);
      lambda = next - ct.normalImpulse;
      ct.normalImpulse = next;
      a.applyImpulse(-ct.nx * lambda, -ct.ny * lambda, ct.raX, ct.raY);
      b.applyImpulse(ct.nx * lambda, ct.ny * lambda, ct.rbX, ct.rbY);
    }
  }
}

// Convenience factories, handy for tests and tools.
export function boxBody(opts) { return new Body({ ...opts, shape: 'box' }); }
export function circleBody(opts) { return new Body({ ...opts, shape: 'circle' }); }

// Functional front door: makeBody/makeStatic build bodies, createPhysics
// starts an empty world. The headless tests drive the engine through
// these: makeBody(label, shape, x, y, opts), makeStatic(shape, x, y, opts)
// — sizes and surfaces always come from the caller's options.
export function makeBody(label, shape, x, y, opts = {}) {
  const body = new Body({ ...opts, label, shape, x, y, isStatic: false });
  if (opts.color) body.color = opts.color;
  return body;
}

export function makeStatic(shape, x, y, opts = {}) {
  const body = new Body({ ...opts, label: opts.label || 'static', shape, x, y, isStatic: true });
  if (opts.color) body.color = opts.color;
  return body;
}

export function createPhysics() { return new World(); }
