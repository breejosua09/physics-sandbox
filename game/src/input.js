// input.js — pointer and keyboard for TumbleYard.
//
// Tools: build (place the selected part), grab, erase, pin, bomb, wind.
// Q/E rotate the next placed part in 15° steps; the ghost preview and the
// status bar both show the dialled angle, and placement uses exactly it —
// no random spawn tilt, so a ramp lands the way you aimed it.
//
// Actions that change the app rather than the yard (pause, reset, help…)
// are reported through the onAction hook; sounds through onSound.

import { PARTS, BLAST_RADIUS, BLAST_POWER } from './config.js';
import { uiLayout } from './render.js';
import { PointJoint } from './physics.js';

const TOOL_KEYS = { g: 'grab', d: 'erase', p: 'pin', b: 'bomb', w: 'wind' };

export class Input {
  constructor(canvas, game, hooks = {}) {
    this.canvas = canvas;
    this.game = game;
    this.onAction = hooks.onAction || (() => {});
    this.onSound = hooks.onSound || (() => {});
    this.tool = 'build';
    this.partKind = 'crate';
    this.rotationSteps = 0;              // in 15° steps, -24..24
    this.pointer = { x: 0, y: 0, down: false, inside: false };
    this.windDrag = null;                // { x0, y0, x1, y1 } while blowing
    this.pins = new Map();               // body -> its pin joint
    this.keysDown = new Set();
    this.attach();
  }

  get rotationDeg() {
    return this.rotationSteps * 15;
  }

  canvasPos(evt) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (evt.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (evt.clientY - rect.top) * (this.canvas.height / rect.height),
    };
  }

  attach() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.pointerDown(e));
    c.addEventListener('pointermove', (e) => this.pointerMove(e));
    c.addEventListener('pointerup', (e) => this.pointerUp(e));
    c.addEventListener('pointerleave', () => { this.pointer.inside = false; });
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keysDown.delete(e.key.toLowerCase()));
  }

  // Toolbar first: a click on a panel never reaches the yard.
  toolbarHit(x, y) {
    const layout = uiLayout();
    for (const s of layout.parts) {
      if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return { type: 'part', kind: s.kind };
    }
    for (const s of layout.tools) {
      if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return { type: 'tool', tool: s.tool };
    }
    for (const s of layout.actions) {
      if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return { type: 'action', action: s.action };
    }
    return null;
  }

  pointerDown(e) {
    const { x, y } = this.canvasPos(e);
    this.pointer.x = x; this.pointer.y = y;
    this.pointer.down = true; this.pointer.inside = true;
    this.onSound('unlock');
    const hit = this.toolbarHit(x, y);
    if (hit) {
      if (hit.type === 'part') { this.partKind = hit.kind; this.tool = 'build'; }
      else if (hit.type === 'tool') this.tool = hit.tool;
      else this.onAction(hit.action);
      this.onSound('click');
      return;
    }
    const world = this.game.world;
    if (this.tool === 'build') {
      const body = this.game.spawnPart(this.partKind, x, y, (this.rotationDeg * Math.PI) / 180);
      this.maybeAxle(body);
      this.onSound('pop');
    } else if (this.tool === 'grab') {
      const body = world.bodyAt(x, y);
      if (body) world.startGrab(body, x, y);
    } else if (this.tool === 'erase') {
      const body = world.bodyAt(x, y);
      if (body && body.kind !== 'star') {
        this.pins.delete(body);
        world.remove(body);
        this.onSound('click');
      }
    } else if (this.tool === 'pin') {
      const body = world.bodyAt(x, y);
      if (body) this.togglePin(body, x, y);
    } else if (this.tool === 'bomb') {
      world.applyBlast(x, y, BLAST_RADIUS, BLAST_POWER);
      this.game.burst(x, y, '#f0b429', 26, 380);
      this.game.burst(x, y, '#d94f3d', 16, 300);
      this.onSound('boom');
    } else if (this.tool === 'wind') {
      this.windDrag = { x0: x, y0: y, x1: x, y1: y };
    }
  }

  pointerMove(e) {
    const { x, y } = this.canvasPos(e);
    this.pointer.x = x; this.pointer.y = y;
    this.pointer.inside = true;
    if (this.game.world.grab) this.game.world.moveGrab(x, y);
    if (this.windDrag) { this.windDrag.x1 = x; this.windDrag.y1 = y; }
  }

  pointerUp() {
    this.pointer.down = false;
    if (this.game.world.grab) this.game.world.endGrab();
    this.windDrag = null;
  }

  // Placing a wheel right against a beam bolts an axle between them —
  // that is how a pile of parts becomes a car you can drive.
  maybeAxle(wheel) {
    if (!wheel || wheel.kind !== 'wheel') return;
    const world = this.game.world;
    for (const other of world.bodies) {
      if (other === wheel || other.isStatic || other.shape !== 'box') continue;
      const dx = wheel.x - other.x, dy = wheel.y - other.y;
      if (Math.hypot(dx, dy) < wheel.r + Math.max(other.hw, other.hh) + 26) {
        world.joints.push(new PointJoint(wheel, other, wheel.x, wheel.y, wheel.x, wheel.y));
        this.game.announce('Axle bolted — ←/→ to drive!', 'info');
        return;
      }
    }
  }

  togglePin(body, x, y) {
    const world = this.game.world;
    if (this.pins.has(body)) {
      const joint = this.pins.get(body);
      world.joints = world.joints.filter((j) => j !== joint);
      this.pins.delete(body);
    } else {
      const joint = new PointJoint(body, null, x, y, x, y);
      world.joints.push(joint);
      this.pins.set(body, joint);
    }
    this.onSound('click');
  }

  // The wind vector for this frame's step: drag direction and length,
  // scaled into an acceleration and capped so a wild flick stays sane.
  windVector() {
    if (!this.windDrag) return null;
    const dx = this.windDrag.x1 - this.windDrag.x0;
    const dy = this.windDrag.y1 - this.windDrag.y0;
    const len = Math.hypot(dx, dy);
    if (len < 6) return null;
    const scale = Math.min(2600, len * 9) / len;
    return { x: dx * scale, y: dy * scale };
  }

  driveDir() {
    let dir = 0;
    if (this.keysDown.has('arrowright')) dir += 1;
    if (this.keysDown.has('arrowleft') || this.keysDown.has('a')) dir -= 1;
    return dir;
  }

  keyDown(e) {
    const key = e.key.toLowerCase();
    this.keysDown.add(key);
    if (key === ' ' || key.startsWith('arrow')) e.preventDefault();
    const partEntry = Object.entries(PARTS).find(([, def]) => def.key === key);
    if (partEntry) {
      this.partKind = partEntry[0];
      this.tool = 'build';
      return;
    }
    if (TOOL_KEYS[key]) { this.tool = TOOL_KEYS[key]; return; }
    if (key === 'q') this.rotationSteps = Math.max(-24, this.rotationSteps - 1);
    else if (key === 'e') this.rotationSteps = Math.min(24, this.rotationSteps + 1);
    else if (key === 'l') this.onAction('roll');
    else if (key === 'v') this.onAction('gravity');
    else if (key === ' ') this.onAction('pause');
    else if (key === 'r') this.onAction('reset');
    else if (key === 'c') this.onAction('clear');
    else if (key === 'h') this.onAction('help');
  }

  uiState() {
    return {
      tool: this.tool,
      partKind: this.partKind,
      rotationDeg: this.rotationDeg,
      pointer: this.pointer,
      windDrag: this.windDrag,
    };
  }
}
