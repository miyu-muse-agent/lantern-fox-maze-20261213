// main.js — Lantern Fox: game state, movement, levels, win/lose flow.
// A fox with a lantern explores a procedurally grown hedge maze at dusk:
// find the golden key, gather fireflies, dodge the shadow wisp, and reach
// the glowing exit gate. Every level is seeded, so gardens are reproducible.

import { makeRng } from './rng.js';
import { DIRS, bfsDistances, cellIndex, findPath, generateMaze, hasWall, openNeighbours, placeLandmarks } from './maze.js';
import { drawGame, mazeGeometry, buttonRects } from './render.js';
import { attachInput } from './input.js';
import * as sound from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const baseSeed = Number(params.get('seed')) || Math.floor(Math.random() * 90000) + 1000;

const PLAYER_SPEED = 5.4; // cells per second
const WISP_SPEED = 2.35;
const EXPLORE_RADIUS = 2.7;
const VISIBLE_RADIUS = 2.15;

const state = {
  mode: 'title',
  level: 1,
  seed: baseSeed,
  maze: null,
  start: { x: 0, y: 0 },
  exit: { x: 0, y: 0 },
  keyCell: { x: 0, y: 0 },
  hasKey: false,
  fireflies: [],
  totalFireflies: 0,
  collected: 0,
  player: { cell: { x: 0, y: 0 }, px: 0, py: 0, facing: 'east', moving: false, target: null },
  guardians: [],
  explored: new Set(),
  visited: new Set(),
  visible: new Set(),
  timeSec: 0,
  steps: 0,
  parSteps: 0,
  goalDist: 0,
  stars: 0,
  message: '',
  messageUntil: 0,
  t: 0,
  muted: false,
};

let heldDirection = null;
let walkQueue = [];
let bumpCooldownUntil = 0;
let wispGraceUntil = 0;

/** Level shape: the garden grows a little every level. */
function levelShape(level) {
  return {
    cols: Math.min(25, 13 + level * 2),
    rows: Math.min(17, 9 + Math.ceil((level + 1) / 2) * 2),
    fireflies: 6 + level * 2,
    wisps: level >= 4 ? 2 : level >= 2 ? 1 : 0,
  };
}

/** Grow a fresh garden for a level and reset the run counters. */
function setupLevel(level) {
  const shape = levelShape(level);
  const rng = makeRng(baseSeed + level * 1013904223);
  state.level = level;
  state.seed = baseSeed + level * 101;
  state.maze = generateMaze(shape.cols, shape.rows, rng);
  const placed = placeLandmarks(state.maze, rng, shape.fireflies);
  state.start = placed.start;
  state.exit = placed.exit;
  state.keyCell = placed.key;
  state.fireflies = placed.fireflies;
  state.totalFireflies = placed.fireflies.length;
  state.collected = 0;
  state.hasKey = false;
  state.timeSec = 0;
  state.steps = 0;
  state.stars = 0;
  state.message = '';
  state.player = {
    cell: { ...state.start }, px: state.start.x, py: state.start.y,
    facing: 'east', moving: false, target: null,
  };
  walkQueue = [];
  state.explored = new Set();
  state.visited = new Set([cellIndex(state.maze, state.start.x, state.start.y)]);
  revealAround(state.start);
  state.parSteps =
    (findPath(state.maze, state.start, state.keyCell)?.length ?? 1) - 1 +
    ((findPath(state.maze, state.keyCell, state.exit)?.length ?? 1) - 1);
  state.guardians = spawnWisps(shape.wisps, rng);
  updateGoalDistance();
}

/** Shadow wisps start far from the fox, away from key and gate. */
function spawnWisps(count, rng) {
  const dist = bfsDistances(state.maze, state.start);
  const far = [];
  for (let y = 0; y < state.maze.rows; y++) {
    for (let x = 0; x < state.maze.cols; x++) {
      const d = dist[cellIndex(state.maze, x, y)];
      const isLandmark =
        (x === state.exit.x && y === state.exit.y) || (x === state.keyCell.x && y === state.keyCell.y);
      if (d > state.parSteps * 0.45 && !isLandmark) far.push({ x, y });
    }
  }
  const wisps = [];
  for (let i = 0; i < count && far.length > 0; i++) {
    const cell = far.splice(Math.floor(rng() * far.length), 1)[0];
    wisps.push({
      cell: { ...cell }, spawn: { ...cell }, px: cell.x, py: cell.y,
      target: null, previous: null, phase: i * 2.3,
    });
  }
  return wisps;
}

/** Lantern light: mark cells around a position explored / currently visible. */
function revealAround(cell) {
  state.visible = new Set();
  const r = Math.ceil(EXPLORE_RADIUS);
  for (let y = cell.y - r; y <= cell.y + r; y++) {
    for (let x = cell.x - r; x <= cell.x + r; x++) {
      if (x < 0 || y < 0 || x >= state.maze.cols || y >= state.maze.rows) continue;
      const d = Math.hypot(x - cell.x, y - cell.y);
      const i = cellIndex(state.maze, x, y);
      if (d <= EXPLORE_RADIUS) state.explored.add(i);
      if (d <= VISIBLE_RADIUS) state.visible.add(i);
    }
  }
}

function updateGoalDistance() {
  const goal = state.hasKey ? state.exit : state.keyCell;
  const dist = bfsDistances(state.maze, state.player.cell);
  state.goalDist = Math.max(0, dist[cellIndex(state.maze, goal.x, goal.y)]);
}

function showMessage(message, seconds = 2.6) {
  state.message = message;
  state.messageUntil = state.t + seconds;
}

/** Try to step the fox one cell in a direction. Returns true if it set off. */
function tryStep(directionName) {
  const dir = DIRS.find((d) => d.name === directionName);
  if (!dir) return false;
  state.player.facing = directionName === 'west' ? 'west' : directionName === 'east' ? 'east' : state.player.facing;
  if (hasWall(state.maze, state.player.cell.x, state.player.cell.y, dir)) {
    if (state.t > bumpCooldownUntil) {
      sound.playBump();
      bumpCooldownUntil = state.t + 0.35;
    }
    return false;
  }
  state.player.target = { x: state.player.cell.x + dir.dx, y: state.player.cell.y + dir.dy };
  state.player.moving = true;
  return true;
}

/** The fox arrived on a new cell: count it, reveal, collect, check the gate. */
function arriveOnCell() {
  const cell = state.player.cell;
  state.steps++;
  state.visited.add(cellIndex(state.maze, cell.x, cell.y));
  revealAround(cell);
  sound.playStep();

  for (const fly of state.fireflies) {
    if (!fly.taken && fly.x === cell.x && fly.y === cell.y) {
      fly.taken = true;
      state.collected++;
      sound.playFirefly();
      showMessage(`✨ Firefly gathered!  ${state.collected}/${state.totalFireflies}`);
    }
  }
  if (!state.hasKey && cell.x === state.keyCell.x && cell.y === state.keyCell.y) {
    state.hasKey = true;
    sound.playKey();
    showMessage('★ Golden key found — now to the EXIT GATE!', 3.4);
  }
  if (cell.x === state.exit.x && cell.y === state.exit.y) {
    if (state.hasKey) {
      winLevel();
      return;
    }
    showMessage('Locked! Find the golden key first!', 3);
  }
  updateGoalDistance();
}

function winLevel() {
  state.mode = 'win';
  state.stars = 1;
  if (state.collected >= Math.ceil(state.totalFireflies * 0.4)) state.stars++;
  if (state.steps <= state.parSteps * 2.2) state.stars++;
  sound.playWin();
}

/** A wisp caught the fox: back to the garden entrance, +10 seconds. */
function wispCaughtFox(wisp) {
  sound.playGuardian();
  state.timeSec += 10;
  state.player.cell = { ...state.start };
  state.player.px = state.start.x;
  state.player.py = state.start.y;
  state.player.target = null;
  state.player.moving = false;
  walkQueue = [];
  wisp.cell = { ...wisp.spawn };
  wisp.px = wisp.spawn.x;
  wisp.py = wisp.spawn.y;
  wisp.target = null;
  wispGraceUntil = state.t + 2.5;
  revealAround(state.start);
  updateGoalDistance();
  showMessage('The shadow wisp caught you! Back to the entrance (+10s)', 3.4);
}

/** Move a character (fox or wisp) smoothly toward its target cell. */
function glide(character, speed, dt) {
  if (!character.target) return false;
  const dx = character.target.x - character.px;
  const dy = character.target.y - character.py;
  const distance = Math.hypot(dx, dy);
  const step = speed * dt;
  if (distance <= step) {
    character.px = character.target.x;
    character.py = character.target.y;
    character.cell = { ...character.target };
    character.target = null;
    return true;
  }
  character.px += (dx / distance) * step;
  character.py += (dy / distance) * step;
  return false;
}

/** Wisp brain: drift, but lean toward the fox when it is near. */
function chooseWispStep(wisp) {
  const options = openNeighbours(state.maze, wisp.cell.x, wisp.cell.y).filter(
    (n) => !(wisp.previous && n.x === wisp.previous.x && n.y === wisp.previous.y),
  );
  const choices = options.length > 0 ? options : openNeighbours(state.maze, wisp.cell.x, wisp.cell.y);
  if (choices.length === 0) return;
  const foxDist = Math.hypot(state.player.px - wisp.px, state.player.py - wisp.py);
  let next;
  if (foxDist < 6.5 && Math.random() < 0.68) {
    next = choices.reduce((best, n) =>
      Math.hypot(state.player.px - n.x, state.player.py - n.y) <
      Math.hypot(state.player.px - best.x, state.player.py - best.y) ? n : best,
    );
  } else {
    next = choices[Math.floor(Math.random() * choices.length)];
  }
  wisp.previous = { ...wisp.cell };
  wisp.target = { x: next.x, y: next.y };
}

function update(dt) {
  if (state.mode !== 'playing') return;
  state.timeSec += dt;

  // Fox: follow the click-path first, else the held key.
  if (!state.player.target) {
    if (walkQueue.length > 0) {
      const next = walkQueue[0];
      const dir = DIRS.find(
        (d) => state.player.cell.x + d.dx === next.x && state.player.cell.y + d.dy === next.y,
      );
      if (dir && tryStep(dir.name)) walkQueue.shift();
      else walkQueue = [];
    } else if (heldDirection) {
      tryStep(heldDirection);
    }
  }
  state.player.moving = Boolean(state.player.target);
  if (glide(state.player, PLAYER_SPEED, dt)) arriveOnCell();

  // Wisps wander and hunt.
  for (const wisp of state.guardians) {
    if (!wisp.target) chooseWispStep(wisp);
    glide(wisp, WISP_SPEED, dt);
    const caught =
      state.t > wispGraceUntil &&
      Math.hypot(state.player.px - wisp.px, state.player.py - wisp.py) < 0.45;
    if (caught && state.mode === 'playing') wispCaughtFox(wisp);
  }
}

// ---------- actions ----------

function startPlaying() {
  sound.unlockAudio();
  sound.playClick();
  state.mode = 'playing';
  showMessage(state.level === 1 ? 'Find the golden key!' : `🌿 Garden ${state.level} — find the key!`, 3);
}

function handleAction(action) {
  sound.unlockAudio();
  if (action === 'mute') {
    state.muted = !state.muted;
    sound.setMuted(state.muted);
  } else if (action === 'pause') {
    if (state.mode === 'playing') state.mode = 'paused';
    else if (state.mode === 'paused') state.mode = 'playing';
  } else if (action === 'restart') {
    setupLevel(state.level);
    state.mode = 'playing';
    showMessage('↺ A fresh try — find the golden key!', 2.6);
  } else if (action === 'confirm') {
    if (state.mode === 'title') startPlaying();
    else if (state.mode === 'win') {
      setupLevel(state.level + 1);
      startPlaying();
    } else if (state.mode === 'paused') state.mode = 'playing';
  }
}

function handleClick(x, y) {
  sound.unlockAudio();
  for (const b of buttonRects(state)) {
    if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
    if (b.id === 'play') startPlaying();
    else if (b.id === 'next') {
      setupLevel(state.level + 1);
      startPlaying();
    } else if (b.id === 'resume' || b.id === 'pause') handleAction('pause');
    else if (b.id === 'restart') handleAction('restart');
    else if (b.id === 'mute') handleAction('mute');
    return;
  }
  // Click a garden path and the fox pathfinds there.
  if (state.mode !== 'playing') return;
  const geo = mazeGeometry(state);
  const cellX = Math.floor((x - geo.ox) / geo.tile);
  const cellY = Math.floor((y - geo.oy) / geo.tile);
  if (cellX < 0 || cellY < 0 || cellX >= state.maze.cols || cellY >= state.maze.rows) return;
  const path = findPath(state.maze, state.player.cell, { x: cellX, y: cellY });
  if (path && path.length > 1) walkQueue = path.slice(1);
}

// ---------- screenshot states (?shot=cover|play|map|end&seed=N) ----------
// Each state is produced by really walking the fox along the solution path
// (start → key → gate) partway, collecting what it passes, so the HUD,
// minimap fog and counters are exactly what real play would show.

function simulateWalk(fraction, collectRadius, afterKeyFraction = null) {
  const toKey = findPath(state.maze, state.start, state.keyCell) ?? [state.start];
  const toGate = findPath(state.maze, state.keyCell, state.exit) ?? [state.exit];
  const solution = [...toKey, ...toGate.slice(1)];
  const walked = afterKeyFraction === null
    ? Math.max(1, Math.min(solution.length - 1, Math.round((solution.length - 1) * fraction)))
    : (toKey.length - 1) + Math.round((toGate.length - 1) * afterKeyFraction);
  const path = solution.slice(0, walked + 1);

  state.explored = new Set();
  state.visited = new Set();
  for (const cell of path) {
    state.visited.add(cellIndex(state.maze, cell.x, cell.y));
    const keepVisible = state.visible;
    revealAround(cell);
    state.visible = keepVisible;
  }
  const here = path[path.length - 1];
  state.player.cell = { ...here };
  state.player.px = here.x;
  state.player.py = here.y;
  state.player.facing = 'east';
  revealAround(here);
  state.hasKey = walked >= toKey.length - 1;

  // Fireflies near the walked path were gathered on little detours.
  let detours = 0;
  for (const fly of state.fireflies) {
    const near = path.some((c) => Math.hypot(c.x - fly.x, c.y - fly.y) <= collectRadius);
    if (near && !fly.taken) {
      fly.taken = true;
      state.collected++;
      if (!path.some((c) => c.x === fly.x && c.y === fly.y)) detours += 2;
    }
  }
  state.steps = walked + detours;
  state.timeSec = state.steps * 0.92 + 5;
  updateGoalDistance();
}

function placeWispForShot() {
  // Park the wisp a few cells from the fox so it reads in the screenshot.
  const dist = bfsDistances(state.maze, state.player.cell);
  let best = null;
  for (let y = 0; y < state.maze.rows; y++) {
    for (let x = 0; x < state.maze.cols; x++) {
      const d = dist[cellIndex(state.maze, x, y)];
      if (d >= 4 && d <= 6 && state.explored.has(cellIndex(state.maze, x, y))) {
        if (!best || d < best.d) best = { x, y, d };
      }
    }
  }
  if (best && state.guardians.length > 0) {
    const wisp = state.guardians[0];
    wisp.cell = { x: best.x, y: best.y };
    wisp.px = best.x;
    wisp.py = best.y;
    wisp.target = null;
  }
}

function setupShot(shot) {
  if (shot === 'cover') {
    setupLevel(1);
    simulateWalk(0.34, 1);
    state.mode = 'title';
    state.t = 2.4;
  } else if (shot === 'play') {
    setupLevel(2);
    simulateWalk(0.4, 1);
    placeWispForShot();
    state.mode = 'playing';
    state.t = 5.1;
    showMessage(`✨ Firefly gathered!  ${state.collected}/${state.totalFireflies}`, 999);
  } else if (shot === 'map') {
    setupLevel(3);
    simulateWalk(0, 1, 0.55);
    placeWispForShot();
    state.mode = 'playing';
    state.t = 8.3;
    showMessage('★ Key found — follow the compass to the gate!', 999);
  } else if (shot === 'end') {
    setupLevel(2);
    simulateWalk(1, 2);
    state.player.cell = { ...state.exit };
    state.player.px = state.exit.x;
    state.player.py = state.exit.y;
    revealAround(state.exit);
    winLevel();
    state.t = 3.7;
  }
}

// ---------- boot ----------

if (shotMode) {
  setupShot(shotMode);
} else {
  setupLevel(1);
  state.mode = 'title';
}

attachInput(canvas, {
  onDirection: (dir) => {
    heldDirection = dir;
    if (dir) walkQueue = [];
    sound.unlockAudio();
  },
  onAction: handleAction,
  onClick: handleClick,
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotMode) {
    state.t += dt;
    update(dt);
  }
  drawGame(ctx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
