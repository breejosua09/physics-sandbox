// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The toolbar and status bar are DOM; the canvas holds the playfield only.
//
// ?seed=N fixes the random jitter. ?shot=build|collapse|vehicle|bridge (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, FIELD, PARTS, PLACE_ROTATE_STEP, STEP, TOOLS, WIND, pxToMetres } from './config.js';
import { createRandom } from './random.js';
import { createWorld, CHALLENGES, EVENT_BOOM, EVENT_CHALLENGE, EVENT_TARGET } from './world.js';
import { ACTION_CLEAR, ACTION_GRAVITY, ACTION_HELP, ACTION_PAUSE, ACTION_RESET, ACTION_ROLL, createInput } from './input.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY } from './render.js';
import { stageShot } from './shots.js';
import { createAudio } from './audio.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** At most one thud sound this often, so a collapse does not become noise. */
const THUD_COOLDOWN_MS = 90;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

const $ = (id) => document.getElementById(id);
const hud = {
  score: $('hud-score'),
  height: $('hud-height'),
  best: $('hud-best'),
  parts: $('hud-parts'),
  challenges: $('challenge-list'),
  gravity: $('btn-gravity'),
  sound: $('btn-sound'),
  help: $('help-panel'),
};

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best height then lasts this visit only.
  }
}

let bestHeight = readBest();
world.state.bestHeight = Math.max(world.state.bestHeight, bestHeight);

/** Refresh every HUD number and the challenge checklist from the world state. */
function updateHud() {
  const s = world.state;
  hud.score.textContent = String(s.score);
  hud.height.textContent = `${Math.max(0, Math.round(s.height / 10))} m`;
  hud.best.textContent = `${Math.max(0, Math.round(Math.max(s.bestHeight, bestHeight) / 10))} m`;
  hud.parts.textContent = String(s.partsPlaced);
  for (const item of hud.challenges.children) {
    const done = s.challenges[item.dataset.challenge];
    item.classList.toggle('done', Boolean(done));
    item.querySelector('.mark').textContent = done ? '✓' : '○';
  }
  hud.gravity.textContent = s.gravityOn ? '🌍 Gravity On' : '🪶 Gravity Off';
  hud.gravity.classList.toggle('off', !s.gravityOn);
  hud.sound.textContent = audio.enabled ? '🔊 Sound On' : '🔇 Sound Off';
}

/** Mark the active part and tool buttons in the toolbar. */
function updateToolbar() {
  for (const button of document.querySelectorAll('[data-part]')) {
    button.classList.toggle('active', button.dataset.part === world.state.selectedPart && world.state.tool === 'spawn');
  }
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.classList.toggle('active', button.dataset.tool === world.state.tool);
  }
}

function selectPart(kind) {
  world.state.selectedPart = kind;
  world.state.tool = 'spawn';
  updateToolbar();
}

function selectTool(tool) {
  world.state.tool = tool;
  updateToolbar();
}

function runShot(name) {
  const scene = stageShot(name, world);
  if (world.state.bestHeight > bestHeight) {
    bestHeight = world.state.bestHeight;
    saveBest(bestHeight);
  }
  updateHud();
  updateToolbar();
  // Exposed for debugging the staged scene from the console or a screenshot script.
  window.__tumbleyard = { world, FIELD };
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_PLAY;
  let lastThud = 0;
  let windHeld = null;
  // The angle the next placed part gets, tilted with Q/E. Placing used to add a
  // small random tilt to boxes, which fought careful building; now the angle is
  // exactly what the player dialled in (0 until they rotate), and the ghost
  // preview shows it before the click.
  let placeAngle = 0;

  for (const button of document.querySelectorAll('[data-part]')) {
    button.addEventListener('click', () => {
      audio.resume();
      selectPart(button.dataset.part);
    });
  }
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => {
      audio.resume();
      selectTool(button.dataset.tool);
    });
  }
  $('btn-roll').addEventListener('click', () => {
    audio.resume();
    world.rollBall();
    audio.pop();
  });
  $('btn-reset').addEventListener('click', () => {
    audio.resume();
    resetWorld();
  });
  $('btn-clear').addEventListener('click', () => {
    audio.resume();
    clearDynamic();
  });
  hud.gravity.addEventListener('click', () => {
    audio.resume();
    world.state.gravityOn = !world.state.gravityOn;
    updateHud();
  });
  hud.sound.addEventListener('click', () => {
    audio.resume();
    audio.setEnabled(!audio.enabled);
    updateHud();
  });
  $('btn-help').addEventListener('click', () => {
    hud.help.classList.toggle('open');
  });
  $('help-close').addEventListener('click', () => hud.help.classList.remove('open'));

  function resetWorld() {
    world.reset();
    world.state.bestHeight = Math.max(world.state.bestHeight, bestHeight);
    world.announce('Fresh yard — build something tall!', 'info');
    updateHud();
  }

  function clearDynamic() {
    for (const body of [...world.physics.bodies]) {
      if (!body.static) world.physics.removeBody(body);
    }
    world.announce('Cleared. The yard is yours.', 'info');
    updateHud();
  }

  function announce(message) {
    status.textContent = message;
  }

  /** What a canvas pointer press does, by the active tool. */
  function pointerDown(field) {
    audio.resume();
    const s = world.state;
    if (s.tool === 'spawn') {
      const body = world.spawnPart(s.selectedPart, field.x, field.y, placeAngle);
      if (body) audio.pop();
      return;
    }
    if (s.tool === 'erase') {
      const body = world.bodyAt(field.x, field.y);
      if (body) {
        world.eraseBody(body);
        audio.pop();
      }
      return;
    }
    if (s.tool === 'pin') {
      const body = world.bodyAt(field.x, field.y);
      if (body) {
        const pinned = world.togglePin(body);
        world.announce(pinned ? 'Pinned in place' : 'Unpinned', 'info');
        audio.pop();
      }
      return;
    }
    if (s.tool === 'bomb') {
      world.bombAt(field.x, field.y);
      audio.boom();
      renderer.addShake(14);
      return;
    }
    if (s.tool === 'wind') {
      windHeld = { x: field.x, y: field.y };
      return;
    }
    // Grab: pick the topmost body under the pointer and hold it on a spring.
    const body = world.bodyAt(field.x, field.y);
    if (body) world.physics.grabStart(body, field.x, field.y);
  }

  function pointerMove(field) {
    if (world.physics.grabbed) world.physics.grabMove(field.x, field.y);
    if (windHeld) windHeld = { x: field.x, y: field.y };
  }

  function pointerUp() {
    world.physics.grabEnd();
    windHeld = null;
  }

  function handlePointer() {
    for (const event of input.takeEvents()) {
      const field = renderer.toField(
        event.x + canvas.getBoundingClientRect().left,
        event.y + canvas.getBoundingClientRect().top,
      );
      if (!field) {
        if (event.type === 'up') pointerUp();
        continue;
      }
      if (event.type === 'down') pointerDown(field);
      else if (event.type === 'move') pointerMove(field);
      else if (event.type === 'up') pointerUp();
    }
  }

  function handleKeys() {
    const actions = input.takeActions();
    if (actions & ACTION_PAUSE) {
      screen = screen === SCREEN_PLAY ? SCREEN_PAUSED : SCREEN_PLAY;
      announce(screen === SCREEN_PAUSED ? 'Paused.' : 'Playing.');
    }
    if (actions & ACTION_RESET) resetWorld();
    if (actions & ACTION_CLEAR) clearDynamic();
    if (actions & ACTION_ROLL) {
      world.rollBall();
      audio.pop();
    }
    if (actions & ACTION_HELP) hud.help.classList.toggle('open');
    if (actions & ACTION_GRAVITY) {
      world.state.gravityOn = !world.state.gravityOn;
      updateHud();
    }
    const key = input.takeKey();
    if (key === 'Escape') {
      selectTool('grab');
    } else if (key === 'Q' || key === 'E') {
      placeAngle += (key === 'E' ? 1 : -1) * PLACE_ROTATE_STEP;
      placeAngle = ((placeAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const degrees = Math.round((placeAngle * 180) / Math.PI);
      announce(degrees === 0 ? 'Next part: flat.' : `Next part tilted ${degrees}°. Q/E to adjust, place with a click.`);
    } else if (key === 'G') {
      selectTool('grab');
    } else if (key === 'D') {
      selectTool('erase');
    } else if (key === 'B') {
      selectTool('bomb');
    } else if (key === 'W') {
      selectTool('wind');
    } else if (/^[1-6]$/.test(key)) {
      const kinds = Object.keys(PARTS);
      selectPart(kinds[Number(key) - 1]);
    }
  }

  /** The wind the wind tool blows while held: from the press point toward the pointer. */
  function windForce() {
    if (!windHeld || world.state.tool !== 'wind') return null;
    const pointer = input.pointer;
    const rect = canvas.getBoundingClientRect();
    const field = renderer.toField(pointer.x + rect.left, pointer.y + rect.top);
    if (!field) return null;
    const dx = field.x - windHeld.x;
    const dy = field.y - windHeld.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 12) return null;
    return { x: (dx / len) * WIND, y: (dy / len) * WIND };
  }

  let accumulator = 0;
  let last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleKeys();
    handlePointer();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        const events = world.step(STEP, windForce());
        if (events & EVENT_BOOM) {
          audio.boom();
          renderer.addShake(14);
        }
        if (events & EVENT_CHALLENGE) audio.chime();
        if (events & EVENT_TARGET) audio.chime();
        accumulator -= STEP;
      }
      // One thud per frame at most, for the hardest impact of the step.
      const nowMs = performance.now();
      if (nowMs - lastThud > THUD_COOLDOWN_MS) {
        let hardest = 0;
        for (const impact of world.state.impacts) hardest = Math.max(hardest, impact.speed);
        if (hardest > 150) {
          audio.thud(hardest);
          lastThud = nowMs;
        }
      }
      if (world.state.bestHeight > bestHeight) {
        bestHeight = world.state.bestHeight;
        saveBest(bestHeight);
      }
    } else {
      accumulator = 0;
    }
    const ui = buildUi();
    renderer.draw(world, screen, ui);
    updateHud();
  }

  /** Transient pointer state for the renderer: ghost preview and grab spring line. */
  function buildUi() {
    const pointer = input.pointer;
    const rect = canvas.getBoundingClientRect();
    const field = pointer.inside ? renderer.toField(pointer.x + rect.left, pointer.y + rect.top) : null;
    const ui = { ghost: null, ghostPart: null, ghostAngle: 0, grabLine: null };
    if (field && world.state.tool === 'spawn' && pointer.inside) {
      ui.ghost = field;
      ui.ghostPart = PARTS[world.state.selectedPart];
      ui.ghostAngle = placeAngle;
    }
    const grabbed = world.physics.grabbed;
    if (grabbed && field) {
      ui.grabLine = { x1: field.x, y1: field.y, x2: grabbed.x, y2: grabbed.y };
    }
    return ui;
  }

  // Leaving the tab pauses a running game rather than letting towers fall unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  world.announce('Build a tower, bridge the gap, knock the star!', 'info');
  updateToolbar();
  updateHud();
  announce('TumbleYard. Pick a part, click to place it, drag to grab.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
