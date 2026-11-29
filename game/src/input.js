// Input only: pointer state on the canvas and the keyboard, queued as small events the
// main loop consumes. Nothing here knows what a click does — the loop decides that from
// the selected part and tool — so the same input drives play, pause and the screenshot
// scenes' autopilot alike.
export const ACTION_PAUSE = 1;
export const ACTION_RESET = 2;
export const ACTION_CLEAR = 4;
export const ACTION_ROLL = 8;
export const ACTION_HELP = 16;
export const ACTION_GRAVITY = 32;

const KEY_ACTIONS = {
  Space: ACTION_PAUSE,
  KeyP: ACTION_PAUSE,
  KeyR: ACTION_RESET,
  KeyC: ACTION_CLEAR,
  KeyL: ACTION_ROLL,
  KeyH: ACTION_HELP,
  KeyV: ACTION_GRAVITY,
};

export function createInput(canvas) {
  const pointer = { x: 0, y: 0, down: false, inside: false };
  const events = [];
  let actions = 0;
  let lastKey = '';

  function toLocal(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const at = toLocal(event);
    pointer.x = at.x;
    pointer.y = at.y;
    pointer.down = true;
    pointer.inside = true;
    events.push({ type: 'down', x: at.x, y: at.y, button: event.button });
  });
  canvas.addEventListener('pointermove', (event) => {
    const at = toLocal(event);
    pointer.x = at.x;
    pointer.y = at.y;
    pointer.inside = true;
    events.push({ type: 'move', x: at.x, y: at.y });
  });
  canvas.addEventListener('pointerup', (event) => {
    const at = toLocal(event);
    pointer.x = at.x;
    pointer.y = at.y;
    pointer.down = false;
    events.push({ type: 'up', x: at.x, y: at.y, button: event.button });
  });
  canvas.addEventListener('pointerleave', () => {
    pointer.inside = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const action = KEY_ACTIONS[event.code];
    if (action !== undefined) {
      actions |= action;
      event.preventDefault();
    } else if (/^Digit[1-6]$/.test(event.code)) {
      lastKey = event.code.slice(5);
    } else if (event.code === 'KeyG') {
      lastKey = 'G';
    } else if (event.code === 'KeyD') {
      lastKey = 'D';
    } else if (event.code === 'KeyB') {
      lastKey = 'B';
    } else if (event.code === 'KeyW') {
      lastKey = 'W';
    } else if (event.code === 'KeyQ') {
      lastKey = 'Q';
    } else if (event.code === 'KeyE') {
      lastKey = 'E';
    } else if (event.code === 'Escape') {
      lastKey = 'Escape';
    }
  });

  /** The pointer events since the last call, in canvas pixels. */
  function takeEvents() {
    return events.splice(0, events.length);
  }

  /** The action keys pressed since the last call, as bit flags. */
  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  /** A part/tool shortcut key pressed since the last call, or ''. */
  function takeKey() {
    const taken = lastKey;
    lastKey = '';
    return taken;
  }

  return { pointer, takeEvents, takeActions, takeKey };
}
