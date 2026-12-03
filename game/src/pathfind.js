// Fenkeep — finding the dry way across a wet map.
//
// A* over the tile grid with terrain-priced steps: boardwalk and high
// ground cost their face value, reed and peat beds cost more because
// boots sink, and flooded ground costs most of all — keepers still
// wade when they must, but the path prefers not to. findPathBeside
// answers the fisher's version of the question: the cheapest dry tile
// next to a target that cannot be stood on.

import { CONFIG } from './worldSeed.js';
import { inMap, tileIndex, isWalkable, walkSpeedAt } from './settlementMap.js';

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function stepCost(map, x, y) {
  const speed = walkSpeedAt(map, x, y);
  if (!speed) return Infinity;
  return CONFIG.keeperSpeed / speed;
}

function heuristic(x, y, tx, ty) {
  return Math.abs(x - tx) + Math.abs(y - ty);
}

export function findPath(map, sx, sy, tx, ty) {
  if (!inMap(tx, ty) || !inMap(sx, sy)) return null;
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  if (!isWalkable(map, tx, ty)) return null;

  const startKey = tileIndex(sx, sy);
  const goalKey = tileIndex(tx, ty);
  const cameFrom = new Map();
  const costSoFar = new Map([[startKey, 0]]);
  const frontier = [{ x: sx, y: sy, f: heuristic(sx, sy, tx, ty) }];
  const settled = new Set();

  while (frontier.length > 0) {
    let bestI = 0;
    for (let i = 1; i < frontier.length; i++) {
      if (frontier[i].f < frontier[bestI].f) bestI = i;
    }
    const cur = frontier.splice(bestI, 1)[0];
    const curKey = tileIndex(cur.x, cur.y);
    if (settled.has(curKey)) continue;
    settled.add(curKey);

    if (curKey === goalKey) {
      const path = [];
      let key = curKey;
      while (key !== undefined) {
        path.push({ x: key % CONFIG.mapW, y: Math.floor(key / CONFIG.mapW) });
        key = cameFrom.get(key);
      }
      path.reverse();
      return path;
    }

    const baseCost = costSoFar.get(curKey) ?? Infinity;
    for (const [dx, dy] of STEPS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inMap(nx, ny) || !isWalkable(map, nx, ny)) continue;
      const nKey = tileIndex(nx, ny);
      if (settled.has(nKey)) continue;
      const nextCost = baseCost + stepCost(map, nx, ny);
      if (nextCost < (costSoFar.get(nKey) ?? Infinity)) {
        costSoFar.set(nKey, nextCost);
        cameFrom.set(nKey, curKey);
        frontier.push({ x: nx, y: ny, f: nextCost + heuristic(nx, ny, tx, ty) });
      }
    }
  }
  return null;
}

export function findPathBeside(map, sx, sy, tx, ty) {
  let best = null;
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (!inMap(nx, ny) || !isWalkable(map, nx, ny)) continue;
    const path = findPath(map, sx, sy, nx, ny);
    if (path && (!best || path.length < best.length)) best = path;
  }
  return best;
}
