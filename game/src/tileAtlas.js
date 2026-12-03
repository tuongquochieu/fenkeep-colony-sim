// Fenkeep — the tile atlas: every sprite drawn from flat rects in code.
//
// Marsh tiles with contour bands, six buildings whose purpose reads by
// silhouette alone, keepers with tunics and carry icons. Deterioration is
// drawn, not just labelled: a plot the next Wetmoon will sag gets a dark
// water-stain creeping up its stilts, and a sagging building sits lower,
// leans, and cracks before it goes under. No image files anywhere.

import { PALETTE } from './worldSeed.js';
import { TILE, isFlooded, floodsNextRise } from './settlementMap.js';

const INK = PALETTE.ink;

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function outline(ctx, x, y, w, h) {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

export function drawTile(ctx, map, tile, px, py, animT) {
  const { kind } = tile;
  if (kind === TILE.WATER) {
    rect(ctx, px, py, 16, 16, PALETTE.water);
    const ph = (animT * 0.7 + tile.tuftSeed * 6.28) % 6.28;
    const off = Math.sin(ph) > 0 ? 1 : 0;
    rect(ctx, px + 2 + off, py + 4, 5, 1, PALETTE.waterLight);
    rect(ctx, px + 9 - off, py + 10, 4, 1, PALETTE.waterLight);
    if (tile.tuftSeed > 0.7) rect(ctx, px + 6, py + 13, 3, 1, PALETTE.waterFoam);
    return;
  }

  if (kind === TILE.REED) {
    rect(ctx, px, py, 16, 16, PALETTE.waterLight);
    rect(ctx, px, py + 12, 16, 4, PALETTE.water);
    const sway = Math.sin(animT * 1.6 + tile.tuftSeed * 9) > 0.4 ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      const sx = px + 2 + i * 4;
      rect(ctx, sx, py + 3 + (i % 2), 1, 10, PALETTE.reedDark);
      rect(ctx, sx + sway, py + 2 + (i % 2), 2, 2, PALETTE.reedGold);
    }
    if (tile.stock <= 2) {
      rect(ctx, px + 5, py + 7, 6, 1, PALETTE.waterFoam);
    }
    return;
  }

  if (kind === TILE.PEAT) {
    rect(ctx, px, py, 16, 16, PALETTE.peat);
    rect(ctx, px + 1, py + 2, 6, 3, PALETTE.peatLight);
    rect(ctx, px + 9, py + 8, 5, 3, PALETTE.peatLight);
    rect(ctx, px + 3, py + 11, 4, 2, '#0f0b08');
    if (tile.stock > 0) {
      rect(ctx, px + 11, py + 2, 3, 3, '#241a12');
      outline(ctx, px + 11, py + 2, 3, 3);
    }
    return;
  }

  // Ground, banded by elevation so the safe plots read at a glance.
  const base = tile.elevation >= 2 ? PALETTE.groundHigh
    : tile.elevation === 1 ? PALETTE.groundMid : PALETTE.groundLow;
  rect(ctx, px, py, 16, 16, base);
  if (tile.walkway) {
    rect(ctx, px, py + 3, 16, 10, PALETTE.timber);
    rect(ctx, px, py + 3, 16, 1, PALETTE.timberDark);
    rect(ctx, px, py + 12, 16, 1, PALETTE.timberDark);
    for (let i = 0; i < 4; i++) rect(ctx, px + 2 + i * 4, py + 4, 1, 8, PALETTE.timberDark);
  } else {
    const s = tile.tuftSeed;
    if (s > 0.25) {
      const gx = px + 2 + Math.floor(s * 10);
      rect(ctx, gx, py + 9, 1, 4, PALETTE.reedDark);
      rect(ctx, gx + 2, py + 10, 1, 3, PALETTE.reedDark);
    }
    if (s > 0.6) rect(ctx, px + 10, py + 4, 3, 2, PALETTE.mud);
    if (tile.elevation === 0) rect(ctx, px + 1, py + 13, 5, 1, PALETTE.waterLight);
  }
  if (isFlooded(map, tile)) {
    ctx.fillStyle = 'rgba(22,50,70,0.72)';
    ctx.fillRect(px, py, 16, 16);
    rect(ctx, px + 2, py + 5, 5, 1, PALETTE.waterFoam);
    rect(ctx, px + 9, py + 11, 4, 1, PALETTE.waterFoam);
  } else if (floodsNextRise(map, tile) && tile.buildingId === null) {
    // The next Wetmoon takes this ground: a damp warning tint along its
    // south edge, so the coming shoreline is visible before it arrives.
    ctx.fillStyle = 'rgba(22,50,70,0.30)';
    ctx.fillRect(px, py + 11, 16, 5);
    rect(ctx, px + 3, py + 12, 4, 1, PALETTE.waterFoam);
  }
}

function smokePuff(ctx, x, y, r, alpha) {
  ctx.fillStyle = `rgba(231,220,198,${alpha})`;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawHearth(ctx, x, y, b, animT) {
  rect(ctx, x + 2, y + 6, 28, 24, PALETTE.timberDark);
  rect(ctx, x + 3, y + 7, 26, 22, PALETTE.timber);
  rect(ctx, x + 1, y + 2, 30, 9, '#4a3421');
  rect(ctx, x + 1, y + 2, 30, 2, '#65482c');
  rect(ctx, x + 14, y + 0, 4, 5, '#33241a');
  if (b.lit) {
    const rise = (animT * 6) % 9;
    smokePuff(ctx, x + 16, y - 2 - rise, 2.4, 0.75 - rise * 0.06);
    smokePuff(ctx, x + 17, y - 6 - rise, 3.2, 0.5 - rise * 0.04);
  }
  // The fire window: a bright diamond when the hearth burns.
  const cx = x + 16;
  const cy = y + 20;
  ctx.fillStyle = b.lit ? PALETTE.lanternBright : '#3a2c20';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 6.5); ctx.lineTo(cx + 6.5, cy); ctx.lineTo(cx, cy + 6.5); ctx.lineTo(cx - 6.5, cy);
  ctx.closePath(); ctx.fill();
  if (b.lit) {
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 3.5); ctx.lineTo(cx + 3.5, cy); ctx.lineTo(cx, cy + 3.5); ctx.lineTo(cx - 3.5, cy);
    ctx.closePath(); ctx.fill();
  }
  rect(ctx, x + 6, y + 22, 5, 8, PALETTE.timberDark);
  rect(ctx, x + 22, y + 22, 5, 8, PALETTE.timberDark);
  outline(ctx, x + 2, y + 6, 28, 24);
}

function drawLantern(ctx, x, y, b, animT) {
  rect(ctx, x + 7, y + 6, 2, 9, PALETTE.timberDark);
  rect(ctx, x + 4, y + 14, 8, 2, PALETTE.timberDark);
  if (b.lit) {
    const flicker = Math.sin(animT * 9 + x) > 0.3 ? 1 : 0;
    rect(ctx, x + 5, y + 1, 6, 6, PALETTE.lanternBright);
    rect(ctx, x + 6, y + 2, 4, 4, '#ffd98a');
    if (flicker) rect(ctx, x + 7, y + 3, 2, 2, '#fff3c4');
  } else {
    rect(ctx, x + 5, y + 1, 6, 6, '#4a4038');
    rect(ctx, x + 6, y + 2, 4, 4, '#2c2620');
  }
  outline(ctx, x + 5, y + 1, 6, 6);
}

function drawSmokehouse(ctx, x, y, b, animT) {
  rect(ctx, x + 2, y + 8, 28, 22, '#6e4630');
  rect(ctx, x + 0, y + 3, 32, 8, '#8a3b2a');
  rect(ctx, x + 0, y + 3, 32, 2, '#a34f38');
  for (let i = 0; i < 4; i++) rect(ctx, x + 4 + i * 8, y + 4, 2, 6, '#7a3324');
  if (b.cycleActive) {
    const rise = (animT * 5) % 8;
    smokePuff(ctx, x + 9, y + 1 - rise, 2.2, 0.7 - rise * 0.06);
    smokePuff(ctx, x + 23, y + 0 - rise, 2.8, 0.55 - rise * 0.05);
  }
  // Hanging fish: the silhouette that says what this building is for.
  for (let i = 0; i < 3; i++) {
    const fx = x + 6 + i * 7;
    rect(ctx, fx, y + 16, 1, 3, PALETTE.ink);
    rect(ctx, fx - 1, y + 19, 3, 4, '#9fc3d4');
    rect(ctx, fx + 2, y + 20, 2, 2, '#9fc3d4');
  }
  rect(ctx, x + 24, y + 20, 5, 10, PALETTE.timberDark);
  outline(ctx, x + 2, y + 8, 28, 22);
}

function drawCot(ctx, x, y, b, animT) {
  // Stilts first: tall legs read as "this one survives the water".
  for (const [lx, ly] of [[3, 22], [26, 22], [3, 27], [26, 27]]) {
    rect(ctx, x + lx, y + ly, 3, 8, PALETTE.timberDark);
  }
  rect(ctx, x + 1, y + 20, 30, 3, PALETTE.timber);
  ctx.fillStyle = PALETTE.thatch;
  ctx.beginPath();
  ctx.moveTo(x + 16, y + 1);
  ctx.lineTo(x + 30, y + 20);
  ctx.lineTo(x + 2, y + 20);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.stroke();
  rect(ctx, x + 9, y + 12, 14, 2, PALETTE.thatchDark);
  rect(ctx, x + 13, y + 6, 6, 2, PALETTE.thatchDark);
  rect(ctx, x + 13, y + 14, 6, 6, PALETTE.timberDark);
  rect(ctx, x + 21, y + 15, 4, 4, '#ffd98a');
  outline(ctx, x + 21, y + 15, 4, 4);
}

function drawRick(ctx, x, y, b, animT) {
  rect(ctx, x + 3, y + 22, 26, 4, PALETTE.timberDark);
  const rows = [[6, 16, 20], [8, 11, 16], [11, 6, 10]];
  for (const [rx, ry, rw] of rows) {
    rect(ctx, x + rx, y + ry, rw, 5, '#241a12');
    rect(ctx, x + rx, y + ry, rw, 1, PALETTE.peatLight);
    outline(ctx, x + rx, y + ry, rw, 5);
  }
  rect(ctx, x + 13, y + 2, 6, 4, '#171009');
  outline(ctx, x + 13, y + 2, 6, 4);
}

function drawRack(ctx, x, y, b, animT) {
  rect(ctx, x + 3, y + 26, 26, 3, PALETTE.timberDark);
  rect(ctx, x + 4, y + 4, 2, 24, PALETTE.timberDark);
  rect(ctx, x + 26, y + 4, 2, 24, PALETTE.timberDark);
  rect(ctx, x + 3, y + 4, 26, 2, PALETTE.timber);
  for (let i = 0; i < 4; i++) {
    const bx = x + 7 + i * 6;
    rect(ctx, bx, y + 6, 3, 12, PALETTE.reedGold);
    rect(ctx, bx, y + 6, 3, 2, PALETTE.reedDark);
    rect(ctx, bx + 1, y + 18, 1, 4, PALETTE.reedDark);
  }
  rect(ctx, x + 11, y + 0, 10, 4, PALETTE.thatch);
  outline(ctx, x + 11, y + 0, 10, 4);
}

const BUILDING_DRAW = {
  hearth: drawHearth,
  lantern: drawLantern,
  smokehouse: drawSmokehouse,
  cot: drawCot,
  rick: drawRick,
  rack: drawRack,
};

// stage: 'sound' | 'low' | 'sagging' | 'sunk' (see waterline.js).
export function drawBuilding(ctx, building, px, py, animT, stage = 'sound') {
  const draw = BUILDING_DRAW[building.type];
  if (!draw) return;
  if (building.state === 'sunk') {
    drawSunk(ctx, building, px, py, animT);
    return;
  }
  if (building.state === 'site') {
    drawSite(ctx, building, px, py, animT);
    return;
  }
  const sagging = stage === 'sagging';
  const drop = sagging ? 3 : 0;
  draw(ctx, px, py + drop, building, animT);
  if (stage === 'low') {
    // Water-stain creeping up the base: this plot sags at the next rise.
    ctx.fillStyle = 'rgba(22,50,70,0.45)';
    ctx.fillRect(px, py + building.h * 16 - 5, building.w * 16, 5);
    rect(ctx, px + 4, py + building.h * 16 - 5, 5, 1, PALETTE.waterFoam);
    rect(ctx, px + building.w * 16 - 10, py + building.h * 16 - 3, 4, 1, PALETTE.waterFoam);
  }
  if (sagging) {
    // Sunk lower, water at the floorboards, cracks in the walls.
    ctx.fillStyle = 'rgba(22,50,70,0.5)';
    ctx.fillRect(px, py + building.h * 16 - 9, building.w * 16, 9);
    rect(ctx, px + 3, py + building.h * 16 - 8, 6, 1, PALETTE.waterFoam);
    rect(ctx, px + building.w * 16 - 12, py + building.h * 16 - 5, 5, 1, PALETTE.waterFoam);
    rect(ctx, px + 8, py + 10, 1, 7, INK);
    rect(ctx, px + 9, py + 14, 3, 1, INK);
    rect(ctx, px + 21, py + 8, 1, 6, INK);
    rect(ctx, px + 15, py + 16, 1, 5, INK);
  }
  if (building.cycleActive) {
    drawProgressArc(ctx, px + building.w * 8, py - 3, building.progress);
  }
}

function drawSite(ctx, b, px, py, animT) {
  const w = b.w * 16;
  const h = b.h * 16;
  ctx.globalAlpha = 0.38;
  BUILDING_DRAW[b.type](ctx, px, py, { ...b, lit: false, cycleActive: false }, animT);
  ctx.globalAlpha = 1;
  rect(ctx, px + 1, py + 2, 2, h - 4, PALETTE.timberDark);
  rect(ctx, px + w - 3, py + 2, 2, h - 4, PALETTE.timberDark);
  rect(ctx, px + 1, py + 6, w - 2, 2, PALETTE.timber);
  const builtH = Math.floor((h - 8) * Math.min(1, b.progress * 1.4));
  if (builtH > 0) rect(ctx, px + 3, py + h - 4 - builtH, w - 6, builtH, 'rgba(138,84,54,0.55)');
  // Delivered-material pips along the south edge.
  let pip = 0;
  for (const [res, n] of Object.entries(b.materialsNeeded || {})) {
    for (let i = 0; i < n; i++) {
      const got = i < (b.delivered[res] ?? 0);
      rect(ctx, px + 3 + pip * 5, py + h + 1, 4, 3, got ? '#e7dcc6' : 'rgba(26,22,18,0.6)');
      pip++;
    }
  }
  rect(ctx, px + 2, py - 5, w - 4, 3, INK);
  rect(ctx, px + 3, py - 4, Math.floor((w - 6) * b.progress), 1, PALETTE.lanternBright);
}

function drawSunk(ctx, b, px, py, animT) {
  const w = b.w * 16;
  rect(ctx, px + 3, py + 20, 3, 7, PALETTE.timberDark);
  rect(ctx, px + w - 6, py + 22, 3, 5, PALETTE.timberDark);
  rect(ctx, px + 10, py + 24, 3, 4, '#33241a');
  ctx.fillStyle = PALETTE.thatchDark;
  ctx.beginPath();
  ctx.moveTo(px + w / 2, py + 12);
  ctx.lineTo(px + w - 3, py + 24);
  ctx.lineTo(px + 3, py + 24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.stroke();
  const bob = Math.sin(animT * 1.3 + px) > 0 ? 1 : 0;
  rect(ctx, px + 4, py + 25 + bob, w - 8, 1, PALETTE.waterFoam);
  rect(ctx, px + 8, py + 28 - bob, w - 16, 1, PALETTE.waterFoam);
}

export function drawProgressArc(ctx, cx, cy, progress) {
  ctx.fillStyle = INK;
  ctx.fillRect(cx - 7, cy, 14, 3);
  ctx.fillStyle = PALETTE.lanternBright;
  ctx.fillRect(cx - 6, cy + 1, Math.floor(12 * Math.min(1, progress)), 1);
}

export function drawResourceIcon(ctx, resource, x, y) {
  switch (resource) {
    case 'peat':
      rect(ctx, x, y + 2, 8, 6, '#241a12');
      rect(ctx, x, y + 2, 8, 1, PALETTE.peatLight);
      outline(ctx, x, y + 2, 8, 6);
      break;
    case 'reeds':
      for (let i = 0; i < 3; i++) rect(ctx, x + 1 + i * 3, y, 1, 8, PALETTE.reed);
      rect(ctx, x + 1, y, 2, 2, PALETTE.reedGold);
      rect(ctx, x + 7, y + 1, 1, 2, PALETTE.reedGold);
      break;
    case 'thatch':
      rect(ctx, x, y + 2, 8, 5, PALETTE.thatch);
      rect(ctx, x, y + 4, 8, 1, PALETTE.thatchDark);
      outline(ctx, x, y + 2, 8, 5);
      break;
    case 'fish':
      rect(ctx, x + 1, y + 3, 5, 3, '#9fc3d4');
      rect(ctx, x + 6, y + 2, 2, 5, '#9fc3d4');
      rect(ctx, x + 2, y + 4, 1, 1, INK);
      break;
    case 'rations':
      rect(ctx, x + 1, y + 3, 6, 4, '#b36a3a');
      rect(ctx, x + 2, y + 2, 4, 1, '#d18a52');
      outline(ctx, x + 1, y + 3, 6, 4);
      break;
    default: break;
  }
}

export function drawKeeper(ctx, keeper, px, py, animT) {
  const walking = keeper.state === 'walking';
  const working = keeper.state === 'working';
  const bob = walking ? Math.abs(Math.sin(keeper.walkPhase)) * 1.6 : 0;
  const y = py - bob;
  ctx.fillStyle = 'rgba(10,14,18,0.35)';
  ctx.beginPath();
  ctx.ellipse(px + 5, py + 14, 5, 2, 0, 0, Math.PI * 2);
  ctx.fill();
  const legSwing = walking ? Math.sin(keeper.walkPhase) * 2 : 0;
  rect(ctx, px + 2 + legSwing * 0.4, y + 10, 2, 4, '#33241a');
  rect(ctx, px + 6 - legSwing * 0.4, y + 10, 2, 4, '#33241a');
  rect(ctx, px + 1, y + 5, 8, 6, keeper.color);
  outline(ctx, px + 1, y + 5, 8, 6);
  rect(ctx, px + 2, y + 0, 6, 5, keeper.skin);
  rect(ctx, px + 2, y + 0, 6, 2, '#33241a');
  outline(ctx, px + 2, y + 0, 6, 5);
  if (working) {
    const a = Math.sin(keeper.swingPhase) * 0.9;
    const hx = px + 5 + keeper.facing * 4;
    const hy = y + 6;
    ctx.strokeStyle = '#e7dcc6';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + keeper.facing * Math.cos(a) * 6, hy - 4 + Math.sin(a) * 3);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.timberDark;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + keeper.facing * 3, hy - 2);
    ctx.stroke();
  }
  if (keeper.carry) {
    drawResourceIcon(ctx, keeper.carry, px + 1, y - 9);
  }
  if (keeper.stayedIn) {
    rect(ctx, px + 8, y - 2, 1, 4, '#9fc3d4');
    rect(ctx, px + 9, y - 3, 1, 3, '#9fc3d4');
  }
}
