// world.js — the game itself: the yard's fixed furniture, the star on its
// pedestal, the three challenges, the score, particles and announcements.
//
// Physics lives in physics.js; this module owns the rules. It is deliberately
// free of canvas and DOM so the whole game can be stepped headlessly (the
// screenshot scenes and the test scripts both drive it that way).

import {
  GROUND_TOP, PIT_LEFT, PIT_RIGHT, PIT_FLOOR,
  PEDESTAL_X, PEDESTAL_TOP, PEDESTAL_HALF_W, STAR_R,
  TOWER_TARGET_PX, TOWER_HOLD_S, SCORE_TOWER, SCORE_BRIDGE, SCORE_STAR,
} from './config.js';
import { World } from './physics.js';
import { makePart, makeStar, staticBox } from './parts.js';

export class Game {
  constructor() {
    this.world = new World();
    this.buildYard();
    this.score = 0;
    this.partsPlaced = 0;
    this.announcements = [];   // { text, kind, ttl }
    this.particles = [];       // { x, y, vx, vy, life, maxLife, color, size }
    this.challenges = {
      tower: { done: false, hold: 0 },
      bridge: { done: false },
      star: { done: false },
    };
    this.towerHeight = 0;      // px above the ground, right now
    this.peakHeight = 0;       // highest tower height seen this session
    this.bestHeight = 0;       // kept between visits by main.js
    this.collapseCooldown = 0;
    this.ballWasLeft = false;  // bridge challenge tracking
    this.time = 0;
    this.world.onImpact = (ct, speed) => this.handleImpact(ct, speed);
  }

  buildYard() {
    const w = this.world;
    // Ground in two segments, with the pit between them.
    w.add(staticBox('ground', (PIT_LEFT - 40) / 2, GROUND_TOP + 80, PIT_LEFT + 40, 160));
    w.add(staticBox('ground', (PIT_RIGHT + 1320) / 2, GROUND_TOP + 80, 1320 - PIT_RIGHT, 160));
    // The pit floor: what falls in, lands in.
    w.add(staticBox('pitfloor', (PIT_LEFT + PIT_RIGHT) / 2, PIT_FLOOR + 60, PIT_RIGHT - PIT_LEFT, 120));
    // The star pedestal on the far side.
    w.add(staticBox('pedestal', PEDESTAL_X, (PEDESTAL_TOP + GROUND_TOP) / 2,
      PEDESTAL_HALF_W * 2, GROUND_TOP - PEDESTAL_TOP));
    // Soft walls keep stray parts on the canvas.
    w.add(staticBox('wall', -30, 400, 60, 900));
    w.add(staticBox('wall', 1310, 400, 60, 900));
    this.star = makeStar(PEDESTAL_X, PEDESTAL_TOP - STAR_R - 1);
    w.add(this.star);
  }

  spawnPart(kind, x, y, angle = 0) {
    const body = makePart(kind, x, y, angle);
    this.world.add(body);
    this.partsPlaced++;
    return body;
  }

  // The pipe on the left dribbles out a fresh ball with a little pace.
  rollBall() {
    const ball = this.spawnPart('ball', 58, 118, 0);
    ball.vx = 150;
    ball.vy = 0;
    return ball;
  }

  announce(text, kind = 'info') {
    this.announcements.push({ text, kind, ttl: 2.6 });
    if (this.announcements.length > 3) this.announcements.shift();
  }

  burst(x, y, color, count = 14, speed = 260) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
        life: 0, maxLife: 0.5 + Math.random() * 0.5,
        color, size: 2 + Math.random() * 3,
      });
    }
  }

  handleImpact(ct, speed) {
    // Hard knocks spark a few dust motes at the contact point.
    if (speed > 320) {
      this.burst(ct.px, ct.py, '#cbb590', Math.min(8, (speed / 90) | 0), 150);
    }
  }

  towerHeightNow() {
    // Height of the tallest resting structure: the highest top edge of any
    // slow-moving part standing over the ground segments (not the pit, not
    // the pedestal — the star's perch does not count as a tower).
    let top = GROUND_TOP;
    for (const b of this.world.bodies) {
      if (b.isStatic || b.kind === 'star') continue;
      if (b.speed2 > 3600) continue;   // flying parts are not a tower
      if (b.x > PIT_LEFT - 10 && b.x < PIT_RIGHT + 10) continue;
      if (b.x > PEDESTAL_X - PEDESTAL_HALF_W - 30 && Math.abs(b.y - PEDESTAL_TOP) < 130) continue;
      const halfH = b.shape === 'circle' ? b.r : (Math.abs(Math.sin(b.angle)) * b.hw + Math.abs(Math.cos(b.angle)) * b.hh);
      const bodyTop = b.y - halfH;
      if (bodyTop < top) top = bodyTop;
    }
    return GROUND_TOP - top;
  }

  update(dt, wind = null) {
    this.time += dt;
    this.world.step(dt, wind);

    // Particles drift and fade.
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.maxLife);
    for (const a of this.announcements) a.ttl -= dt;
    this.announcements = this.announcements.filter((a) => a.ttl > 0);
    if (this.collapseCooldown > 0) this.collapseCooldown -= dt;

    // --- Tower challenge + collapse watch: if the standing height falls
    // far and fast from its peak, something just came down — say so.
    const h = this.towerHeightNow();
    if (this.peakHeight - h > 130 && this.peakHeight > 220 && this.collapseCooldown <= 0) {
      this.announce('RUNTUH!', 'bad');
      this.collapseCooldown = 4;
      this.peakHeight = h;
    }
    if (h > this.peakHeight) this.peakHeight = h;
    this.towerHeight = h;
    if (h > this.bestHeight) this.bestHeight = h;
    const tower = this.challenges.tower;
    if (!tower.done) {
      const topBodySlow = h >= TOWER_TARGET_PX;
      if (topBodySlow) {
        tower.hold += dt;
        if (tower.hold >= TOWER_HOLD_S) {
          tower.done = true;
          this.score += SCORE_TOWER;
          this.announce('Tower 48 m! +' + SCORE_TOWER, 'good');
        }
      } else {
        tower.hold = 0;
      }
    }

    // --- Bridge challenge: a ball that starts left of the pit and ends up
    // across it, still up at yard level, has crossed the player's bridge.
    if (!this.challenges.bridge.done) {
      for (const b of this.world.bodies) {
        if (b.kind !== 'ball') continue;
        if (b.x < PIT_LEFT - 30 && b.y < GROUND_TOP) this.ballWasLeft = true;
        if (this.ballWasLeft && b.x > PIT_RIGHT + 26 && b.y < GROUND_TOP - 10) {
          this.challenges.bridge.done = true;
          this.score += SCORE_BRIDGE;
          this.announce('Bridge the Gap! +' + SCORE_BRIDGE, 'good');
          this.burst(b.x, b.y, '#57b25e', 22, 300);
          break;
        }
      }
    }

    // --- Star challenge: the star leaves its pedestal.
    if (!this.challenges.star.done && this.star) {
      const s = this.star;
      const offPedestal = Math.abs(s.x - PEDESTAL_X) > PEDESTAL_HALF_W + 14 || s.y > PEDESTAL_TOP + 26;
      if (offPedestal) {
        this.challenges.star.done = true;
        this.score += SCORE_STAR;
        this.announce('Knock the Star! +' + SCORE_STAR, 'good');
        this.burst(s.x, s.y, '#f5c542', 24, 320);
      }
    }
  }

  reset() {
    const keep = this.bestHeight;
    this.world.clear();
    this.buildYard();
    this.score = 0;
    this.partsPlaced = 0;
    this.announcements.length = 0;
    this.particles.length = 0;
    this.challenges = {
      tower: { done: false, hold: 0 },
      bridge: { done: false },
      star: { done: false },
    };
    this.towerHeight = 0;
    this.peakHeight = 0;
    this.ballWasLeft = false;
    this.bestHeight = keep;
    this.world.onImpact = (ct, speed) => this.handleImpact(ct, speed);
  }

  clearParts() {
    const statics = this.world.bodies.filter((b) => b.isStatic);
    this.world.clear();
    for (const s of statics) this.world.add(s);
    // A fresh star goes back on its pedestal.
    this.star = makeStar(PEDESTAL_X, PEDESTAL_TOP - STAR_R - 1);
    this.world.add(this.star);
    this.world.onImpact = (ct, speed) => this.handleImpact(ct, speed);
  }
}

export function createGame() { return new Game(); }
