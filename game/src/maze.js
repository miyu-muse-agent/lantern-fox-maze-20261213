// maze.js — procedural hedge-maze generation and pathfinding.
// A maze is a grid of cells; each cell stores which of its four walls stand.
// Generation is a recursive backtracker (depth-first carving) plus a few
// extra loops knocked through, so the garden has shortcuts worth finding.

import { shuffled } from './rng.js';

export const DIRS = [
  { name: 'north', dx: 0, dy: -1, wall: 1, opposite: 4 },
  { name: 'east', dx: 1, dy: 0, wall: 2, opposite: 8 },
  { name: 'south', dx: 0, dy: 1, wall: 4, opposite: 1 },
  { name: 'west', dx: -1, dy: 0, wall: 8, opposite: 2 },
];

export const cellIndex = (maze, x, y) => y * maze.cols + x;
export const inBounds = (maze, x, y) => x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
export const hasWall = (maze, x, y, dir) => (maze.walls[cellIndex(maze, x, y)] & dir.wall) !== 0;

/** Neighbours of a cell that can be walked into (no wall between). */
export function openNeighbours(maze, x, y) {
  const out = [];
  for (const dir of DIRS) {
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inBounds(maze, nx, ny) && !hasWall(maze, x, y, dir)) out.push({ x: nx, y: ny, dir });
  }
  return out;
}

/** Grow a maze of cols x rows with the seeded rng. Always fully connected. */
export function generateMaze(cols, rows, rng) {
  const maze = { cols, rows, walls: new Uint8Array(cols * rows).fill(15) };
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: 0, y: 0 }];
  visited[0] = 1;
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const options = DIRS.filter((dir) => {
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      return inBounds(maze, nx, ny) && !visited[cellIndex(maze, nx, ny)];
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(rng() * options.length)];
    const nx = cell.x + dir.dx;
    const ny = cell.y + dir.dy;
    maze.walls[cellIndex(maze, cell.x, cell.y)] &= ~dir.wall;
    maze.walls[cellIndex(maze, nx, ny)] &= ~dir.opposite;
    visited[cellIndex(maze, nx, ny)] = 1;
    stack.push({ x: nx, y: ny });
  }
  // Knock through a few extra walls to make loops and shortcuts.
  const loops = Math.floor(cols * rows * 0.045);
  for (let i = 0; i < loops; i++) {
    const x = Math.floor(rng() * cols);
    const y = Math.floor(rng() * rows);
    const dir = DIRS[Math.floor(rng() * DIRS.length)];
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (!inBounds(maze, nx, ny)) continue;
    maze.walls[cellIndex(maze, x, y)] &= ~dir.wall;
    maze.walls[cellIndex(maze, nx, ny)] &= ~dir.opposite;
  }
  return maze;
}

/** Breadth-first distances from a cell to every reachable cell (-1 = none). */
export function bfsDistances(maze, start) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [start];
  dist[cellIndex(maze, start.x, start.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    const d = dist[cellIndex(maze, cell.x, cell.y)];
    for (const next of openNeighbours(maze, cell.x, cell.y)) {
      const i = cellIndex(maze, next.x, next.y);
      if (dist[i] === -1) {
        dist[i] = d + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

/** Shortest walkable path from start to goal (inclusive), or null. */
export function findPath(maze, start, goal) {
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [start];
  prev[cellIndex(maze, start.x, start.y)] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell.x === goal.x && cell.y === goal.y) break;
    for (const next of openNeighbours(maze, cell.x, cell.y)) {
      const i = cellIndex(maze, next.x, next.y);
      if (prev[i] === -2) {
        prev[i] = cellIndex(maze, cell.x, cell.y);
        queue.push(next);
      }
    }
  }
  const goalIndex = cellIndex(maze, goal.x, goal.y);
  if (prev[goalIndex] === -2) return null;
  const path = [];
  for (let i = goalIndex; i !== -1; i = prev[i]) {
    path.push({ x: i % maze.cols, y: Math.floor(i / maze.cols) });
  }
  return path.reverse();
}

/** Cells with only one opening — good hiding spots for keys and fireflies. */
export function deadEnds(maze) {
  const out = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (openNeighbours(maze, x, y).length === 1) out.push({ x, y });
    }
  }
  return out;
}

/**
 * Place a level's landmarks: start top-left, the gate at the farthest cell,
 * the golden key in a distant dead end, fireflies scattered in other corners.
 */
export function placeLandmarks(maze, rng, fireflyCount) {
  const start = { x: 0, y: 0 };
  const dist = bfsDistances(maze, start);
  let exit = start;
  let best = -1;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = dist[cellIndex(maze, x, y)];
      if (d > best) {
        best = d;
        exit = { x, y };
      }
    }
  }
  const ends = shuffled(rng, deadEnds(maze)).filter(
    (c) => !(c.x === start.x && c.y === start.y) && !(c.x === exit.x && c.y === exit.y),
  );
  ends.sort((a, b) => dist[cellIndex(maze, b.x, b.y)] - dist[cellIndex(maze, a.x, a.y)]);
  const key = ends.length > 0 ? ends[0] : { x: maze.cols - 1, y: 0 };
  const taken = new Set([start, exit, key].map((c) => cellIndex(maze, c.x, c.y)));
  const fireflies = [];
  for (const cell of shuffled(rng, ends.slice(1))) {
    if (fireflies.length >= fireflyCount) break;
    if (!taken.has(cellIndex(maze, cell.x, cell.y))) {
      fireflies.push({ x: cell.x, y: cell.y, taken: false });
      taken.add(cellIndex(maze, cell.x, cell.y));
    }
  }
  while (fireflies.length < fireflyCount) {
    const x = Math.floor(rng() * maze.cols);
    const y = Math.floor(rng() * maze.rows);
    if (!taken.has(cellIndex(maze, x, y)) && dist[cellIndex(maze, x, y)] > 4) {
      fireflies.push({ x, y, taken: false });
      taken.add(cellIndex(maze, x, y));
    }
  }
  return { start, exit, key, fireflies, solutionSteps: best };
}
