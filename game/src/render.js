// render.js — draws the whole game on a 2D canvas: sky and hills, the
// yard with its pit and pedestal, every part with its material, the
// toolbar and status bar, announcements and particles.
//
// The toolbar geometry lives here (uiLayout) and input.js hit-tests
// against the same numbers, so what you see is exactly what you can click.

import {
  VIEW_W, VIEW_H, GROUND_TOP, PIT_LEFT, PIT_RIGHT, PIT_FLOOR,
  PEDESTAL_X, PEDESTAL_TOP, PEDESTAL_HALF_W,
  PARTS, TOWER_TARGET_PX, COLORS,
} from './config.js';

// Deterministic decoration: a tiny seeded RNG so the yard's speckles and
// grass are the same in every render (screenshots depend on it).
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const speckles = [];
{
  const rng = mulberry32(7);
  for (let i = 0; i < 240; i++) {
    speckles.push({ x: rng() * VIEW_W, y: GROUND_TOP + 8 + rng() * (VIEW_H - GROUND_TOP - 16), r: 1 + rng() * 2.4, dark: rng() > 0.5 });
  }
  for (let i = 0; i < 70; i++) {
    speckles.push({ grass: true, x: rng() * VIEW_W, y: GROUND_TOP - 2, h: 5 + rng() * 7 });
  }
}

export const TOOLS = [
  { tool: 'grab', name: 'Grab', key: 'G' },
  { tool: 'erase', name: 'Erase', key: 'D' },
  { tool: 'pin', name: 'Pin', key: 'P' },
  { tool: 'bomb', name: 'Bomb', key: 'B' },
  { tool: 'wind', name: 'Wind', key: 'W' },
];

export const ACTIONS = [
  { action: 'roll', name: 'Roll Ball', key: 'L' },
  { action: 'pause', name: 'Pause', key: 'Space' },
  { action: 'reset', name: 'Reset', key: 'R' },
  { action: 'clear', name: 'Clear', key: 'C' },
  { action: 'help', name: 'Help', key: 'H' },
];

// Toolbar layout: parts along the bottom-left, tools and actions along
// the bottom-right, all floating over the ground in dark panels.
export function uiLayout() {
  const parts = [];
  const kinds = Object.keys(PARTS);
  kinds.forEach((kind, i) => {
    parts.push({ kind, x: 14 + i * 64, y: VIEW_H - 74, w: 56, h: 56 });
  });
  const tools = [];
  TOOLS.forEach((t, i) => {
    tools.push({ ...t, x: VIEW_W - 14 - (TOOLS.length - i) * 64, y: VIEW_H - 140, w: 56, h: 56 });
  });
  const actions = [];
  ACTIONS.forEach((t, i) => {
    actions.push({ ...t, x: VIEW_W - 14 - (ACTIONS.length - i) * 64, y: VIEW_H - 74, w: 56, h: 56 });
  });
  return { parts, tools, actions };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSky(ctx) {
  const grad = ctx.createLinearGradient(0, 0, 0, GROUND_TOP);
  grad.addColorStop(0, COLORS.skyTop);
  grad.addColorStop(1, COLORS.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Sun.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.arc(1158, 84, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 77, 0.25)';
  ctx.beginPath(); ctx.arc(1158, 84, 46, 0, Math.PI * 2); ctx.fill();
  // Clouds.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (const [cx, cy, s] of [[180, 84, 1], [520, 56, 0.7], [830, 110, 0.85], [1080, 150, 0.6]]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52 * s, 17 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 30 * s, cy + 4 * s, 38 * s, 13 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 34 * s, cy + 5 * s, 32 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hills, far then near.
  ctx.fillStyle = COLORS.hillFar;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_TOP);
  for (let x = 0; x <= VIEW_W; x += 40) {
    ctx.lineTo(x, GROUND_TOP - 120 - Math.sin(x * 0.004 + 1.2) * 46 - Math.sin(x * 0.013) * 12);
  }
  ctx.lineTo(VIEW_W, GROUND_TOP);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = COLORS.hillNear;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_TOP);
  for (let x = 0; x <= VIEW_W; x += 40) {
    ctx.lineTo(x, GROUND_TOP - 52 - Math.sin(x * 0.006 + 4.0) * 30 - Math.sin(x * 0.021 + 2.0) * 7);
  }
  ctx.lineTo(VIEW_W, GROUND_TOP);
  ctx.closePath(); ctx.fill();
}

function drawYard(ctx) {
  // Soil block under both ground segments and the pit.
  ctx.fillStyle = COLORS.ground;
  ctx.fillRect(0, GROUND_TOP, PIT_LEFT, VIEW_H - GROUND_TOP);
  ctx.fillRect(PIT_RIGHT, GROUND_TOP, VIEW_W - PIT_RIGHT, VIEW_H - GROUND_TOP);
  ctx.fillStyle = COLORS.pitWall;
  ctx.fillRect(PIT_LEFT, GROUND_TOP, PIT_RIGHT - PIT_LEFT, VIEW_H - GROUND_TOP);
  ctx.fillStyle = '#5d422a';
  ctx.fillRect(PIT_LEFT, PIT_FLOOR, PIT_RIGHT - PIT_LEFT, VIEW_H - PIT_FLOOR);
  // Grassy top edge.
  ctx.fillStyle = COLORS.groundTop;
  ctx.fillRect(0, GROUND_TOP, PIT_LEFT, 10);
  ctx.fillRect(PIT_RIGHT, GROUND_TOP, VIEW_W - PIT_RIGHT, 10);
  // Speckles and grass tufts (seeded, stable).
  for (const s of speckles) {
    if (s.grass) {
      if (s.x > PIT_LEFT - 4 && s.x < PIT_RIGHT + 4) continue;
      ctx.strokeStyle = '#5d9247';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y + 2);
      ctx.lineTo(s.x - 2, s.y - s.h);
      ctx.moveTo(s.x + 2, s.y + 2);
      ctx.lineTo(s.x + 3, s.y - s.h - 1);
      ctx.stroke();
    } else {
      ctx.fillStyle = s.dark ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.10)';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Hazard stripes on the pit lips.
  ctx.save();
  ctx.beginPath(); ctx.rect(PIT_LEFT - 6, GROUND_TOP - 4, 12, 12); ctx.rect(PIT_RIGHT - 6, GROUND_TOP - 4, 12, 12); ctx.clip();
  ctx.fillStyle = COLORS.accent;
  ctx.fillRect(PIT_LEFT - 6, GROUND_TOP - 4, 12, 12);
  ctx.fillRect(PIT_RIGHT - 6, GROUND_TOP - 4, 12, 12);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 3;
  for (const px of [PIT_LEFT - 6, PIT_RIGHT - 6]) {
    for (let i = -1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(px + i * 8, GROUND_TOP + 9);
      ctx.lineTo(px + i * 8 + 7, GROUND_TOP - 5);
      ctx.stroke();
    }
  }
  ctx.restore();
  // Pedestal.
  ctx.fillStyle = COLORS.pedestal;
  ctx.fillRect(PEDESTAL_X - PEDESTAL_HALF_W, PEDESTAL_TOP, PEDESTAL_HALF_W * 2, GROUND_TOP - PEDESTAL_TOP);
  ctx.fillStyle = COLORS.pedestalTop;
  ctx.fillRect(PEDESTAL_X - PEDESTAL_HALF_W, PEDESTAL_TOP, PEDESTAL_HALF_W * 2, 8);
  // The ball pipe on the left.
  ctx.fillStyle = '#5b7a8c';
  roundRect(ctx, 6, 92, 66, 52, 10); ctx.fill();
  ctx.fillStyle = '#2e4350';
  roundRect(ctx, 44, 104, 28, 28, 6); ctx.fill();
  ctx.fillStyle = '#e8f2f7';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('L', 30, 122);
  // Tower target line.
  const targetY = GROUND_TOP - TOWER_TARGET_PX;
  ctx.strokeStyle = 'rgba(240, 180, 41, 0.8)';
  ctx.setLineDash([8, 7]);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, targetY); ctx.lineTo(PIT_LEFT, targetY); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(120, 84, 10, 0.95)';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('48 m', 10, targetY - 7);
}

function starPath(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawBody(ctx, b) {
  const skin = b.data || { fill: '#999', edge: '#555', trim: '#ccc' };
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  // Soft contact shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.beginPath();
  if (b.shape === 'circle') ctx.ellipse(3, b.r * 0.82, b.r * 0.95, b.r * 0.28, 0, 0, Math.PI * 2);
  else ctx.ellipse(3, b.hh * 0.86, b.hw * 0.95, b.hh * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = skin.fill;
  ctx.strokeStyle = skin.edge;
  ctx.lineWidth = 2.5;
  if (b.shape === 'circle') {
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (b.kind === 'ball') {
      ctx.strokeStyle = skin.trim;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.62, 0.3, Math.PI - 0.4); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.62, Math.PI + 0.3, Math.PI * 2 - 0.4); ctx.stroke();
    } else if (b.kind === 'wheel') {
      ctx.fillStyle = skin.trim;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.34, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = skin.trim;
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * b.r * 0.3, Math.sin(a) * b.r * 0.3);
        ctx.lineTo(Math.cos(a) * b.r * 0.9, Math.sin(a) * b.r * 0.9);
        ctx.stroke();
      }
    } else if (b.kind === 'star') {
      starPath(ctx, 0, 0, b.r + 4);
      ctx.fillStyle = skin.fill; ctx.fill();
      ctx.strokeStyle = skin.edge; ctx.lineWidth = 2; ctx.stroke();
    }
  } else {
    const w = b.hw * 2, h = b.hh * 2;
    ctx.fillRect(-b.hw, -b.hh, w, h);
    ctx.strokeRect(-b.hw, -b.hh, w, h);
    ctx.strokeStyle = skin.trim;
    ctx.lineWidth = 2;
    if (b.kind === 'crate') {
      ctx.strokeRect(-b.hw + 5, -b.hh + 5, w - 10, h - 10);
      ctx.beginPath();
      ctx.moveTo(-b.hw, -b.hh); ctx.lineTo(b.hw, b.hh);
      ctx.moveTo(b.hw, -b.hh); ctx.lineTo(-b.hw, b.hh);
      ctx.stroke();
    } else if (b.kind === 'beam' || b.kind === 'glass') {
      ctx.beginPath();
      ctx.moveTo(-b.hw + 4, 0); ctx.lineTo(b.hw - 4, 0);
      ctx.stroke();
      if (b.kind === 'glass') {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.moveTo(-b.hw + 10, b.hh);
        ctx.lineTo(-b.hw + 26, -b.hh);
        ctx.lineTo(-b.hw + 38, -b.hh);
        ctx.lineTo(-b.hw + 22, b.hh);
        ctx.closePath(); ctx.fill();
      }
    } else if (b.kind === 'barrel') {
      ctx.fillStyle = skin.trim;
      ctx.fillRect(-b.hw, -b.hh + 6, w, 6);
      ctx.fillRect(-b.hw, b.hh - 12, w, 6);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, 5);
    }
  }
  ctx.restore();
  if (b.asleep && !b.isStatic) {
    ctx.fillStyle = 'rgba(34, 48, 58, 0.5)';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('z', b.x + (b.shape === 'circle' ? b.r : b.hw) - 2, b.y - (b.shape === 'circle' ? b.r : b.hh) - 4);
  }
}

function drawJoints(ctx, world) {
  for (const j of world.joints) {
    const [ax, ay] = j.anchorA();
    ctx.fillStyle = '#e8e8ec';
    ctx.strokeStyle = '#55555e';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ax, ay, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#55555e';
    ctx.beginPath(); ctx.arc(ax, ay, 1.8, 0, Math.PI * 2); ctx.fill();
  }
}

function drawGhost(ctx, game, ui) {
  if (ui.tool !== 'build' || !ui.pointer.inside) return;
  const def = PARTS[ui.partKind];
  const angle = (ui.rotationDeg * Math.PI) / 180;
  ctx.save();
  ctx.translate(ui.pointer.x, ui.pointer.y);
  ctx.rotate(angle);
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = def.fill;
  ctx.strokeStyle = def.edge;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  if (def.shape === 'circle') {
    ctx.beginPath(); ctx.arc(0, 0, def.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillRect(-def.w / 2, -def.h / 2, def.w, def.h);
    ctx.strokeRect(-def.w / 2, -def.h / 2, def.w, def.h);
  }
  ctx.restore();
  if (ui.rotationDeg !== 0) {
    ctx.fillStyle = COLORS.ink;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ui.rotationDeg + '°', ui.pointer.x, ui.pointer.y - (def.shape === 'circle' ? def.r : def.h / 2) - 12);
  }
}

function drawStatusBar(ctx, game, ui) {
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, 0, VIEW_W, 46);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TumbleYard', 14, 29);
  ctx.font = '14px system-ui, sans-serif';
  const metres = (game.towerHeight / 10).toFixed(1);
  const best = (game.bestHeight / 10).toFixed(1);
  ctx.fillText('Score ' + game.score, 170, 29);
  ctx.fillText('Tower ' + metres + ' m', 300, 29);
  ctx.fillText('Best ' + best + ' m', 440, 29);
  ctx.fillText('Parts ' + game.partsPlaced, 570, 29);
  if (ui.tool === 'build') {
    ctx.fillText('Placing: ' + PARTS[ui.partKind].name + (ui.rotationDeg ? ' @ ' + ui.rotationDeg + '°' : ''), 700, 29);
  } else {
    ctx.fillText('Tool: ' + ui.tool[0].toUpperCase() + ui.tool.slice(1), 700, 29);
  }
  if (!game.world.gravityOn) ctx.fillText('GRAVITY OFF', 900, 29);
  if (ui.paused) {
    ctx.fillStyle = COLORS.accent;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('PAUSED', 1010, 29);
  }
  // Challenge checklist, top-right.
  const rows = [
    ['Tower 48 m', game.challenges.tower.done],
    ['Bridge the Gap', game.challenges.bridge.done],
    ['Knock the Star', game.challenges.star.done],
  ];
  ctx.font = '13px system-ui, sans-serif';
  rows.forEach(([name, done], i) => {
    const x = 1096, y = 62 + i * 20;
    ctx.fillStyle = 'rgba(24, 36, 46, 0.55)';
    roundRect(ctx, x - 8, y - 13, 178, 18, 5); ctx.fill();
    ctx.fillStyle = done ? COLORS.good : '#fff';
    ctx.textAlign = 'left';
    ctx.fillText((done ? '✓ ' : '○ ') + name, x, y + 1);
  });
}

function drawToolbar(ctx, ui) {
  const layout = uiLayout();
  ctx.font = 'bold 10px system-ui, sans-serif';
  const slot = (x, y, active) => {
    ctx.fillStyle = active ? 'rgba(240, 180, 41, 0.92)' : COLORS.panel;
    roundRect(ctx, x, y, 56, 56, 9); ctx.fill();
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, 56, 56, 9); ctx.stroke();
  };
  for (const s of layout.parts) {
    slot(s.x, s.y, ui.tool === 'build' && ui.partKind === s.kind);
    // Miniature of the part.
    const def = PARTS[s.kind];
    ctx.save();
    ctx.translate(s.x + 28, s.y + 24);
    ctx.fillStyle = def.fill;
    ctx.strokeStyle = def.edge;
    ctx.lineWidth = 2;
    if (def.shape === 'circle') {
      const r = Math.min(15, def.r);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      const w = Math.min(40, def.w * 0.45), h = Math.min(26, Math.max(8, def.h * 0.45));
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(def.key, s.x + 28, s.y + 50);
  }
  for (const s of layout.tools) {
    slot(s.x, s.y, ui.tool === s.tool);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(s.name, s.x + 28, s.y + 26);
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillText(s.key, s.x + 28, s.y + 44);
  }
  for (const s of layout.actions) {
    slot(s.x, s.y, (s.action === 'pause' && ui.paused) || (s.action === 'help' && ui.help));
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 10px system-ui, sans-serif';
    const words = s.name.split(' ');
    ctx.fillText(words[0], s.x + 28, s.y + 25);
    if (words[1]) ctx.fillText(words[1], s.x + 28, s.y + 38);
    ctx.fillText(s.key, s.x + 28, s.y + 51);
  }
}

function drawAnnouncements(ctx, game) {
  game.announcements.forEach((a, i) => {
    const alpha = Math.min(1, a.ttl / 0.6);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(20, 30, 38, 0.8)';
    const y = 130 + i * 52;
    ctx.strokeText(a.text, VIEW_W / 2, y);
    ctx.fillStyle = a.kind === 'good' ? '#7dd87d' : a.kind === 'bad' ? '#ff7a5c' : '#ffffff';
    ctx.fillText(a.text, VIEW_W / 2, y);
    ctx.restore();
  });
}

function drawParticles(ctx, game) {
  for (const p of game.particles) {
    const alpha = 1 - p.life / p.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawWindDrag(ctx, ui) {
  if (!ui.windDrag) return;
  const { x0, y0, x1, y1 } = ui.windDrag;
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 8) return;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  const a = Math.atan2(dy, dx);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - Math.cos(a - 0.42) * 16, y1 - Math.sin(a - 0.42) * 16);
  ctx.lineTo(x1 - Math.cos(a + 0.42) * 16, y1 - Math.sin(a + 0.42) * 16);
  ctx.closePath(); ctx.fill();
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WIND', x0, y0 - 12);
}

const HELP_LINES = [
  'TumbleYard — how to play',
  '',
  '1–6 or click the toolbar: pick a part, click the yard to place it',
  'Q / E: rotate the next part in 15° steps (watch the ghost)',
  'G grab & throw · D erase · P pin in mid-air · B bomb · W wind (drag!)',
  'L roll a ball from the pipe · V gravity on/off',
  '← / →: drive a car once its wheels are bolted to a beam',
  'Space pause · R reset · C clear · H close help',
  '',
  'Challenges: stack a 48 m tower, bridge the pit for a rolling ball,',
  'and knock the gold star off its pedestal.',
];

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(16, 24, 32, 0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = COLORS.panel;
  roundRect(ctx, VIEW_W / 2 - 330, 190, 660, 400, 16); ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  roundRect(ctx, VIEW_W / 2 - 330, 190, 660, 400, 16); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  HELP_LINES.forEach((line, i) => {
    ctx.font = i === 0 ? 'bold 24px system-ui, sans-serif' : '15px system-ui, sans-serif';
    ctx.fillText(line, VIEW_W / 2, 248 + i * 32);
  });
}

export function draw(ctx, game, ui) {
  drawSky(ctx);
  drawYard(ctx);
  drawJoints(ctx, game.world);
  for (const b of game.world.bodies) {
    if (b.isStatic) continue;
    drawBody(ctx, b);
  }
  drawParticles(ctx, game);
  drawGhost(ctx, game, ui);
  drawWindDrag(ctx, ui);
  drawStatusBar(ctx, game, ui);
  drawToolbar(ctx, ui);
  drawAnnouncements(ctx, game);
  if (ui.help) drawHelp(ctx);
}
