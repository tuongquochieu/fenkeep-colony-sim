// Fenkeep pathfinding: a small A* over the 24x15 tile grid. Keepers visibly
// walk where they are told — the dotted path the player sees is this exact
// route, so the search and the drawing never disagree.

import { CONFIG } from './worldSeed.js';
import { inMap, tileIndex, isWalkable, walkSpeedAt } from './settlementMap.js';

function heuristic(x, y, tx, ty) {
  return Math.abs(x - tx) + Math.abs(y - ty);
}

export function findPath(map, sx, sy, tx, ty) {
  if (!inMap(tx, ty)) return null;
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  const W = CONFIG.mapW;
  const open = [{ x: sx, y: sy, g: 0, f: heuristic(sx, sy, tx, ty) }];
  const cameFrom = new Map();
  const gScore = new Map([[tileIndex(sx, sy), 0]]);
  const closed = new Set();

  while (open.length > 0) {
    let bestI = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestI].f) bestI = i;
    }
    const cur = open.splice(bestI, 1)[0];
    const ci = tileIndex(cur.x, cur.y);
    if (closed.has(ci)) continue;
    closed.add(ci);
    if (cur.x === tx && cur.y === ty) {
      const path = [{ x: tx, y: ty }];
      let k = ci;
      while (cameFrom.has(k)) {
        k = cameFrom.get(k);
        path.push({ x: k % W, y: Math.floor(k / W) });
      }
      return path.reverse();
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inMap(nx, ny)) continue;
      const isTarget = nx === tx && ny === ty;
      if (!isTarget && !isWalkable(map, nx, ny)) continue;
      if (isTarget && !isWalkable(map, nx, ny)) {
        // Target itself may be a work tile beside water; allow ending on it
        // only when it is not water.
        const t = map.tiles[tileIndex(nx, ny)];
        if (!t || t.kind === 'water') continue;
      }
      const stepCost = 1 / Math.max(0.2, walkSpeedAt(map, nx, ny));
      const g = cur.g + stepCost;
      const ni = tileIndex(nx, ny);
      if (g < (gScore.get(ni) ?? Infinity)) {
        gScore.set(ni, g);
        cameFrom.set(ni, ci);
        open.push({ x: nx, y: ny, g, f: g + heuristic(nx, ny, tx, ty) });
      }
    }
  }
  return null;
}

// Path to the best reachable tile adjacent to (tx,ty) — used for fishing
// spots and building doors, where the keeper works from the bank.
export function findPathBeside(map, sx, sy, tx, ty) {
  let best = null;
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (!inMap(nx, ny) || !isWalkable(map, nx, ny)) continue;
    const p = findPath(map, sx, sy, nx, ny);
    if (p && (!best || p.length < best.length)) best = p;
  }
  return best;
}
