// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the canvas element, the margin filled with the backdrop colour.
// Every material has its own texture — wood grain, metal rivets, glass shine, rubber seam —
// so a screenshot reads as a built scene, not flat shapes.
import { DISPENSER, FIELD, PALETTE, PIT, TARGET, pxToMetres } from './config.js';

export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

/** Height marks on the ruler, every 10 m (100 px). */
const RULER_STEP_PX = 100;

function starPath(context, x, y, rOuter, rInner, points) {
  context.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, width: 0, height: 0 };
  let shake = 0;
  let shakeTime = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.width = FIELD.width * view.scale;
    view.height = FIELD.height * view.scale;
    view.x = (width - view.width) / 2;
    view.y = (height - view.height) / 2;
  }

  function addShake(amount) {
    shake = Math.max(shake, amount);
    shakeTime = 0.35;
  }

  /** Convert a client (mouse) position to playfield coordinates, or null outside the field. */
  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const px = (clientX - rect.left) * ratio;
    const py = (clientY - rect.top) * ratio;
    const x = (px - view.x) / view.scale;
    const y = (py - view.y) / view.scale;
    if (x < 0 || x > FIELD.width || y < 0 || y > FIELD.height) return null;
    return { x, y };
  }

  function drawSky() {
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(1, PALETTE.skyBottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Far hills.
    context.fillStyle = PALETTE.hillFar;
    context.beginPath();
    context.moveTo(0, 560);
    context.quadraticCurveTo(220, 470, 460, 545);
    context.quadraticCurveTo(700, 610, 940, 530);
    context.quadraticCurveTo(1140, 480, 1280, 540);
    context.lineTo(1280, FIELD.groundY);
    context.lineTo(0, FIELD.groundY);
    context.closePath();
    context.fill();
    // Near hills.
    context.fillStyle = PALETTE.hillNear;
    context.beginPath();
    context.moveTo(0, 600);
    context.quadraticCurveTo(300, 540, 620, 595);
    context.quadraticCurveTo(900, 640, 1280, 585);
    context.lineTo(1280, FIELD.groundY);
    context.lineTo(0, FIELD.groundY);
    context.closePath();
    context.fill();
    // A few clouds.
    context.fillStyle = 'rgba(238,241,245,0.10)';
    for (const [cx, cy, cw] of [[240, 120, 130], [760, 80, 170], [1080, 160, 110]]) {
      context.beginPath();
      context.ellipse(cx, cy, cw / 2, 16, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawGround() {
    const groundH = FIELD.height - FIELD.groundY;
    // Left and right ground, with the pit between them.
    for (const [x0, x1] of [[0, PIT.x0], [PIT.x1, FIELD.width]]) {
      context.fillStyle = PALETTE.ground;
      context.fillRect(x0, FIELD.groundY, x1 - x0, groundH);
      context.fillStyle = PALETTE.groundTop;
      context.fillRect(x0, FIELD.groundY, x1 - x0, 12);
      context.fillStyle = PALETTE.groundLine;
      context.fillRect(x0, FIELD.groundY + 12, x1 - x0, 2);
    }
    // The pit itself: a dark hole with warning stripes on its lips.
    context.fillStyle = PALETTE.pit;
    context.fillRect(PIT.x0, FIELD.groundY, PIT.x1 - PIT.x0, groundH);
    context.save();
    context.beginPath();
    context.rect(PIT.x0, FIELD.groundY, PIT.x1 - PIT.x0, groundH);
    context.clip();
    context.strokeStyle = '#f2c94c';
    context.lineWidth = 6;
    for (let x = PIT.x0 - 20; x < PIT.x1 + 20; x += 28) {
      context.beginPath();
      context.moveTo(x, FIELD.groundY + groundH);
      context.lineTo(x + 22, FIELD.groundY);
      context.stroke();
    }
    context.restore();
    context.fillStyle = 'rgba(10,14,22,0.85)';
    context.beginPath();
    context.roundRect((PIT.x0 + PIT.x1) / 2 - 105, FIELD.groundY + 12, 210, 26, 8);
    context.fill();
    context.fillStyle = PALETTE.text;
    context.font = 'bold 14px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText('THE GAP — bridge it!', (PIT.x0 + PIT.x1) / 2, FIELD.groundY + 30);
    // The ball dispenser pipe on the left.
    context.fillStyle = '#5b6b85';
    context.fillRect(DISPENSER.x - 34, DISPENSER.y - 26, 68, 52);
    context.fillStyle = '#3a4358';
    context.fillRect(DISPENSER.x - 34, DISPENSER.y + 14, 68, 12);
    context.fillStyle = '#e5534b';
    context.beginPath();
    context.arc(DISPENSER.x, DISPENSER.y, 16, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#fff';
    context.font = 'bold 11px system-ui, sans-serif';
    context.fillText('BALL', DISPENSER.x, DISPENSER.y + 44);
  }

  function drawRuler(bestHeightPx) {
    const x = 26;
    context.strokeStyle = PALETTE.ruler;
    context.lineWidth = 1;
    context.fillStyle = PALETTE.muted;
    context.font = '12px system-ui, sans-serif';
    context.textAlign = 'left';
    for (let px = FIELD.groundY; px >= 60; px -= RULER_STEP_PX) {
      const metres = pxToMetres(px);
      context.beginPath();
      context.moveTo(x, px);
      context.lineTo(x + 14, px);
      context.stroke();
      context.fillText(`${metres} m`, x + 18, px + 4);
    }
    if (bestHeightPx > 0) {
      const y = FIELD.groundY - bestHeightPx;
      context.strokeStyle = PALETTE.bestLine;
      context.setLineDash([6, 5]);
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(FIELD.width, y);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = PALETTE.bestLine;
      context.font = 'bold 13px system-ui, sans-serif';
      context.textAlign = 'right';
      context.fillText(`BEST ${pxToMetres(y)} m`, FIELD.width - 8, y - 6);
      context.textAlign = 'left';
    }
  }

  function drawBody(body) {
    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);
    if (body.shape === 'circle') {
      drawCircleBody(body);
    } else {
      drawBoxBody(body);
    }
    context.restore();
    if (body.pinned) {
      context.fillStyle = '#f2c94c';
      context.font = 'bold 10px system-ui, sans-serif';
      context.textAlign = 'center';
      context.fillText('PINNED', body.x, body.y - (body.shape === 'circle' ? body.r : body.hHalf) - 6);
    }
  }

  function drawCircleBody(body) {
    const r = body.r;
    if (body.kind === 'target') {
      context.fillStyle = '#f2c94c';
      context.strokeStyle = '#a87f1f';
      context.lineWidth = 2;
      starPath(context, 0, 0, r + 4, r * 0.45, 5);
      context.fill();
      context.stroke();
      context.fillStyle = '#fff7d6';
      starPath(context, -3, -4, r * 0.45, r * 0.2, 5);
      context.fill();
      return;
    }
    if (body.kind === 'wheel') {
      context.fillStyle = '#23272f';
      context.beginPath();
      context.arc(0, 0, r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#3a3f4a';
      context.beginPath();
      context.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#c8ccd4';
      context.lineWidth = 3;
      for (let i = 0; i < 5; i += 1) {
        const a = (i * Math.PI * 2) / 5;
        context.beginPath();
        context.moveTo(0, 0);
        context.lineTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58);
        context.stroke();
      }
      context.fillStyle = '#eef1f5';
      context.beginPath();
      context.arc(0, 0, r * 0.16, 0, Math.PI * 2);
      context.fill();
      return;
    }
    if (body.kind === 'barrel') {
      const gradient = context.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      gradient.addColorStop(0, '#e5735f');
      gradient.addColorStop(1, '#8e2318');
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(0, 0, r, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#f2c94c';
      context.lineWidth = 5;
      context.beginPath();
      context.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = '#f2c94c';
      context.font = `bold ${Math.round(r * 0.7)}px system-ui, sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('!', 0, 1);
      context.textBaseline = 'alphabetic';
      return;
    }
    // Rubber ball: shaded sphere with a seam.
    const gradient = context.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    gradient.addColorStop(0, '#ff8a80');
    gradient.addColorStop(0.55, body.color);
    gradient.addColorStop(1, '#7d1f1a');
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(0, 0, r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.55)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, 0, r * 0.62, Math.PI * 0.15, Math.PI * 0.85);
    context.stroke();
  }

  function drawBoxBody(body) {
    const w = body.wHalf * 2;
    const h = body.hHalf * 2;
    if (body.kind === 'beam') {
      context.fillStyle = body.color;
      context.fillRect(-body.wHalf, -body.hHalf, w, h);
      context.fillStyle = 'rgba(0,0,0,0.25)';
      context.fillRect(-body.wHalf, body.hHalf - 4, w, 4);
      context.strokeStyle = 'rgba(60,35,10,0.6)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(-body.wHalf + 6, -2);
      context.lineTo(body.wHalf - 6, -2);
      context.moveTo(-body.wHalf + 6, 3);
      context.lineTo(body.wHalf - 6, 3);
      context.stroke();
      context.fillStyle = 'rgba(60,35,10,0.55)';
      context.beginPath();
      context.arc(-body.wHalf + 8, 0, 2, 0, Math.PI * 2);
      context.arc(body.wHalf - 8, 0, 2, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#5d3a17';
      context.lineWidth = 2;
      context.strokeRect(-body.wHalf, -body.hHalf, w, h);
      return;
    }
    if (body.kind === 'glass') {
      context.fillStyle = 'rgba(159,216,239,0.45)';
      context.fillRect(-body.wHalf, -body.hHalf, w, h);
      context.strokeStyle = '#e8f6ff';
      context.lineWidth = 2;
      context.strokeRect(-body.wHalf, -body.hHalf, w, h);
      context.strokeStyle = 'rgba(255,255,255,0.75)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-body.wHalf + 14, body.hHalf - 1);
      context.lineTo(-body.wHalf + 30, -body.hHalf + 1);
      context.stroke();
      return;
    }
    if (body.kind === 'static') {
      // The pedestal under the star.
      const gradient = context.createLinearGradient(-body.wHalf, 0, body.wHalf, 0);
      gradient.addColorStop(0, '#6b7a94');
      gradient.addColorStop(1, '#46536b');
      context.fillStyle = gradient;
      context.fillRect(-body.wHalf, -body.hHalf, w, h);
      context.fillStyle = '#f2c94c';
      context.fillRect(-body.wHalf, -body.hHalf, w, 4);
      return;
    }
    // Metal crate: brushed steel with rivets and a cross brace.
    const gradient = context.createLinearGradient(-body.wHalf, -body.hHalf, body.wHalf, body.hHalf);
    gradient.addColorStop(0, '#9aa7bd');
    gradient.addColorStop(0.5, body.color);
    gradient.addColorStop(1, '#5b6678');
    context.fillStyle = gradient;
    context.fillRect(-body.wHalf, -body.hHalf, w, h);
    context.strokeStyle = 'rgba(20,28,44,0.7)';
    context.lineWidth = 2;
    context.strokeRect(-body.wHalf, -body.hHalf, w, h);
    context.beginPath();
    context.moveTo(-body.wHalf + 4, -body.hHalf + 4);
    context.lineTo(body.wHalf - 4, body.hHalf - 4);
    context.moveTo(body.wHalf - 4, -body.hHalf + 4);
    context.lineTo(-body.wHalf + 4, body.hHalf - 4);
    context.stroke();
    context.fillStyle = '#2c3547';
    for (const [rx, ry] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      context.beginPath();
      context.arc(rx * (body.wHalf - 7), ry * (body.hHalf - 7), 3, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawParticles(particles) {
    for (const p of particles) {
      const alpha = Math.max(0, 1 - p.age / p.life);
      context.globalAlpha = alpha;
      context.fillStyle = p.color;
      context.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    context.globalAlpha = 1;
  }

  /** The ghost outline of the part that will spawn where the pointer is. */
  function drawGhost(ui) {
    if (!ui || !ui.ghost || !ui.ghostPart) return;
    const spec = ui.ghostPart;
    context.save();
    context.globalAlpha = 0.55;
    context.translate(ui.ghost.x, ui.ghost.y);
    context.rotate(ui.ghostAngle ?? 0);
    context.fillStyle = spec.color;
    context.strokeStyle = '#fff';
    context.lineWidth = 2;
    context.setLineDash([6, 4]);
    if (spec.shape === 'circle') {
      context.beginPath();
      context.arc(0, 0, spec.r, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    } else {
      context.fillRect(-spec.w / 2, -spec.h / 2, spec.w, spec.h);
      context.strokeRect(-spec.w / 2, -spec.h / 2, spec.w, spec.h);
    }
    context.restore();
  }

  /** The spring line from the pointer to the grabbed body. */
  function drawGrabLine(ui) {
    if (!ui || !ui.grabLine) return;
    context.save();
    context.strokeStyle = 'rgba(242,201,76,0.9)';
    context.lineWidth = 2;
    context.setLineDash([4, 4]);
    context.beginPath();
    context.moveTo(ui.grabLine.x1, ui.grabLine.y1);
    context.lineTo(ui.grabLine.x2, ui.grabLine.y2);
    context.stroke();
    context.restore();
  }

  function drawAnnouncements(notes) {
    context.textAlign = 'center';
    let y = 64;
    for (const note of notes) {
      const alpha = note.age > 2.4 ? Math.max(0, 1 - (note.age - 2.4) / 0.8) : 1;
      context.globalAlpha = alpha;
      context.font = 'bold 26px system-ui, sans-serif';
      const width = context.measureText(note.text).width + 36;
      context.fillStyle = note.kind === 'bad' ? 'rgba(229,83,75,0.92)' : note.kind === 'good' ? 'rgba(90,160,80,0.92)' : 'rgba(28,36,54,0.92)';
      context.beginPath();
      context.roundRect((FIELD.width - width) / 2, y, width, 40, 10);
      context.fill();
      context.fillStyle = '#fff';
      context.fillText(note.text, FIELD.width / 2, y + 28);
      y += 50;
    }
    context.globalAlpha = 1;
    context.textAlign = 'left';
  }

  function drawPaused() {
    context.fillStyle = 'rgba(10,14,22,0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = '#eef1f5';
    context.font = 'bold 40px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText('Paused', FIELD.width / 2, FIELD.height / 2 - 10);
    context.font = '20px system-ui, sans-serif';
    context.fillStyle = '#93a0b5';
    context.fillText('Press Space or P to keep building', FIELD.width / 2, FIELD.height / 2 + 28);
    context.textAlign = 'left';
  }

  /**
   * Paint one frame. `ui` carries the transient pointer state (ghost, grab line); the DOM
   * toolbar and status bar are updated by main.js, not here.
   */
  function draw(world, screen, ui) {
    resize();
    const ratio = window.devicePixelRatio || 1;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    let ox = 0;
    let oy = 0;
    if (shakeTime > 0) {
      shakeTime -= 1 / 60;
      const mag = shake * (shakeTime / 0.35);
      ox = (Math.random() - 0.5) * mag;
      oy = (Math.random() - 0.5) * mag;
      if (shakeTime <= 0) shake = 0;
    }
    context.save();
    context.translate(view.x + ox * view.scale, view.y + oy * view.scale);
    context.scale(view.scale, view.scale);
    drawSky();
    drawGround();
    drawRuler(world.state.bestHeight);
    for (const body of world.physics.bodies) {
      if (body.static && body.kind === 'static' && body.y > FIELD.groundY) continue;
      drawBody(body);
    }
    drawParticles(world.particles);
    drawGrabLine(ui);
    drawGhost(ui);
    drawAnnouncements(world.announcements);
    if (screen === SCREEN_PAUSED) drawPaused();
    context.restore();
  }

  return { draw, resize, toField, addShake };
}
