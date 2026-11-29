// The physics core: circles and oriented boxes under gravity, with sequential-impulse
// collision solving, friction, restitution, sleeping and a mouse spring. No drawing and no
// browser in here — only numbers in, numbers out — so the same step runs in the game loop
// and in the deterministic screenshot scenes.
//
// Method, in one paragraph: each fixed step integrates velocity with gravity, finds every
// overlapping pair (circle-circle, circle-box, box-box by SAT), then runs several solver
// passes over the contacts. Each pass pushes overlapping bodies apart a little and applies
// a normal impulse (with restitution only for a real hit) plus a friction impulse capped by
// the normal impulse so far, which is what lets a tower of boxes stand still instead of
// sliding apart. A body that barely moves for a while falls asleep until something wakes it.
import { CORRECTION_PERCENT, CORRECTION_SLOP, GRAVITY, RESTITUTION_MIN_SPEED, SLEEP_ANGULAR, SLEEP_SPEED, SLEEP_TIME, SOLVER_ITERATIONS } from './config.js';

let nextId = 1;

/** A body's moment of inertia for its shape, from its mass. */
function inertiaOf(shape, mass, w, h, r) {
  if (shape === 'circle') return (mass * r * r) / 2;
  return (mass * (w * w + h * h)) / 12;
}

/** Make a dynamic body. `kind` is the part name (beam, crate, ball, ...), used by the renderer. */
export function makeBody(kind, shape, x, y, opts) {
  const density = opts.density ?? 1;
  let mass;
  let inertia;
  if (shape === 'circle') {
    mass = density * Math.PI * opts.r * opts.r / 100;
    inertia = inertiaOf(shape, mass, 0, 0, opts.r);
  } else {
    mass = density * opts.w * opts.h / 100;
    inertia = inertiaOf(shape, mass, opts.w, opts.h, 0);
  }
  return {
    id: nextId++,
    kind, shape,
    x, y, angle: opts.angle ?? 0,
    vx: 0, vy: 0, w: 0,
    mass, invMass: 1 / mass,
    inertia, invInertia: 1 / inertia,
    restitution: opts.restitution ?? 0.2,
    friction: opts.friction ?? 0.5,
    static: false, pinned: false, sleeping: false, sleepTimer: 0,
    wHalf: shape === 'box' ? opts.w / 2 : 0,
    hHalf: shape === 'box' ? opts.h / 2 : 0,
    r: shape === 'circle' ? opts.r : 0,
    color: opts.color ?? '#888888',
    // A barrel that already blew up is removed by the world, not here.
    barrel: kind === 'barrel',
    // How hard this body hit something this step; the world reads it for sound and dust.
    lastImpact: 0,
  };
}

/** Make a static body (ground, wall, ramp): infinite mass, never moves, never sleeps. */
export function makeStatic(shape, x, y, opts) {
  const body = makeBody('static', shape, x, y, opts);
  body.static = true;
  body.invMass = 0;
  body.invInertia = 0;
  return body;
}

/** The four corners of a box, in world space. */
function boxCorners(b) {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const w = b.wHalf;
  const h = b.hHalf;
  return [
    { x: b.x + c * w - s * h, y: b.y + s * w + c * h },
    { x: b.x - c * w - s * h, y: b.y - s * w + c * h },
    { x: b.x - c * w + s * h, y: b.y - s * w - c * h },
    { x: b.x + c * w + s * h, y: b.y + s * w - c * h },
  ];
}

/** Project a set of points on an axis; returns [min, max]. */
function project(points, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    const d = p.x * ax + p.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return [min, max];
}

export function createPhysics() {
  const bodies = [];
  const contacts = [];
  const impacts = [];
  const grab = { body: null, lx: 0, ly: 0, tx: 0, ty: 0, active: false };
  let stepCount = 0;

  function addBody(body) {
    bodies.push(body);
    return body;
  }

  function removeBody(body) {
    const index = bodies.indexOf(body);
    if (index !== -1) bodies.splice(index, 1);
    if (grab.body === body) grab.active = false;
  }

  /** Velocity of a body at a world point (linear plus the spin around its centre). */
  function pointVelocity(b, px, py) {
    if (b.pinned) return { x: 0, y: 0 };
    const rx = px - b.x;
    const ry = py - b.y;
    return { x: b.vx - b.w * ry, y: b.vy + b.w * rx };
  }

  /** Apply an impulse at a world point, changing linear and angular velocity. */
  function applyImpulse(b, ix, iy, px, py) {
    if (b.invMass === 0 || b.pinned) return;
    b.vx += ix * b.invMass;
    b.vy += iy * b.invMass;
    const rx = px - b.x;
    const ry = py - b.y;
    b.w += b.invInertia * (rx * iy - ry * ix);
  }

  function wake(body) {
    if (body.sleeping) {
      body.sleeping = false;
      body.sleepTimer = 0;
    }
  }

  function collideCircleCircle(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const rr = a.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr || d2 === 0) return null;
    const d = Math.sqrt(d2);
    return { a, b, nx: dx / d, ny: dy / d, px: a.x + (dx / d) * a.r, py: a.y + (dy / d) * a.r, pen: rr - d };
  }

  function collideCircleBox(circle, box) {
    const c = Math.cos(-box.angle);
    const s = Math.sin(-box.angle);
    const dx = circle.x - box.x;
    const dy = circle.y - box.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const cx = Math.max(-box.wHalf, Math.min(box.wHalf, lx));
    const cy = Math.max(-box.hHalf, Math.min(box.hHalf, ly));
    let nx;
    let ny;
    let pen;
    let px;
    let py;
    if (cx === lx && cy === ly) {
      // The centre is inside the box: push out along the least-penetration axis.
      const dxw = box.wHalf - Math.abs(lx);
      const dyw = box.hHalf - Math.abs(ly);
      if (dxw < dyw) {
        nx = lx >= 0 ? 1 : -1;
        ny = 0;
        pen = dxw + circle.r;
      } else {
        nx = 0;
        ny = ly >= 0 ? 1 : -1;
        pen = dyw + circle.r;
      }
      const cc = Math.cos(box.angle);
      const ss = Math.sin(box.angle);
      const wx = nx * cc - ny * ss;
      const wy = nx * ss + ny * cc;
      // (wx, wy) points out of the box toward the nearest face, which is the way the
      // circle must be pushed — the solver pushes the first body along minus the
      // normal, so the normal is the opposite: from the circle toward the box.
      nx = -wx;
      ny = -wy;
      px = circle.x;
      py = circle.y;
    } else {
      const cc = Math.cos(box.angle);
      const ss = Math.sin(box.angle);
      px = box.x + cx * cc - cy * ss;
      py = box.y + cx * ss + cy * cc;
      let ddx = circle.x - px;
      let ddy = circle.y - py;
      const d = Math.sqrt(ddx * ddx + ddy * ddy);
      if (d === 0 || d >= circle.r) return null;
      ddx /= d;
      ddy /= d;
      // (ddx, ddy) points from the box to the circle; the contact normal points the
      // other way, from the circle to the box, so the solver pushes the circle up off
      // the box instead of down through it.
      nx = -ddx;
      ny = -ddy;
      pen = circle.r - d;
    }
    return { a: circle, b: box, nx, ny, px, py, pen };
  }

  /**
   * Box-box collision, Box2D-lite style: the separating axis with the least penetration
   * picks the reference face, and the incident face is clipped against it, giving up to
   * two contact points. Two points matter: a crate resting on a beam on a single point
   * can spin around it, but on two points it stands still — that is what makes a tower
   * of boxes stack instead of topple.
   */
  function collideBoxBox(a, b) {
    const axes = [];
    for (const body of [a, b]) {
      const c = Math.cos(body.angle);
      const s = Math.sin(body.angle);
      axes.push({ owner: body, x: c, y: s, half: body.wHalf, tangentHalf: body.hHalf });
      axes.push({ owner: body, x: -s, y: c, half: body.hHalf, tangentHalf: body.wHalf });
    }
    const ca = boxCorners(a);
    const cb = boxCorners(b);
    let bestPen = Infinity;
    let bestAxis = null;
    for (const axis of axes) {
      const [minA, maxA] = project(ca, axis.x, axis.y);
      const [minB, maxB] = project(cb, axis.x, axis.y);
      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (overlap <= 0) return [];
      if (overlap < bestPen) {
        bestPen = overlap;
        bestAxis = axis;
      }
    }
    // The reference face belongs to the box that owns the least-penetration axis; the
    // contact normal points from a to b, while the reference face's outward normal
    // points from the reference body toward the other body — the two agree only when
    // the reference body is a, so the face is built from its own outward normal.
    const ref = bestAxis.owner;
    const inc = ref === a ? b : a;
    let nx = bestAxis.x;
    let ny = bestAxis.y;
    if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const rnx = ref === a ? nx : -nx;
    const rny = ref === a ? ny : -ny;
    // The reference face: the face of `ref` whose outward normal is (rnx, rny). Its
    // centre is the body's centre pushed out by the half extent along the normal; its
    // tangent runs along the face.
    const tx = -rny;
    const ty = rnx;
    const refHalfAlong = bestAxis.half;
    const refHalfTangent = bestAxis.tangentHalf;
    const faceCx = ref.x + rnx * refHalfAlong;
    const faceCy = ref.y + rny * refHalfAlong;
    // The incident face: the face of `inc` most anti-parallel to the reference face
    // normal, i.e. the face that looks at the reference face.
    const ic = Math.cos(inc.angle);
    const is = Math.sin(inc.angle);
    const incAxes = [
      { x: ic, y: is, half: inc.wHalf, tangentHalf: inc.hHalf },
      { x: -is, y: ic, half: inc.hHalf, tangentHalf: inc.wHalf },
    ];
    let incAxis = incAxes[0];
    let incDot = Math.abs(incAxes[0].x * rnx + incAxes[0].y * rny);
    for (const candidate of incAxes.slice(1)) {
      const d = Math.abs(candidate.x * rnx + candidate.y * rny);
      if (d > incDot) {
        incDot = d;
        incAxis = candidate;
      }
    }
    // The incident face's outward normal points against (rnx, rny).
    const inx = (incAxis.x * rnx + incAxis.y * rny) > 0 ? -incAxis.x : incAxis.x;
    const iny = (incAxis.x * rnx + incAxis.y * rny) > 0 ? -incAxis.y : incAxis.y;
    const itx = -iny;
    const ity = inx;
    const incCx = inc.x + inx * incAxis.half;
    const incCy = inc.y + iny * incAxis.half;
    let segment = [
      { x: incCx + itx * incAxis.tangentHalf, y: incCy + ity * incAxis.tangentHalf },
      { x: incCx - itx * incAxis.tangentHalf, y: incCy - ity * incAxis.tangentHalf },
    ];
    // Clip the incident face against the reference face's two side planes. The segment
    // is open (two points, one edge), so each clip keeps the inside part of that edge.
    function clipSegment(points, px, py, dx, dy) {
      const p = points[0];
      const q = points[1];
      if (!p || !q) return points;
      const dp = (p.x - px) * dx + (p.y - py) * dy;
      const dq = (q.x - px) * dx + (q.y - py) * dy;
      const out = [];
      if (dp <= 0) out.push(p);
      if ((dp <= 0) !== (dq <= 0) && dp !== dq) {
        const t = dp / (dp - dq);
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
      if (dq <= 0) out.push(q);
      return out;
    }
    segment = clipSegment(segment, faceCx + tx * refHalfTangent, faceCy + ty * refHalfTangent, tx, ty);
    segment = clipSegment(segment, faceCx - tx * refHalfTangent, faceCy - ty * refHalfTangent, -tx, -ty);
    const contacts = [];
    for (const p of segment) {
      const separation = (p.x - faceCx) * rnx + (p.y - faceCy) * rny;
      if (separation <= 0.5) {
        contacts.push({ a, b, nx, ny, px: p.x, py: p.y, pen: Math.max(0, -separation) });
      }
    }
    // Fall back to a single centre contact if clipping emptied the face.
    if (contacts.length === 0) {
      contacts.push({ a, b, nx, ny, px: (a.x + b.x) / 2, py: (a.y + b.y) / 2, pen: bestPen });
    }
    return contacts;
  }

  /** Every contact between two bodies, as an array (0, 1 or 2 points). */
  function collide(a, b) {
    if (a.shape === 'circle' && b.shape === 'circle') {
      const hit = collideCircleCircle(a, b);
      return hit ? [hit] : [];
    }
    if (a.shape === 'circle' && b.shape === 'box') {
      const hit = collideCircleBox(a, b);
      return hit ? [hit] : [];
    }
    if (a.shape === 'box' && b.shape === 'circle') {
      const hit = collideCircleBox(b, a);
      if (!hit) return [];
      return [{ a, b, nx: -hit.nx, ny: -hit.ny, px: hit.px, py: hit.py, pen: hit.pen }];
    }
    return collideBoxBox(a, b);
  }

  /** One solver pass over every contact: normal impulse and friction only. Positions are
   * corrected separately, once per step: applying the same penetration twelve times
   * would push a resting stack apart instead of letting it settle. */
  function solveContacts() {
    for (const contact of contacts) {
      const { a, b } = contact;
      if (a.sleeping && b.sleeping) continue;
      // A pinned body acts as if it had infinite mass: it never moves.
      const aIM = a.pinned ? 0 : a.invMass;
      const aII = a.pinned ? 0 : a.invInertia;
      const bIM = b.pinned ? 0 : b.invMass;
      const bII = b.pinned ? 0 : b.invInertia;
      const va = pointVelocity(a, contact.px, contact.py);
      const vb = pointVelocity(b, contact.px, contact.py);
      const rvx = vb.x - va.x;
      const rvy = vb.y - va.y;
      const vn = rvx * contact.nx + rvy * contact.ny;
      const raX = contact.px - a.x;
      const raY = contact.py - a.y;
      const rbX = contact.px - b.x;
      const rbY = contact.py - b.y;
      const raCrossN = raX * contact.ny - raY * contact.nx;
      const rbCrossN = rbX * contact.ny - rbY * contact.nx;
      const massSum = aIM + bIM + raCrossN * raCrossN * aII + rbCrossN * rbCrossN * bII;
      if (massSum === 0) continue;
      // Bounce toward the target speed fixed when this contact was found
      // (velocityBias, from the approach speed before any solving). Recomputing
      // restitution from the current vn on every pass converges to vn = 0 instead:
      // each pass eats part of the bounce it was supposed to create, so with
      // enough passes nothing ever bounces at all.
      let lambda = (-(vn - (contact.velocityBias ?? 0))) / massSum;
      // Sequential impulses accumulate: never pull bodies together.
      const oldNormal = contact.normalImpulse;
      contact.normalImpulse = Math.max(0, oldNormal + lambda);
      lambda = contact.normalImpulse - oldNormal;
      applyImpulse(a, -lambda * contact.nx, -lambda * contact.ny, contact.px, contact.py);
      applyImpulse(b, lambda * contact.nx, lambda * contact.ny, contact.px, contact.py);
      // Friction, capped by the normal impulse so far.
      const tx = -contact.ny;
      const ty = contact.nx;
      const va2 = pointVelocity(a, contact.px, contact.py);
      const vb2 = pointVelocity(b, contact.px, contact.py);
      const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
      const raCrossT = raX * ty - raY * tx;
      const rbCrossT = rbX * ty - rbY * tx;
      const massT = aIM + bIM + raCrossT * raCrossT * aII + rbCrossT * rbCrossT * bII;
      if (massT === 0) continue;
      const mu = Math.sqrt(a.friction * b.friction);
      let lambdaT = -vt / massT;
      const maxFriction = mu * contact.normalImpulse;
      const oldTangent = contact.tangentImpulse;
      contact.tangentImpulse = Math.max(-maxFriction, Math.min(maxFriction, oldTangent + lambdaT));
      lambdaT = contact.tangentImpulse - oldTangent;
      applyImpulse(a, -lambdaT * tx, -lambdaT * ty, contact.px, contact.py);
      applyImpulse(b, lambdaT * tx, lambdaT * ty, contact.px, contact.py);
    }
  }

  /** Push overlapping bodies apart once per step, split by inverse mass, leaving the
   * allowed slack in place. Run after the velocity passes, never inside them. */
  function correctPositions() {
    for (const contact of contacts) {
      const { a, b } = contact;
      if (a.sleeping && b.sleeping) continue;
      const aIM = a.pinned ? 0 : a.invMass;
      const bIM = b.pinned ? 0 : b.invMass;
      const percent = CORRECTION_PERCENT;
      const correction = Math.max(contact.pen - CORRECTION_SLOP, 0) * percent / (aIM + bIM || 1);
      if (correction > 0) {
        a.x -= contact.nx * correction * aIM;
        a.y -= contact.ny * correction * aIM;
        b.x += contact.nx * correction * bIM;
        b.y += contact.ny * correction * bIM;
      }
    }
  }

  /** The mouse spring: pull the grabbed body's grabbed point toward the pointer. */
  function solveGrab(dt) {
    if (!grab.active || !grab.body) return;
    const body = grab.body;
    if (body.static || body.pinned) return;
    wake(body);
    const px = body.x + grab.lx * Math.cos(body.angle) - grab.ly * Math.sin(body.angle);
    const py = body.y + grab.lx * Math.sin(body.angle) + grab.ly * Math.cos(body.angle);
    const vel = pointVelocity(body, px, py);
    const wantX = (grab.tx - px) * 14;
    const wantY = (grab.ty - py) * 14;
    let ix = (wantX - vel.x) * body.mass * dt * 60;
    let iy = (wantY - vel.y) * body.mass * dt * 60;
    const maxImpulse = body.mass * 900 * dt * 60;
    const len = Math.sqrt(ix * ix + iy * iy);
    if (len > maxImpulse) {
      ix = (ix / len) * maxImpulse;
      iy = (iy / len) * maxImpulse;
    }
    applyImpulse(body, ix, iy, px, py);
  }

  /**
   * One fixed step. Returns the impacts this step produced: {x, y, speed, body} for the
   * world to turn into sound and dust. Callers pass the wind force (0 when the wind tool
   * is not held) as {x, y} in px/s^2, and a gravity scale (0 floats, 1 is normal).
   */
  function step(dt, wind, gravityScale = 1) {
    impacts.length = 0;
    contacts.length = 0;
    // Wind stirs the whole yard: a sleeping body feels it too. Without this a
    // settled scene ignores the wind tool completely, because sleeping bodies
    // skip integration — blowing on a finished tower would do nothing at all.
    if (wind && (wind.x !== 0 || wind.y !== 0)) {
      for (const body of bodies) {
        if (!body.static && !body.pinned && body.sleeping) wake(body);
      }
    }
    for (const body of bodies) {
      if (body.static || body.pinned || body.sleeping) continue;
      body.vy += GRAVITY * gravityScale * dt;
      if (wind) {
        body.vx += wind.x * dt;
        body.vy += wind.y * dt;
      }
      body.vx *= 0.9995;
      body.vy *= 0.9995;
      body.w *= 0.99;
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.angle += body.w * dt;
    }
    solveGrab(dt);
    // Broadphase: every pair, cheap at this body count.
    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) {
        const a = bodies[i];
        const b = bodies[j];
        if (a.static && b.static) continue;
        if (a.sleeping && b.sleeping) continue;
        const hits = collide(a, b);
        if (hits.length === 0) continue;
        for (const hit of hits) {
          hit.normalImpulse = 0;
          hit.tangentImpulse = 0;
          // Fix this contact's bounce target now, from the approach speed before
          // the solver changes any velocity: a real hit (faster than
          // RESTITUTION_MIN_SPEED) separates afterwards at restitution times the
          // approach speed; a slow touch gets no bounce, so resting bodies rest.
          const va0 = pointVelocity(a, hit.px, hit.py);
          const vb0 = pointVelocity(b, hit.px, hit.py);
          const vn0 = (vb0.x - va0.x) * hit.nx + (vb0.y - va0.y) * hit.ny;
          hit.velocityBias = vn0 < -RESTITUTION_MIN_SPEED
            ? -Math.max(a.restitution, b.restitution) * vn0
            : 0;
          contacts.push(hit);
        }
        // Wake a sleeping body when something moving hits it.
        if (a.sleeping && !b.sleeping && (Math.abs(b.vx) + Math.abs(b.vy) > 40 || Math.abs(b.w) > 0.5)) wake(a);
        if (b.sleeping && !a.sleeping && (Math.abs(a.vx) + Math.abs(a.vy) > 40 || Math.abs(a.w) > 0.5)) wake(b);
        // Record the hit strength before the solver eats it, for sound and dust.
        const first = hits[0];
        const va = pointVelocity(a, first.px, first.py);
        const vb = pointVelocity(b, first.px, first.py);
        const approach = -((vb.x - va.x) * first.nx + (vb.y - va.y) * first.ny);
        if (approach > 120 && impacts.length < 24) {
          impacts.push({ x: first.px, y: first.py, speed: approach, body: approach > 0 ? b : a });
          const harder = approach;
          if (harder > a.lastImpact) a.lastImpact = harder;
          if (harder > b.lastImpact) b.lastImpact = harder;
        }
      }
    }
    // Solving contacts in a fixed order biases a resting stack: the contact solved
    // first always wins, and the same side wins every step, so a tower slowly leans
    // one way. Reversing the order on alternate steps cancels that drift.
    if (stepCount % 2 === 1) contacts.reverse();
    stepCount += 1;
    for (let pass = 0; pass < SOLVER_ITERATIONS; pass += 1) solveContacts();
    correctPositions();
    // Sleep bookkeeping.
    for (const body of bodies) {
      if (body.static || body.pinned) continue;
      const speed = Math.abs(body.vx) + Math.abs(body.vy);
      if (!body.sleeping && speed < SLEEP_SPEED && Math.abs(body.w) < SLEEP_ANGULAR) {
        body.sleepTimer += dt;
        if (body.sleepTimer >= SLEEP_TIME) {
          body.sleeping = true;
          body.vx = 0;
          body.vy = 0;
          body.w = 0;
        }
      } else {
        body.sleepTimer = 0;
      }
    }
    return impacts;
  }

  /** A radial blast at (x, y): every dynamic body inside the radius is kicked away and woken. */
  function explode(x, y, radius, impulse) {
    for (const body of bodies) {
      if (body.static || body.pinned) continue;
      const dx = body.x - x;
      const dy = body.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > radius + 40) continue;
      wake(body);
      const dir = d < 1 ? { x: 0, y: -1 } : { x: dx / d, y: dy / d };
      const falloff = 1 - Math.min(d / radius, 1) * 0.7;
      const kick = impulse * falloff;
      body.vx += dir.x * kick;
      body.vy += dir.y * kick - impulse * 0.25;
      body.w += (dir.x * 0.6 - 0.3) * 2;
    }
  }

  /** The topmost dynamic, unpinned body, or null: how high the player's construction reaches. */
  function topmost() {
    let best = null;
    for (const body of bodies) {
      if (body.static || body.pinned) continue;
      const top = body.shape === 'circle' ? body.y - body.r : body.y - Math.max(Math.abs(Math.cos(body.angle)) * body.hHalf + Math.abs(Math.sin(body.angle)) * body.wHalf, 0);
      if (best === null || top < best.top) best = { body, top };
    }
    return best;
  }

  /**
   * The topmost dynamic, unpinned BOX, or null. Towers are built of boxes; a ball or
   * a beam dropped from above is not a tower, so the tower height, the tower challenge
   * and the collapse detector all read this, never a falling round part.
   */
  function topmostBox() {
    let best = null;
    for (const body of bodies) {
      if (body.static || body.pinned || body.shape !== 'box') continue;
      const top = body.y - (Math.abs(Math.cos(body.angle)) * body.hHalf + Math.abs(Math.sin(body.angle)) * body.wHalf);
      if (best === null || top < best.top) best = { body, top };
    }
    return best;
  }

  function grabStart(body, wx, wy) {
    const c = Math.cos(-body.angle);
    const s = Math.sin(-body.angle);
    const dx = wx - body.x;
    const dy = wy - body.y;
    grab.body = body;
    grab.lx = dx * c - dy * s;
    grab.ly = dx * s + dy * c;
    grab.tx = wx;
    grab.ty = wy;
    grab.active = true;
    wake(body);
  }

  function grabMove(wx, wy) {
    grab.tx = wx;
    grab.ty = wy;
  }

  function grabEnd() {
    grab.active = false;
    grab.body = null;
  }

  return {
    bodies, addBody, removeBody, step, explode, topmost, topmostBox, wake,
    grabStart, grabMove, grabEnd,
    get grabbed() { return grab.active ? grab.body : null; },
    get contacts() { return contacts; },
  };
}
