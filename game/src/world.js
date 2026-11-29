// The game's rules and state, with no drawing and no browser in it: the parts the player
// can place, the three challenges, the score, the particles and the announcements. step()
// advances one fixed step and returns what happened as bit flags, so the caller can react
// without the world knowing about screens or sound.
import { BLAST, DISPENSER, FIELD, PARTS, PIT, STEP, TARGET } from './config.js';
import { createPhysics, makeBody, makeStatic } from './physics.js';

export const EVENT_SPAWN = 1;
export const EVENT_BOOM = 2;
export const EVENT_CHALLENGE = 4;
export const EVENT_TARGET = 8;
export const EVENT_COLLAPSE = 16;

/** A challenge the player can finish: id, title, hint, and how it is checked. */
export const CHALLENGES = [
  { id: 'tower', title: 'Tower 48 m', hint: 'Stack parts 480 px high and hold it still for 3 s' },
  { id: 'bridge', title: 'Bridge the Gap', hint: 'Span the pit so a ball rolls across to the star' },
  { id: 'target', title: 'Knock the Star', hint: 'Knock the gold star off its pedestal' },
];

export function createWorld(random) {
  const physics = createPhysics();
  const particles = [];
  const announcements = [];
  const state = {
    score: 0,
    partsPlaced: 0,
    booms: 0,
    ballsRolled: 0,
    height: 0,
    bestHeight: 0,
    elapsed: 0,
    towerHold: 0,
    towerEver: 0,
    collapseCount: 0,
    challenges: { tower: false, bridge: false, target: false },
    bridgeCrossed: false,
    targetDown: false,
    selectedPart: 'beam',
    tool: 'grab',
    gravityOn: true,
    paused: false,
    // The strongest impacts of the latest step, for sound; read by the main loop.
    impacts: [],
    // A tower that was tall and standing, then lost height fast, counts as a collapse.
    peakTop: null,
    peakStill: 0,
    // How long the current topmost box has been slow; only a sustained stillness
    // counts as a tower standing (see checkTower).
    topStill: 0,
  };

  let targetBody = null;
  let pedestalBody = null;

  function reset() {
    for (const body of [...physics.bodies]) physics.removeBody(body);
    particles.length = 0;
    announcements.length = 0;
    state.score = 0;
    state.partsPlaced = 0;
    state.booms = 0;
    state.ballsRolled = 0;
    state.height = 0;
    state.elapsed = 0;
    state.towerHold = 0;
    state.towerEver = 0;
    state.collapseCount = 0;
    state.challenges = { tower: false, bridge: false, target: false };
    state.bridgeCrossed = false;
    state.targetDown = false;
    state.peakTop = null;
    state.peakStill = 0;
    state.topStill = 0;
    buildStatics();
    buildTarget();
    state.bestHeight = 0;
  }

  /** Ground left and right of the pit, plus the two side walls that keep parts in. */
  function buildStatics() {
    const groundH = FIELD.height - FIELD.groundY;
    physics.addBody(makeStatic('box', PIT.x0 / 2, FIELD.groundY + groundH / 2, {
      w: PIT.x0, h: groundH, density: 1, restitution: 0.1, friction: 0.8, color: '#3d2f23',
    }));
    physics.addBody(makeStatic('box', (PIT.x1 + FIELD.width) / 2, FIELD.groundY + groundH / 2, {
      w: FIELD.width - PIT.x1, h: groundH, density: 1, restitution: 0.1, friction: 0.8, color: '#3d2f23',
    }));
    physics.addBody(makeStatic('box', -10, FIELD.height / 2, {
      w: 20, h: FIELD.height, density: 1, restitution: 0.2, friction: 0.5, color: '#22344f',
    }));
    physics.addBody(makeStatic('box', FIELD.width + 10, FIELD.height / 2, {
      w: 20, h: FIELD.height, density: 1, restitution: 0.2, friction: 0.5, color: '#22344f',
    }));
    // The pit's floor, at the very bottom of the field: things that fall in land here.
    physics.addBody(makeStatic('box', (PIT.x0 + PIT.x1) / 2, FIELD.height + 10, {
      w: PIT.x1 - PIT.x0, h: 20, density: 1, restitution: 0.2, friction: 0.6, color: '#0a0e16',
    }));
  }

  /** The gold star on its pedestal at the far right, and the pedestal it stands on. */
  function buildTarget() {
    pedestalBody = makeStatic('box', TARGET.x, FIELD.groundY - 40, {
      w: 26, h: 80, density: 1, restitution: 0.1, friction: 0.7, color: '#5b6b85',
    });
    physics.addBody(pedestalBody);
    targetBody = makeBody('target', 'circle', TARGET.x, TARGET.y - 20, {
      r: 20, density: 0.8, restitution: 0.3, friction: 0.5, color: '#f2c94c',
    });
    physics.addBody(targetBody);
  }

  function announce(text, kind) {
    announcements.push({ text, kind: kind ?? 'info', age: 0 });
    if (announcements.length > 4) announcements.shift();
  }

  function burst(x, y, count, color, speed) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const v = (speed ?? 260) * (0.3 + random() * 0.7);
      particles.push({
        x, y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - 120,
        life: 0.5 + random() * 0.6,
        age: 0,
        size: 2 + random() * 4,
        color,
      });
    }
    if (particles.length > 400) particles.splice(0, particles.length - 400);
  }

  function dust(x, y, speed) {
    burst(x, y, 5, '#cbb98f', Math.min(speed, 320) * 0.5);
  }

  /** Place a part of the selected kind at (x, y); `angle` overrides the small random tilt. Returns the body or null when full. */
  function spawnPart(kind, x, y, angle) {
    const spec = PARTS[kind];
    if (!spec) return null;
    const dynamic = physics.bodies.filter((b) => !b.static).length;
    if (dynamic >= 120) return null;
    const opts = {
      density: spec.density,
      restitution: spec.restitution,
      friction: spec.friction,
      color: spec.color,
      angle: angle === undefined ? (spec.shape === 'box' ? (random() - 0.5) * 0.08 : 0) : angle,
    };
    if (spec.shape === 'circle') opts.r = spec.r;
    else {
      opts.w = spec.w;
      opts.h = spec.h;
    }
    const body = makeBody(kind, spec.shape, x, y, opts);
    physics.addBody(body);
    state.partsPlaced += 1;
    burst(x, y, 6, '#eef1f5', 120);
    return body;
  }

  /** A ball rolls out of the dispenser toward the pit, on a timer. */
  function rollBall() {
    const body = makeBody('ball', 'circle', DISPENSER.x, DISPENSER.y, {
      r: PARTS.ball.r, density: PARTS.ball.density, restitution: PARTS.ball.restitution,
      friction: PARTS.ball.friction, color: PARTS.ball.color,
    });
    body.vx = 190;
    physics.addBody(body);
    state.ballsRolled += 1;
    return body;
  }

  /** Blow a barrel up: blast, particles, sound flag. */
  function detonate(body) {
    physics.explode(body.x, body.y, BLAST.radius, BLAST.impulse);
    burst(body.x, body.y, 46, '#ff9a3c', 520);
    burst(body.x, body.y, 26, '#3a3f4a', 300);
    physics.removeBody(body);
    state.booms += 1;
    return EVENT_BOOM;
  }

  /** The bomb tool: a blast at (x, y) with no body needed. */
  function bombAt(x, y) {
    physics.explode(x, y, BLAST.radius, BLAST.impulse);
    burst(x, y, 46, '#ff9a3c', 520);
    burst(x, y, 26, '#3a3f4a', 300);
    state.booms += 1;
    return EVENT_BOOM;
  }

  /** Find the topmost dynamic body at a point (for grab / erase / pin). */
  function bodyAt(x, y) {
    let found = null;
    for (const body of physics.bodies) {
      if (body.static) continue;
      let inside = false;
      if (body.shape === 'circle') {
        const dx = x - body.x;
        const dy = y - body.y;
        inside = dx * dx + dy * dy <= body.r * body.r;
      } else {
        const c = Math.cos(-body.angle);
        const s = Math.sin(-body.angle);
        const dx = x - body.x;
        const dy = y - body.y;
        const lx = dx * c - dy * s;
        const ly = dx * s + dy * c;
        inside = Math.abs(lx) <= body.wHalf && Math.abs(ly) <= body.hHalf;
      }
      if (inside) found = body;
    }
    return found;
  }

  /** Freeze a body in place (pin) or unfreeze it. */
  function togglePin(body) {
    body.pinned = !body.pinned;
    body.vx = 0;
    body.vy = 0;
    body.w = 0;
    physics.wake(body);
    return body.pinned;
  }

  function eraseBody(body) {
    burst(body.x, body.y, 10, '#93a0b5', 180);
    physics.removeBody(body);
  }

  /** A ball that crossed the pit and reached the star zone counts as a bridge crossing. */
  function checkBridge() {
    if (state.bridgeCrossed) return false;
    for (const body of physics.bodies) {
      if (body.static || body.kind !== 'ball') continue;
      if (body.x > PIT.x1 + 20 && body.y > FIELD.groundY - 90 && body.sleeping) {
        state.bridgeCrossed = true;
        state.challenges.bridge = true;
        state.score += 150;
        announce('Bridge crossed! +150', 'good');
        return true;
      }
    }
    return false;
  }

  function checkTarget() {
    if (state.targetDown || !targetBody) return false;
    if (targetBody.y > FIELD.groundY - 30 || Math.abs(targetBody.x - TARGET.x) > 90) {
      state.targetDown = true;
      state.challenges.target = true;
      state.score += 100;
      announce('Star knocked down! +100', 'good');
      return true;
    }
    return false;
  }

  function checkTower(dt) {
    const top = physics.topmostBox();
    if (!top) return false;
    const heightPx = FIELD.groundY - top.top;
    state.height = heightPx;
    // Only a box that has been slow for a while counts as "the tower": a beam or crate
    // is slow for its first frames even in free fall (it starts at rest), so a plain
    // slowness check lets a dropped beam set the best height and then "collapse" when
    // it lands. A tower top, by contrast, stays slow for seconds.
    const slow = top.body.sleeping || (Math.abs(top.body.vy) < 60 && Math.abs(top.body.w) < 0.2);
    if (slow) {
      state.topStill += dt;
    } else {
      state.topStill = 0;
    }
    if (state.topStill >= 0.5) {
      if (heightPx > state.towerEver) state.towerEver = heightPx;
      if (heightPx > state.bestHeight) state.bestHeight = heightPx;
      if (state.peakTop === null || top.top < state.peakTop) {
        state.peakTop = top.top;
        state.peakStill = 0;
      } else {
        state.peakStill += dt;
      }
    }
    // A tower that stood tall and then lost 120 px quickly has collapsed. Announced at
    // most once every few seconds, so one fall is one announcement, not a pile of them.
    if (state.peakTop !== null && top.top - state.peakTop > 120 && FIELD.groundY - state.peakTop > 300) {
      state.collapseCount += 1;
      if (state.elapsed - (state.lastCollapseAt ?? -10) > 2.5) {
        announce('RUNTUH! The tower fell', 'bad');
        state.lastCollapseAt = state.elapsed;
      }
      state.peakTop = null;
      state.peakStill = 0;
      return true;
    }
    // The tower challenge: 480 px high and held still for 3 s.
    if (!state.challenges.tower && heightPx >= 480 && top.body.sleeping) {
      state.towerHold += dt;
      if (state.towerHold >= 3) {
        state.challenges.tower = true;
        state.score += 200;
        announce('Tower 48 m held! +200', 'good');
        return true;
      }
    } else if (heightPx < 480) {
      state.towerHold = 0;
    }
    return false;
  }

  /**
   * One fixed step. `wind` is the wind force while the wind tool is held, or null.
   * Returns bit flags for what happened, so the caller can play sounds.
   */
  function step(dt, wind) {
    let events = 0;
    state.elapsed += dt;
    const impacts = physics.step(dt, wind, state.gravityOn ? 1 : 0);
    state.impacts = impacts;
    for (const impact of impacts) {
      dust(impact.x, impact.y, impact.speed);
      if (impact.speed > 380 && impact.body.barrel) {
        events |= detonate(impact.body);
      }
    }
    for (const particle of particles) {
      particle.age += dt;
      particle.vy += 900 * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      if (particles[i].age >= particles[i].life) particles.splice(i, 1);
    }
    for (const note of announcements) note.age += dt;
    for (let i = announcements.length - 1; i >= 0; i -= 1) {
      if (announcements[i].age > 3.2) announcements.splice(i, 1);
    }
    if (checkBridge()) events |= EVENT_CHALLENGE;
    if (checkTarget()) events |= EVENT_TARGET;
    if (checkTower(dt)) events |= EVENT_CHALLENGE | EVENT_COLLAPSE;
    return events;
  }

  reset();
  return {
    state, physics, particles, announcements,
    reset, step, spawnPart, rollBall, detonate, bombAt, bodyAt, togglePin, eraseBody,
    burst, announce,
    get targetBody() { return targetBody; },
  };
}
