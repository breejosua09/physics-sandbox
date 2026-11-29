// main.js — boots TumbleYard: canvas, game, input, sound, and the loop.
//
// Two modes. Play mode runs a fixed-step simulation behind
// requestAnimationFrame. Screenshot mode (?shot=build|collapse|vehicle|
// bridge) stages a deterministic scene, steps it a fixed number of
// times, draws one frame and stops — that is how screenshots/ is made.

import { STEP } from './config.js';
import { Game } from './world.js';
import { Input } from './input.js';
import { SoundBox } from './audio.js';
import { draw } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const game = new Game();
const audio = new SoundBox();

try {
  const saved = Number(localStorage.getItem('tumbleyard-best') || 0);
  if (saved > 0) game.bestHeight = saved;
} catch { /* private mode: best height just lasts the session */ }

// Impact sounds ride on the game's own impact hook.
const baseImpact = game.handleImpact.bind(game);
game.handleImpact = (ct, speed) => {
  baseImpact(ct, speed);
  if (speed > 210) audio.thud(speed);
};

let paused = false;
let helpOpen = false;
let lastScore = 0;

const input = new Input(canvas, game, {
  onAction(action) {
    if (action === 'roll') {
      game.rollBall();
      audio.pop();
    } else if (action === 'gravity') {
      game.world.gravityOn = !game.world.gravityOn;
      for (const b of game.world.bodies) b.wake();
      game.announce(game.world.gravityOn ? 'Gravity ON' : 'Gravity OFF', 'info');
    } else if (action === 'pause') {
      paused = !paused;
    } else if (action === 'reset') {
      game.reset();
      input.pins.clear();
      lastScore = 0;
    } else if (action === 'clear') {
      game.clearParts();
      input.pins.clear();
    } else if (action === 'help') {
      helpOpen = !helpOpen;
    }
  },
  onSound(name) {
    if (name === 'unlock') audio.unlock();
    else if (name === 'pop') audio.pop();
    else if (name === 'click') audio.click();
    else if (name === 'boom') audio.boom();
  },
});

function driveWheels(dt) {
  const dir = input.driveDir();
  if (dir === 0) return;
  for (const joint of game.world.joints) {
    if (joint.b && joint.a.kind === 'wheel') {
      joint.a.wake();
      joint.b.wake();
      joint.a.w = Math.max(-16, Math.min(16, joint.a.w + dir * 30 * dt));
    }
  }
}

function uiState() {
  return { ...input.uiState(), paused, help: helpOpen };
}

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');

if (shotName) {
  stageShot(game, shotName);
  draw(ctx, game, uiState());
  document.title = 'shot-ready';
  window.__shotReady = true;
} else {
  let acc = 0;
  let last = performance.now();
  const frame = (now) => {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= STEP) {
      if (!paused) {
        driveWheels(STEP);
        game.update(STEP, input.windVector());
        if (game.score !== lastScore) {
          if (game.score > lastScore) audio.chime();
          lastScore = game.score;
          try { localStorage.setItem('tumbleyard-best', String(game.bestHeight | 0)); } catch { /* ignore */ }
        }
      }
      acc -= STEP;
    }
    draw(ctx, game, uiState());
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
