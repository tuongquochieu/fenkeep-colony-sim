// Fenkeep settlement map: the marsh itself. A 24x15 tile fen with authored
// anchors (hamlet plateau west, peat bogs east, water channels south and
// west) and seeded jitter, so every seed is the same readable place with
// different tufts. Ground tiles carry an elevation 0..2; the waterline
// floods whatever falls below it.

import { CONFIG } from './worldSeed.js';

export const TILE = {
  WATER: 'water',
  REED: 'reed',
  PEAT: 'peat',
  GROUND: 'ground',
};

export function tileIndex(x, y) {
  return y * CONFIG.mapW + x;
}

export function inMap(x, y) {
  return x >= 0 && y >= 0 && x < CONFIG.mapW && y < CONFIG.mapH;
}

export function tileAt(map, x, y) {
  if (!inMap(x, y)) return null;
  return map.tiles[tileIndex(x, y)];
}

// Elevation bands: the hamlet plateau is high (2), a mid ring is 1, the
// eastern shore and southern bank are low (0) — the first plots the water
// takes. Contour shading in the atlas makes the bands readable.
function baseElevation(x, y) {
  if (x >= 4 && x <= 12 && y >= 2 && y <= 10) return 2;
  if (x >= 3 && x <= 14 && y >= 1 && y <= 11) return 1;
  return 0;
}

export function createMap(rng) {
  const tiles = [];
  for (let y = 0; y < CONFIG.mapH; y++) {
    for (let x = 0; x < CONFIG.mapW; x++) {
      tiles.push({
        x, y,
        kind: TILE.GROUND,
        elevation: baseElevation(x, y),
        deco: rng.int(0, 5),
        tuftSeed: rng.next(),
        stock: 0,
        buildingId: null,
        siteId: null,
        designated: null,
      });
    }
  }
  const map = { tiles, waterLevel: 0 };

  const set = (x, y, kind, stock = 0) => {
    const t = tileAt(map, x, y);
    if (t) { t.kind = kind; t.stock = stock; }
  };

  // South channel: rows 12..14 water with a wavy north bank.
  for (let x = 0; x < CONFIG.mapW; x++) {
    const bank = 12 + (Math.sin(x * 0.7) > 0.35 ? 1 : 0);
    for (let y = bank; y < CONFIG.mapH; y++) set(x, y, TILE.WATER);
  }
  // West pool.
  for (let y = 4; y <= 9; y++) {
    for (let x = 0; x <= 2; x++) set(x, y, TILE.WATER);
    if (y >= 5 && y <= 8) set(3, y, TILE.WATER);
  }
  // A narrow channel from the pool toward the hamlet's south edge.
  set(4, 10, TILE.WATER); set(5, 11, TILE.WATER); set(6, 11, TILE.WATER);

  // Reed beds in the shallows: ground tiles touching water become reed beds
  // with a harvestable stock, mostly along the south bank and the west pool.
  for (const t of tiles) {
    if (t.kind !== TILE.GROUND) continue;
    const touchesWater = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const n = tileAt(map, t.x + dx, t.y + dy);
      return n && n.kind === TILE.WATER;
    });
    if (touchesWater && t.elevation === 0 && rng.chance(0.72)) {
      t.kind = TILE.REED;
      t.stock = rng.int(4, 7);
    }
  }
  // Guarantee working reed beds near the hamlet's south shore.
  for (const [x, y] of [[5, 11], [9, 11], [3, 10]]) {
    const t = tileAt(map, x, y);
    if (t && t.kind === TILE.GROUND) { t.kind = TILE.REED; t.stock = 6; }
  }

  // Peat bogs: north-east patch and an eastern patch on the low shore.
  const bog = (cx, cy, r) => {
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        const t = tileAt(map, x, y);
        if (!t || t.kind !== TILE.GROUND) continue;
        if (Math.abs(x - cx) + Math.abs(y - cy) <= r + (rng.chance(0.4) ? 1 : 0)) {
          t.kind = TILE.PEAT;
          t.stock = rng.int(6, 10);
        }
      }
    }
  };
  bog(20, 2, 2);
  bog(21, 8, 2);
  bog(17, 12, 1);

  // Fishing spots: water tiles next to walkable ground.
  map.fishingSpots = tiles
    .filter((t) => t.kind === TILE.WATER)
    .filter((t) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const n = tileAt(map, t.x + dx, t.y + dy);
      return n && n.kind !== TILE.WATER;
    }))
    .map((t) => ({ x: t.x, y: t.y }));

  return map;
}

export function isFlooded(map, tile) {
  // Water laps one band below the building-danger line: at +2 the low
  // shore (elevation 0) is awash, at +3 the mid ring, at +4 the plateau.
  return tile.kind === TILE.GROUND && tile.elevation < map.waterLevel - 1;
}

export function isWalkable(map, x, y, ignoreBuildingId = null) {
  const t = tileAt(map, x, y);
  if (!t) return false;
  if (t.kind === TILE.WATER) return false;
  if (t.buildingId !== null && t.buildingId !== ignoreBuildingId) return false;
  return true;
}

export function walkSpeedAt(map, x, y) {
  const t = tileAt(map, x, y);
  if (!t) return 0;
  if (isFlooded(map, t)) return CONFIG.wadeSpeed;
  if (t.kind === TILE.REED || t.kind === TILE.PEAT) return CONFIG.keeperSpeed * 0.72;
  return CONFIG.keeperSpeed;
}

// A buildable plot: dry ground, no building, no site.
export function canBuildAt(map, x, y, w = 2, h = 2) {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const t = tileAt(map, x + dx, y + dy);
      if (!t || t.kind !== TILE.GROUND) return false;
      if (isFlooded(map, t)) return false;
      if (t.buildingId !== null || t.siteId !== null) return false;
    }
  }
  return true;
}

export function plotElevation(map, x, y, w = 2, h = 2) {
  let min = 99;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const t = tileAt(map, x + dx, y + dy);
      if (t) min = Math.min(min, t.elevation);
    }
  }
  return min === 99 ? 0 : min;
}

// The nearest walkable tile beside a footprint, where a keeper stands to work.
export function doorTile(map, x, y, w = 2, h = 2) {
  const candidates = [];
  for (let dx = 0; dx < w; dx++) candidates.push([x + dx, y + h], [x + dx, y - 1]);
  for (let dy = 0; dy < h; dy++) candidates.push([x - 1, y + dy], [x + w, y + dy]);
  for (const [cx, cy] of candidates) {
    if (isWalkable(map, cx, cy)) return { x: cx, y: cy };
  }
  return null;
}
