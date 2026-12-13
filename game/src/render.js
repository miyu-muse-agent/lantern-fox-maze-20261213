// render.js — all drawing: the dusk garden, hedge walls, the lantern fox,
// fog of war, minimap, compass, HUD and screens. Pure canvas, no images.

import { tileHash } from './rng.js';
import { cellIndex } from './maze.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;

const MAIN = { x: 18, y: 82, w: 880, h: 700 };
const SIDE_X = 912;
const SIDE_W = 350;

const INK = '#fff7e6';
const GOLD = '#ffd166';

/** Where the maze sits on screen: tile size and top-left origin. */
export function mazeGeometry(state) {
  const tile = Math.min(MAIN.w / state.maze.cols, MAIN.h / state.maze.rows);
  return {
    tile,
    ox: MAIN.x + (MAIN.w - tile * state.maze.cols) / 2,
    oy: MAIN.y + (MAIN.h - tile * state.maze.rows) / 2,
  };
}

const cellCenter = (geo, x, y) => ({
  cx: geo.ox + (x + 0.5) * geo.tile,
  cy: geo.oy + (y + 0.5) * geo.tile,
});

/** Clickable buttons for the current screen (also used for hit-testing). */
export function buttonRects(state) {
  const buttons = [
    { id: 'pause', label: state.mode === 'paused' ? '▶ Resume' : '❚❚ Pause', x: SIDE_X + 14, y: 716, w: 100, h: 44 },
    { id: 'restart', label: '↺ Restart', x: SIDE_X + 124, y: 716, w: 104, h: 44 },
    { id: 'mute', label: state.muted ? '🔇 Muted' : '🔊 Sound', x: SIDE_X + 238, y: 716, w: 98, h: 44 },
  ];
  if (state.mode === 'title') {
    buttons.push({ id: 'play', label: '▶  Start exploring', x: 318, y: 566, w: 280, h: 62, big: true });
  }
  if (state.mode === 'win') {
    buttons.push({ id: 'next', label: 'Next garden  ▶', x: 318, y: 576, w: 280, h: 62, big: true });
  }
  if (state.mode === 'paused') {
    buttons.push({ id: 'resume', label: '▶  Resume', x: 338, y: 452, w: 240, h: 58, big: true });
  }
  return buttons;
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ---------- small drawing helpers ----------

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = 'rgba(16,20,44,0.82)') {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
  roundRect(ctx, x, y, w, h, 16);
  ctx.strokeStyle = 'rgba(255,209,102,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 700, font = 'system-ui, sans-serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function glowDot(ctx, x, y, radius, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

// ---------- background ----------

function drawBackground(ctx, state) {
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, '#1b1440');
  sky.addColorStop(0.45, '#3a2560');
  sky.addColorStop(0.75, '#7a3b5e');
  sky.addColorStop(1, '#17352f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Stars, moon and far hills behind the garden.
  for (let i = 0; i < 110; i++) {
    const x = tileHash(i, 7, 1) * VIEW_W;
    const y = tileHash(i, 13, 2) * 300;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(state.t * 0.9 + i));
    ctx.fillStyle = `rgba(255,244,214,${0.5 * tw})`;
    ctx.beginPath();
    ctx.arc(x, y, tileHash(i, 3, 3) * 1.7 + 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  glowDot(ctx, 1206, 46, 74, 'rgba(255,240,200,0.5)');
  ctx.fillStyle = '#ffedb8';
  ctx.beginPath();
  ctx.arc(1206, 46, 25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(232,205,150,0.8)';
  ctx.beginPath();
  ctx.arc(1197, 39, 5, 0, Math.PI * 2);
  ctx.arc(1214, 54, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(24,32,58,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, 800);
  for (let x = 0; x <= VIEW_W; x += 80) {
    ctx.lineTo(x, 742 - Math.sin(x * 0.006 + 2) * 26 - tileHash(x, 1, 5) * 18);
  }
  ctx.lineTo(VIEW_W, 800);
  ctx.closePath();
  ctx.fill();

  // Drifting ambient fireflies over the whole scene.
  for (let i = 0; i < 26; i++) {
    const x = (tileHash(i, 21, 4) * VIEW_W + Math.sin(state.t * 0.35 + i * 2.1) * 26 + VIEW_W) % VIEW_W;
    const y = 90 + tileHash(i, 31, 6) * 660 + Math.cos(state.t * 0.5 + i * 1.7) * 14;
    const a = 0.25 + 0.55 * Math.abs(Math.sin(state.t * 1.3 + i * 2.7));
    glowDot(ctx, x, y, 11, `rgba(255,225,130,${a})`);
  }
}

// ---------- the maze itself ----------

function drawFloor(ctx, state, geo) {
  const { maze } = state;
  // Garden bed under the whole maze.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  roundRect(ctx, geo.ox - 12, geo.oy - 12, geo.tile * maze.cols + 24, geo.tile * maze.rows + 24, 18);
  ctx.fillStyle = '#10231f';
  ctx.fill();
  ctx.restore();

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const px = geo.ox + x * geo.tile;
      const py = geo.oy + y * geo.tile;
      const checker = (x + y) % 2 === 0;
      ctx.fillStyle = checker ? '#33506b' : '#2c4660';
      ctx.fillRect(px, py, geo.tile, geo.tile);
      // Stone speckle and moss, fixed per tile.
      for (let i = 0; i < 3; i++) {
        const sx = px + tileHash(x, y, 10 + i) * geo.tile;
        const sy = py + tileHash(x, y, 20 + i) * geo.tile;
        ctx.fillStyle = i === 0 ? 'rgba(120,190,140,0.20)' : 'rgba(255,255,255,0.07)';
        ctx.beginPath();
        ctx.arc(sx, sy, geo.tile * (i === 0 ? 0.13 : 0.045), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}


/** Golden paw-trail on cells the fox has walked (drawn over the floor). */
function drawTrail(ctx, state, geo) {
  ctx.fillStyle = 'rgba(255,209,102,0.20)';
  for (const i of state.visited) {
    const x = i % state.maze.cols;
    const y = Math.floor(i / state.maze.cols);
    ctx.beginPath();
    ctx.arc(geo.ox + (x + 0.5) * geo.tile, geo.oy + (y + 0.5) * geo.tile, geo.tile * 0.17, 0, Math.PI * 2);
    ctx.fill();
  }
}

// The floor and hedges never change during a level, so they are painted once
// onto an offscreen canvas and blitted each frame (keeps 60fps easily).
let staticLayer = null;
let staticLayerMaze = null;
function drawStaticGarden(ctx, state, geo) {
  if (staticLayerMaze !== state.maze) {
    staticLayer = document.createElement('canvas');
    staticLayer.width = VIEW_W;
    staticLayer.height = VIEW_H;
    const g = staticLayer.getContext('2d');
    drawFloor(g, state, geo);
    drawHedges(g, state, geo);
    staticLayerMaze = state.maze;
  }
  ctx.drawImage(staticLayer, 0, 0);
}

/** One hedge segment: dark leafy body, lighter leaf blobs, tiny flowers. */
function drawHedgeSegment(ctx, x, y, w, h, seedX, seedY, vertical) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, x + 2, y + 4, w, h, Math.min(w, h) / 2);
  ctx.fill();
  const g = vertical
    ? ctx.createLinearGradient(x, y, x + w, y)
    : ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, '#1e6b45');
  g.addColorStop(0.5, '#2c8a55');
  g.addColorStop(1, '#174f33');
  roundRect(ctx, x, y, w, h, Math.min(w, h) / 2);
  ctx.fillStyle = g;
  ctx.fill();

  const blobs = Math.max(3, Math.round(Math.max(w, h) / 9));
  for (let i = 0; i < blobs; i++) {
    const f = (i + 0.5) / blobs;
    const jitter = (tileHash(seedX, seedY, 40 + i) - 0.5) * Math.min(w, h) * 0.45;
    const bx = vertical ? x + w / 2 + jitter : x + w * f;
    const by = vertical ? y + h * f : y + h / 2 + jitter;
    const r = Math.min(w, h) * (0.3 + tileHash(seedX, seedY, 60 + i) * 0.22);
    ctx.fillStyle = i % 2 ? 'rgba(94,201,130,0.55)' : 'rgba(46,140,84,0.65)';
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Occasional dusk-pink blossoms.
  if (tileHash(seedX, seedY, 99) > 0.62) {
    for (let i = 0; i < 3; i++) {
      const f = tileHash(seedX, seedY, 100 + i);
      const bx = vertical ? x + w * (0.25 + f * 0.5) : x + w * f;
      const by = vertical ? y + h * f : y + h * (0.25 + tileHash(seedX, seedY, 110 + i) * 0.5);
      ctx.fillStyle = '#ffb7c9';
      ctx.beginPath();
      ctx.arc(bx, by, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.arc(bx, by, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawHedges(ctx, state, geo) {
  const { maze } = state;
  const t = geo.tile;
  const thick = Math.max(9, t * 0.3);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const walls = maze.walls[cellIndex(maze, x, y)];
      const px = geo.ox + x * t;
      const py = geo.oy + y * t;
      if (walls & 1) drawHedgeSegment(ctx, px - thick / 2, py - thick / 2, t + thick, thick, x * 2, y * 2, false);
      if (walls & 8) drawHedgeSegment(ctx, px - thick / 2, py - thick / 2, thick, t + thick, x * 2 + 1, y * 2, true);
      if (y === maze.rows - 1 && walls & 4) {
        drawHedgeSegment(ctx, px - thick / 2, py + t - thick / 2, t + thick, thick, x * 2, y * 2 + 1, false);
      }
      if (x === maze.cols - 1 && walls & 2) {
        drawHedgeSegment(ctx, px + t - thick / 2, py - thick / 2, thick, t + thick, x * 2 + 1, y * 2 + 1, true);
      }
    }
  }
}

function drawGate(ctx, state, geo) {
  const { cx, cy } = cellCenter(geo, state.exit.x, state.exit.y);
  const t = geo.tile;
  const pulse = 0.75 + 0.25 * Math.sin(state.t * 2.6);
  glowDot(ctx, cx, cy, t * 1.7, `rgba(255,205,90,${0.55 * pulse})`);
  // Light spilling from the doorway.
  ctx.fillStyle = `rgba(255,226,150,${0.85 * pulse})`;
  roundRect(ctx, cx - t * 0.26, cy - t * 0.3, t * 0.52, t * 0.72, t * 0.2);
  ctx.fill();
  // Torii-style pillars and beams.
  ctx.fillStyle = '#c73e2e';
  const pw = t * 0.13;
  roundRect(ctx, cx - t * 0.38, cy - t * 0.34, pw, t * 0.78, pw / 2);
  ctx.fill();
  roundRect(ctx, cx + t * 0.38 - pw, cy - t * 0.34, pw, t * 0.78, pw / 2);
  ctx.fill();
  ctx.fillStyle = '#e0523a';
  roundRect(ctx, cx - t * 0.52, cy - t * 0.52, t * 1.04, t * 0.15, t * 0.07);
  ctx.fill();
  roundRect(ctx, cx - t * 0.42, cy - t * 0.28, t * 0.84, t * 0.1, t * 0.05);
  ctx.fill();
  // Lock badge until the key is found.
  if (!state.hasKey) {
    ctx.fillStyle = '#2a2140';
    ctx.beginPath();
    ctx.arc(cx, cy + t * 0.08, t * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy + t * 0.02, t * 0.07, Math.PI, 0); ctx.stroke(); ctx.fillStyle = GOLD; roundRect(ctx, cx - t * 0.09, cy + t * 0.02, t * 0.18, t * 0.14, 3); ctx.fill();
  }
  // Label pill so the goal reads at a glance.
  const label = state.hasKey ? '★ EXIT GATE' : 'EXIT GATE';
  ctx.font = `800 ${Math.max(12, t * 0.3)}px system-ui, sans-serif`;
  const w = ctx.measureText(label).width + 18;
  const labelX = Math.max(MAIN.x + w / 2 + 2, Math.min(MAIN.x + MAIN.w - w / 2 - 2, cx));
  const labelY = Math.max(MAIN.y + 4, cy - t * 0.98);
  roundRect(ctx, labelX - w / 2, labelY, w, Math.max(20, t * 0.42), 10);
  ctx.fillStyle = 'rgba(42,24,8,0.88)';
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, label, labelX, labelY + Math.max(20, t * 0.42) / 2, Math.max(12, t * 0.3), GOLD, 'center', 800);
}

function drawKeyAndFireflies(ctx, state, geo) {
  const t = geo.tile;
  for (const fly of state.fireflies) {
    if (fly.taken) continue;
    const { cx, cy } = cellCenter(geo, fly.x, fly.y);
    const bob = Math.sin(state.t * 2.4 + fly.x * 1.3 + fly.y * 2.1) * t * 0.07;
    glowDot(ctx, cx, cy + bob, t * 0.5, 'rgba(255,230,140,0.8)');
    ctx.fillStyle = '#fff6c9';
    ctx.beginPath();
    ctx.arc(cx, cy + bob, Math.max(3.5, t * 0.1), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(cx - t * 0.13, cy + bob - t * 0.1, t * 0.11, t * 0.05, -0.6, 0, Math.PI * 2);
    ctx.ellipse(cx + t * 0.13, cy + bob - t * 0.1, t * 0.11, t * 0.05, 0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  if (!state.hasKey) {
    const { cx, cy } = cellCenter(geo, state.keyCell.x, state.keyCell.y);
    const bob = Math.sin(state.t * 2 + 1) * t * 0.06;
    glowDot(ctx, cx, cy + bob, t * 0.85, 'rgba(255,205,80,0.75)');
    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.rotate(-0.5);
    ctx.strokeStyle = '#ffcf4d';
    ctx.fillStyle = '#ffcf4d';
    ctx.lineWidth = Math.max(3, t * 0.09);
    ctx.beginPath();
    ctx.arc(-t * 0.16, 0, t * 0.15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-t * 0.03, 0);
    ctx.lineTo(t * 0.34, 0);
    ctx.stroke();
    ctx.fillRect(t * 0.2, 0, t * 0.08, t * 0.16);
    ctx.fillRect(t * 0.32, 0, t * 0.08, t * 0.2);
    ctx.restore();
    text(ctx, 'KEY', cx, cy - t * 0.52 + bob, Math.max(11, t * 0.26), GOLD, 'center', 800);
  }
}

function drawGuardian(ctx, state, geo, guardian) {
  const t = geo.tile;
  const cx = geo.ox + (guardian.px + 0.5) * t;
  const cy = geo.oy + (guardian.py + 0.5) * t + Math.sin(state.t * 3 + guardian.phase) * t * 0.05;
  glowDot(ctx, cx, cy, t * 0.75, 'rgba(150,90,255,0.4)');
  ctx.fillStyle = 'rgba(38,24,72,0.94)';
  ctx.beginPath();
  ctx.arc(cx, cy - t * 0.08, t * 0.3, Math.PI, 0);
  for (let i = 0; i <= 4; i++) {
    const fx = cx + t * 0.3 - (i * t * 0.6) / 4;
    const fy = cy + t * 0.3 + (i % 2 ? -t * 0.1 : 0) + Math.sin(state.t * 6 + i * 1.6 + guardian.phase) * t * 0.03;
    ctx.lineTo(fx, fy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,150,255,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const side of [-1, 1]) {
    glowDot(ctx, cx + side * t * 0.12, cy - t * 0.1, t * 0.14, 'rgba(255,120,200,0.9)');
    ctx.fillStyle = '#ffd7f2';
    ctx.beginPath();
    ctx.arc(cx + side * t * 0.12, cy - t * 0.1, t * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The fox: orange body, big ears, white-tipped tail, and its glowing lantern. */
function drawFox(ctx, state, geo) {
  const t = geo.tile;
  const p = state.player;
  const cx = geo.ox + (p.px + 0.5) * t;
  const cy = geo.oy + (p.py + 0.5) * t;
  const flip = p.facing === 'west' ? -1 : 1;
  const bob = p.moving ? Math.abs(Math.sin(state.t * 11)) * t * 0.05 : Math.sin(state.t * 2.2) * t * 0.02;

  // Lantern light pool under the fox.
  glowDot(ctx, cx, cy, t * 1.5, 'rgba(255,214,110,0.5)');
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + t * 0.34, t * 0.3, t * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy - bob);
  ctx.scale(flip, 1);
  const u = t / 44; // unit so the fox scales with tile size
  // Tail with a white tip.
  ctx.fillStyle = '#e8732a';
  ctx.beginPath();
  ctx.ellipse(-17 * u, 6 * u, 14 * u, 8 * u, -0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3e0';
  ctx.beginPath();
  ctx.ellipse(-26 * u, -1 * u, 7 * u, 5.5 * u, -0.7, 0, Math.PI * 2);
  ctx.fill();
  // Legs.
  ctx.fillStyle = '#b34d16';
  const stride = p.moving ? Math.sin(state.t * 11) * 4 * u : 0;
  roundRect(ctx, -9 * u + stride, 10 * u, 6 * u, 10 * u, 3 * u);
  ctx.fill();
  roundRect(ctx, 5 * u - stride, 10 * u, 6 * u, 10 * u, 3 * u);
  ctx.fill();
  // Body and cream belly.
  ctx.fillStyle = '#f2822e';
  ctx.beginPath();
  ctx.ellipse(0, 4 * u, 16 * u, 12 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe8cf';
  ctx.beginPath();
  ctx.ellipse(3 * u, 9 * u, 10 * u, 7 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ears, then head.
  for (const [ex, tilt] of [[6, -0.25], [17, 0.3]]) {
    ctx.fillStyle = '#e8732a';
    ctx.beginPath();
    ctx.moveTo((ex - 5) * u, -12 * u);
    ctx.lineTo((ex + tilt * 8) * u, -27 * u);
    ctx.lineTo((ex + 6) * u, -11 * u);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7a3410';
    ctx.beginPath();
    ctx.moveTo((ex - 2) * u, -13 * u);
    ctx.lineTo((ex + tilt * 7) * u, -22 * u);
    ctx.lineTo((ex + 3.5) * u, -12 * u);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#f78f3a';
  ctx.beginPath();
  ctx.arc(11 * u, -6 * u, 12.5 * u, 0, Math.PI * 2);
  ctx.fill();
  // Muzzle, nose, eye, cheek.
  ctx.fillStyle = '#fff3e0';
  ctx.beginPath();
  ctx.ellipse(19 * u, -1 * u, 7.5 * u, 5.5 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33231a';
  ctx.beginPath();
  ctx.arc(25.5 * u, -3 * u, 2.4 * u, 0, Math.PI * 2);
  ctx.arc(14 * u, -8 * u, 2.2 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,150,140,0.65)';
  ctx.beginPath();
  ctx.arc(8 * u, -1 * u, 3.4 * u, 0, Math.PI * 2);
  ctx.fill();
  // Scarf.
  ctx.fillStyle = '#2a9d8f';
  roundRect(ctx, 1 * u, 2 * u, 15 * u, 6 * u, 3 * u);
  ctx.fill();
  ctx.fillStyle = '#21867a';
  roundRect(ctx, -3 * u, 6 * u, 6 * u, 11 * u, 3 * u);
  ctx.fill();
  ctx.restore();

  // Lantern on a stick, held ahead of the fox.
  const lx = cx + flip * t * 0.52;
  const ly = cy - t * 0.02 + Math.sin(state.t * 2.6) * t * 0.03;
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = Math.max(2, t * 0.05);
  ctx.beginPath();
  ctx.moveTo(cx + flip * t * 0.2, cy + t * 0.12);
  ctx.lineTo(lx, ly - t * 0.24);
  ctx.stroke();
  glowDot(ctx, lx, ly, t * 0.72, 'rgba(255,220,120,0.85)');
  ctx.fillStyle = '#ffe9a8';
  roundRect(ctx, lx - t * 0.13, ly - t * 0.18, t * 0.26, t * 0.36, t * 0.09);
  ctx.fill();
  ctx.strokeStyle = '#a86a1c';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(lx - t * 0.13, ly - t * 0.06);
  ctx.lineTo(lx + t * 0.13, ly - t * 0.06);
  ctx.moveTo(lx - t * 0.13, ly + t * 0.06);
  ctx.lineTo(lx + t * 0.13, ly + t * 0.06);
  ctx.stroke();
}

/** Fog: unexplored cells are deep dusk, explored-but-far cells are dimmed. */
function drawFog(ctx, state, geo) {
  const { maze } = state;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const i = cellIndex(maze, x, y);
      if (state.visible.has(i)) continue;
      const alpha = state.explored.has(i) ? 0.34 : 0.62;
      ctx.fillStyle = `rgba(13,16,48,${alpha})`;
      ctx.fillRect(geo.ox + x * geo.tile, geo.oy + y * geo.tile, geo.tile, geo.tile);
    }
  }
  // Warm lantern halo around the fox.
  const px = geo.ox + (state.player.px + 0.5) * geo.tile;
  const py = geo.oy + (state.player.py + 0.5) * geo.tile;
  const halo = ctx.createRadialGradient(px, py, geo.tile * 0.4, px, py, geo.tile * 3.4);
  halo.addColorStop(0, 'rgba(255,214,120,0.20)');
  halo.addColorStop(1, 'rgba(255,214,120,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(geo.ox - 14, geo.oy - 14, geo.tile * maze.cols + 28, geo.tile * maze.rows + 28);
}

// ---------- HUD and sidebar ----------

function hudPill(ctx, x, label, value, accent = GOLD) {
  ctx.font = '800 21px system-ui, sans-serif';
  const w = Math.max(118, ctx.measureText(`${label} ${value}`).width + 34);
  roundRect(ctx, x, 12, w, 44, 22);
  ctx.fillStyle = 'rgba(16,20,44,0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.4)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, label, x + 16, 35, 14, '#b9c4e8', 'left', 800);
  const labelW = ctx.measureText(label).width;
  text(ctx, value, x + 22 + labelW, 35, 22, accent, 'left', 800);
  return x + w + 12;
}

function drawTopHud(ctx, state) {
  text(ctx, '🦊 LANTERN FOX', 20, 34, 27, INK, 'left', 900, 'Georgia, serif');
  text(ctx, 'the sunken garden', 22, 58, 14, '#cdbcf0', 'left', 600, 'Georgia, serif');
  let x = 292;
  x = hudPill(ctx, x, 'LEVEL', String(state.level));
  x = hudPill(ctx, x, 'TIME', formatTime(state.timeSec));
  x = hudPill(ctx, x, 'STEPS', String(state.steps));
  x = hudPill(ctx, x, '✨ FIREFLIES', `${state.collected}/${state.totalFireflies}`);
  hudPill(ctx, x, 'KEY', state.hasKey ? 'GOT IT!' : 'find it', state.hasKey ? '#8bf0a4' : '#ffb7c9');
}

function drawMinimap(ctx, state) {
  panel(ctx, SIDE_X, 82, SIDE_W, 326);
  text(ctx, 'GARDEN MAP', SIDE_X + 18, 108, 20, GOLD, 'left', 800);
  text(ctx, `${state.explored.size}/${state.maze.cols * state.maze.rows} explored`, SIDE_X + SIDE_W - 18, 108, 15, '#b9c4e8', 'right', 700);

  const area = { x: SIDE_X + 18, y: 128, w: SIDE_W - 36, h: 238 };
  const cell = Math.min(area.w / state.maze.cols, area.h / state.maze.rows);
  const ox = area.x + (area.w - cell * state.maze.cols) / 2;
  const oy = area.y + (area.h - cell * state.maze.rows) / 2;
  roundRect(ctx, ox - 6, oy - 6, cell * state.maze.cols + 12, cell * state.maze.rows + 12, 10);
  ctx.fillStyle = '#0b102e';
  ctx.fill();

  for (let y = 0; y < state.maze.rows; y++) {
    for (let x = 0; x < state.maze.cols; x++) {
      const i = cellIndex(state.maze, x, y);
      if (!state.explored.has(i)) continue;
      ctx.fillStyle = state.visible.has(i) ? '#7fb069' : '#3d6b57';
      ctx.fillRect(ox + x * cell + 0.5, oy + y * cell + 0.5, cell - 1, cell - 1);
      // Wall ticks on the minimap so paths read clearly.
      ctx.fillStyle = '#12241c';
      const walls = state.maze.walls[i];
      if (walls & 1) ctx.fillRect(ox + x * cell, oy + y * cell, cell, 2);
      if (walls & 8) ctx.fillRect(ox + x * cell, oy + y * cell, 2, cell);
      if (walls & 4) ctx.fillRect(ox + x * cell, oy + (y + 1) * cell - 2, cell, 2);
      if (walls & 2) ctx.fillRect(ox + (x + 1) * cell - 2, oy + y * cell, 2, cell);
    }
  }
  const dot = (cellPos, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (cellPos.x + 0.5) * cell, oy + (cellPos.y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const fly of state.fireflies) {
    if (!fly.taken && state.explored.has(cellIndex(state.maze, fly.x, fly.y))) dot(fly, '#ffe98a', 2.6);
  }
  if (!state.hasKey && state.explored.has(cellIndex(state.maze, state.keyCell.x, state.keyCell.y))) {
    dot(state.keyCell, '#ffcf4d', 5);
  }
  if (state.explored.has(cellIndex(state.maze, state.exit.x, state.exit.y))) {
    const ex = ox + (state.exit.x + 0.5) * cell;
    const ey = oy + (state.exit.y + 0.5) * cell;
    glowDot(ctx, ex, ey, 16, 'rgba(255,205,90,0.8)');
    text(ctx, '★', ex, ey, 17, GOLD, 'center', 900);
  }
  // The fox, with a pulsing ring.
  const fx = ox + (state.player.px + 0.5) * cell;
  const fy = oy + (state.player.py + 0.5) * cell;
  ctx.strokeStyle = `rgba(255,150,60,${0.6 + 0.4 * Math.sin(state.t * 4)})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(fx, fy, 9 + Math.sin(state.t * 4) * 1.6, 0, Math.PI * 2);
  ctx.stroke();
  dot({ x: state.player.px, y: state.player.py }, '#ff8c3a', 5.5);

  text(ctx, '🦊 you   ★ gate   ● key   · firefly', SIDE_X + SIDE_W / 2, 388, 15, '#d8def5', 'center', 700);
}

function drawCompassAndGoal(ctx, state) {
  panel(ctx, SIDE_X, 422, SIDE_W, 158);
  const cx = SIDE_X + 72;
  const cy = 501;
  ctx.fillStyle = 'rgba(255,247,230,0.08)';
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, 'N', cx, cy - 40, 15, '#b9c4e8', 'center', 800);
  // Arrow toward the current goal (key first, then the gate).
  const goal = state.hasKey ? state.exit : state.keyCell;
  const angle = Math.atan2(goal.y - state.player.py, goal.x - state.player.px);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = state.hasKey ? GOLD : '#ffcf4d';
  ctx.beginPath();
  ctx.moveTo(40, 0);
  ctx.lineTo(-14, -13);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-14, 13);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();

  const tx = SIDE_X + 142;
  text(ctx, state.hasKey ? '★ To the EXIT GATE' : 'Find the golden key', tx, 462, 19, GOLD, 'left', 800);
  text(ctx, `${state.goalDist} steps away`, tx, 494, 24, INK, 'left', 800);
  text(ctx, state.hasKey ? 'The gate is unlocked!' : 'Then unlock the gate.', tx, 524, 15.5, '#cdbcf0', 'left', 600);
  text(ctx, 'Beware the shadow wisp!', tx, 550, 15.5, '#cdbcf0', 'left', 600);
}

function drawControlsAndButtons(ctx, state) {
  panel(ctx, SIDE_X, 594, SIDE_W, 188);
  text(ctx, 'HOW TO PLAY', SIDE_X + 18, 620, 16, GOLD, 'left', 800);
  const lines = [
    'Arrow keys / WASD — walk',
    'Click a path — fox walks there',
    'Get the key, then reach the gate',
    '✨  Gather fireflies for 3 stars',
  ];
  lines.forEach((line, i) => text(ctx, line, SIDE_X + 18, 644 + i * 21, 15.5, '#e8ecff', 'left', 600));

  for (const b of buttonRects(state)) {
    if (b.big) continue;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fillStyle = 'rgba(255,209,102,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 16, INK, 'center', 700);
  }
}

// ---------- screens ----------

function drawBigButton(ctx, b) {
  ctx.save();
  ctx.shadowColor = 'rgba(255,170,40,0.55)';
  ctx.shadowBlur = 22;
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  g.addColorStop(0, '#ffb84d');
  g.addColorStop(1, '#f07f2e');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.strokeStyle = '#ffe1a8';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 24, '#3a1c05', 'center', 900);
}

function drawTitle(ctx, state) {
  panel(ctx, 128, 150, 660, 500, 'rgba(18,16,48,0.78)');
  text(ctx, '🦊', 458, 228, 64, INK, 'center');
  text(ctx, 'LANTERN FOX', 458, 302, 66, GOLD, 'center', 900, 'Georgia, serif');
  text(ctx, '～ the sunken garden ～', 458, 348, 26, '#e6d9ff', 'center', 600, 'Georgia, serif');
  const lines = [
    'A little fox with a lantern is lost in a hedge maze at dusk.',
    'Find the golden key, gather ✨ fireflies, dodge the',
    'shadow wisp, and slip through the glowing EXIT GATE.',
    'Every garden is grown fresh from a seed — no two alike!',
  ];
  lines.forEach((line, i) => text(ctx, line, 458, 398 + i * 31, 20, '#eef1ff', 'center', 600));
  text(ctx, `Garden seed #${state.seed}   ·   Level ${state.level}   ·   ${state.maze.cols}×${state.maze.rows} maze`, 458, 538, 16, '#b9c4e8', 'center', 700);
  for (const b of buttonRects(state)) if (b.big) drawBigButton(ctx, b);
}

function drawWin(ctx, state) {
  panel(ctx, 128, 140, 660, 520, 'rgba(18,16,48,0.82)');
  text(ctx, '🎉', 458, 208, 58, INK, 'center');
  text(ctx, `Garden ${state.level} cleared!`, 458, 268, 46, GOLD, 'center', 900, 'Georgia, serif');
  // Stars.
  for (let i = 0; i < 3; i++) {
    const earned = i < state.stars;
    text(ctx, earned ? '★' : '☆', 398 + i * 60, 332, 54, earned ? GOLD : '#5a6390', 'center', 900);
  }
  const rows = [
    ['Time', formatTime(state.timeSec)],
    ['Steps', `${state.steps}  (shortest ${state.parSteps})`],
    ['✨  Fireflies', `${state.collected} / ${state.totalFireflies}`],
    ['Explored', `${Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100)}% of the garden`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 396 + i * 40;
    text(ctx, label, 268, y, 21, '#cdbcf0', 'left', 700);
    text(ctx, value, 648, y, 21, INK, 'right', 800);
  });
  for (const b of buttonRects(state)) if (b.big) drawBigButton(ctx, b);
}

function drawPaused(ctx, state) {
  ctx.fillStyle = 'rgba(10,10,32,0.55)';
  ctx.fillRect(MAIN.x, MAIN.y, MAIN.w, MAIN.h);
  panel(ctx, 258, 300, 400, 240, 'rgba(18,16,48,0.9)');
  text(ctx, '❚❚ Paused', 458, 362, 40, GOLD, 'center', 900, 'Georgia, serif');
  text(ctx, 'The fireflies are waiting…', 458, 406, 18, '#cdbcf0', 'center', 600);
  for (const b of buttonRects(state)) if (b.big) drawBigButton(ctx, b);
}

function drawToast(ctx, state) {
  if (!state.message || state.t > state.messageUntil) return;
  ctx.font = '800 21px system-ui, sans-serif';
  const w = ctx.measureText(state.message).width + 44;
  const x = MAIN.x + (MAIN.w - w) / 2;
  roundRect(ctx, x, 96, w, 46, 23);
  ctx.fillStyle = 'rgba(42,24,8,0.92)';
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, state.message, MAIN.x + MAIN.w / 2, 120, 21, GOLD, 'center', 800);
}

/** Draw one whole frame. */
export function drawGame(ctx, state) {
  const geo = mazeGeometry(state);
  drawBackground(ctx, state);
  drawStaticGarden(ctx, state, geo);
  drawTrail(ctx, state, geo);
  drawGate(ctx, state, geo);
  drawKeyAndFireflies(ctx, state, geo);
  for (const guardian of state.guardians) drawGuardian(ctx, state, geo, guardian);
  drawFog(ctx, state, geo);
  drawFox(ctx, state, geo);

  // Soft vignette.
  const v = ctx.createRadialGradient(640, 400, 420, 640, 400, 860);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(5,4,24,0.42)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  drawTopHud(ctx, state);
  drawMinimap(ctx, state);
  drawCompassAndGoal(ctx, state);
  drawControlsAndButtons(ctx, state);
  drawToast(ctx, state);
  if (state.mode === 'title') drawTitle(ctx, state);
  else if (state.mode === 'win') drawWin(ctx, state);
  else if (state.mode === 'paused') drawPaused(ctx, state);
}
