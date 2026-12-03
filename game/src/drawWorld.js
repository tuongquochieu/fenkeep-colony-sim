// Fenkeep — the world on canvas, the words in the margins.
//
// renderWorld paints the 384x240 view in painter's order: tiles first,
// then the flags the player planted, then buildings and keepers sorted
// by their feet so a keeper south of a cot overlaps its stilts, then
// the night itself — a tint, and lantern light punched back through it.
// The forecast banner lives top-left inside the canvas so a screenshot
// carries the warning even when the HTML strip is cropped away, and a
// water gauge on the right edge shows the fen's level against the next
// rise. Labels are plates: dark backing, paper text, one line each,
// because at contact-sheet size anything fancier turns to mud.

import { CONFIG, PALETTE } from './worldSeed.js';
import { tileAt, canBuildAt } from './settlementMap.js';
import { BUILDINGS } from './buildingCatalog.js';
import { drawTile, drawBuilding, drawKeeper, drawResourceIcon, drawYardProps } from './tileAtlas.js';
import { drawText, measureText } from './bitmapFont.js';
import { skyTint, daysUntilWetmoon, wetmoonOnDay } from './dayClock.js';
import { deteriorationStage, plotsAtRisk } from './waterline.js';
import { ghostRisesLeft } from './buildMenu.js';

const T = CONFIG.tile;

export function viewTransform(state) {
  const zoom = state.ui.zoom ?? 1;
  return {
    zoom,
    camX: state.ui.camX ?? 0,
    camY: state.ui.camY ?? 0,
    viewW: CONFIG.viewW,
    viewH: CONFIG.viewH,
  };
}

export function screenToTile(state, sx, sy) {
  const { zoom, camX, camY } = viewTransform(state);
  return {
    x: Math.floor((sx / zoom + camX) / T),
    y: Math.floor((sy / zoom + camY) / T),
  };
}

function toScreen(state, wx, wy) {
  const { zoom, camX, camY } = viewTransform(state);
  return { x: (wx - camX) * zoom, y: (wy - camY) * zoom, zoom };
}

function plate(ctx, text, cx, y, border = PALETTE.paper) {
  const w = measureText(text) + 6;
  const x = Math.max(2, Math.min(CONFIG.viewW - w - 2, Math.round(cx - w / 2)));
  const yy = Math.max(2, Math.round(y));
  ctx.fillStyle = 'rgba(16,12,8,0.82)';
  ctx.fillRect(x, yy, w, 11);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, yy + 0.5, w - 1, 10);
  drawText(ctx, text, x + 3, yy + 2, PALETTE.paper);
  return w;
}

// A plate at double size, clamped inside the frame on every side so a
// keeper at the map's edge never loses half their name to the border.
function plate2(ctx, text, cx, y, border = PALETTE.paper) {
  const w = measureText(text, 2) + 12;
  const x = Math.max(2, Math.min(CONFIG.viewW - w - 2, Math.round(cx - w / 2)));
  const yy = Math.max(2, Math.round(y));
  ctx.fillStyle = 'rgba(16,12,8,0.88)';
  ctx.fillRect(x, yy, w, 22);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, yy + 0.5, w - 1, 21);
  drawText(ctx, text, x + 6, yy + 4, PALETTE.paper, 2);
  return w;
}

function drawTiles(ctx, state, animT) {
  const { zoom } = viewTransform(state);
  for (const tile of state.map.tiles) {
    const p = toScreen(state, tile.x * T, tile.y * T);
    if (p.x < -T * zoom || p.y < -T * zoom) continue;
    if (p.x > CONFIG.viewW || p.y > CONFIG.viewH) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(zoom, zoom);
    drawTile(ctx, state.map, tile, 0, 0, animT);
    ctx.restore();
  }
}

function drawContourEdges(ctx, state) {
  ctx.strokeStyle = 'rgba(26,22,18,0.35)';
  ctx.lineWidth = 1;
  for (const tile of state.map.tiles) {
    if (tile.kind === 'water') continue;
    const east = tileAt(state.map, tile.x + 1, tile.y);
    const south = tileAt(state.map, tile.x, tile.y + 1);
    const p = toScreen(state, tile.x * T, tile.y * T);
    ctx.beginPath();
    if (east && east.elevation !== tile.elevation) {
      ctx.moveTo(p.x + T * p.zoom + 0.5, p.y);
      ctx.lineTo(p.x + T * p.zoom + 0.5, p.y + T * p.zoom);
    }
    if (south && south.elevation !== tile.elevation) {
      ctx.moveTo(p.x, p.y + T * p.zoom + 0.5);
      ctx.lineTo(p.x + T * p.zoom, p.y + T * p.zoom + 0.5);
    }
    ctx.stroke();
  }
}

function drawDesignations(ctx, state, animT) {
  for (const d of state.designations) {
    const p = toScreen(state, d.x * T, d.y * T);
    const pulse = Math.sin(animT * 4 + d.x) > 0 ? 1 : 0;
    ctx.strokeStyle = PALETTE.paper;
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x + 1.5, p.y + 1.5, T * p.zoom - 3, T * p.zoom - 3);
    ctx.fillStyle = PALETTE.lantern;
    ctx.fillRect(p.x + 7 * p.zoom, p.y + (2 + pulse) * p.zoom, 2 * p.zoom, 5 * p.zoom);
    ctx.fillRect(p.x + 7 * p.zoom, p.y + (7 + pulse) * p.zoom, 1 * p.zoom, 4 * p.zoom);
  }
}

// The ghost's label rect, computed before sprites draw so tags and
// name plates steer clear of the one line the orders shot exists for.
function ghostLabelRect(state) {
  const ui = state.ui;
  if (!ui.buildOpen || !ui.chosenBuilding || !ui.hoverTile) return null;
  const def = BUILDINGS[ui.chosenBuilding];
  const { x, y } = ui.hoverTile;
  const ok = canBuildAt(state.map, x, y, def.w, def.h);
  const p = toScreen(state, x * T, y * T);
  const rises = ghostRisesLeft(state, ui.chosenBuilding, x, y);
  const label = ok ? `SURVIVES ${rises} RISES` : 'CANNOT BUILD HERE';
  const w = measureText(label) + 6;
  return {
    x: Math.max(2, Math.min(CONFIG.viewW - w - 2, Math.round(p.x + (def.w * T * p.zoom) / 2 - w / 2))),
    y: Math.max(2, Math.round(p.y - 14)),
    w,
    h: 11,
  };
}

function drawGhost(ctx, state) {
  const ui = state.ui;
  if (!ui.buildOpen || !ui.chosenBuilding || !ui.hoverTile) return;
  const def = BUILDINGS[ui.chosenBuilding];
  const { x, y } = ui.hoverTile;
  const ok = canBuildAt(state.map, x, y, def.w, def.h);
  const p = toScreen(state, x * T, y * T);
  const w = def.w * T * p.zoom;
  const h = def.h * T * p.zoom;
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = ok ? PALETTE.good : PALETTE.danger;
  ctx.fillRect(p.x, p.y, w, h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PALETTE.paper;
  ctx.strokeRect(p.x + 0.5, p.y + 0.5, w - 1, h - 1);
  const rises = ghostRisesLeft(state, ui.chosenBuilding, x, y);
  const label = ok ? `SURVIVES ${rises} RISES` : 'CANNOT BUILD HERE';
  plate(ctx, label, p.x + w / 2, Math.max(2, p.y - 14), ok ? PALETTE.paper : PALETTE.danger);
}

function overlapArea(x, y, w, h, r) {
  const ox = Math.min(x + w, r.x + r.w) - Math.max(x, r.x);
  const oy = Math.min(y + h, r.y + r.h) - Math.max(y, r.y);
  return ox > 0 && oy > 0 ? ox * oy : 0;
}

// Rectangles of every plate and tag placed this frame. Name plates and
// building tags share the list and avoid each other in both directions:
// whichever is drawn second moves, so no label ever paints over
// another label's words. Reset at the top of renderWorld.
let placedPlates = [];

// The fixed furniture a label must not slide under: the forecast
// banner, the water gauge, and whichever bottom panel the current
// shot has open (the chain strip, the chains panel, the build menu
// and its tooltip).
function furnitureRects(state) {
  const rects = [
    { x: 4, y: 4, w: 322, h: 24 },
    { x: CONFIG.viewW - 44, y: 18, w: 40, h: 148 },
  ];
  if (state.ui.chainStrip) rects.push({ x: 4, y: CONFIG.viewH - 56, w: CONFIG.viewW - 8, h: 52 });
  if (state.ui.chainsOpen) rects.push({ x: 0, y: 162, w: CONFIG.viewW, h: 78 });
  if (state.ui.buildOpen) {
    rects.push({ x: 0, y: 166, w: CONFIG.viewW, h: 74 });
    if (state.ui.selectedBuildingId != null) rects.push({ x: 0, y: 150, w: 130, h: 38 });
  }
  return rects;
}

// Building bodies a name plate must not cover: roof and walls, not
// the stilt legs. A construction site is mostly open air, so only its
// stake line counts.
function buildingRects(state) {
  const rects = [];
  for (const b of state.buildings) {
    const p = toScreen(state, b.x * T, b.y * T);
    if (b.state === 'site') {
      rects.push({ x: p.x + 2, y: p.y + 16 * p.zoom, w: b.w * T * p.zoom - 4, h: 14 * p.zoom });
    } else {
      rects.push({ x: p.x + 1, y: p.y, w: b.w * T * p.zoom - 2, h: 27 * p.zoom });
    }
  }
  return rects;
}

function labelClash(x, y, w, h, state, buildingWeight) {
  let clash = 0;
  for (const r of placedPlates) clash += overlapArea(x, y, w, h, r) * 6;
  for (const r of furnitureRects(state)) clash += overlapArea(x, y, w, h, r) * 6;
  if (buildingWeight > 0) {
    for (const r of buildingRects(state)) clash += overlapArea(x, y, w, h, r) * buildingWeight;
  }
  return clash;
}

// A filled double-size tag for the words that must survive thumbnail
// shrinkage: LOW in dark amber, SAGGING and SUNK in danger red, so the
// crisis reads as colour before it reads as letters. The tag tries
// its home spot first, then nudges sideways and a row up or down
// until it covers no other label; covering a neighbour's stilt legs
// is forgiven, covering words is not.
function plateTag(ctx, state, text, cx, y, fill, textColor = PALETTE.paper, border = PALETTE.paper) {
  const w = measureText(text, 2) + 12;
  const h = 22;
  const nudges = [
    [0, 0], [18, 0], [-18, 0], [34, 0], [-34, 0],
    [0, 23], [0, -23], [18, 23], [-18, 23], [18, -23], [-18, -23],
    [34, 23], [-34, 23], [34, -23], [-34, -23], [0, 46], [0, -46],
  ];
  const homeX = Math.max(2, Math.min(CONFIG.viewW - w - 2, Math.round(cx - w / 2)));
  const homeY = Math.max(2, Math.min(CONFIG.viewH - h - 2, Math.round(y)));
  let best = null;
  for (const [dx, dy] of nudges) {
    const x = Math.max(2, Math.min(CONFIG.viewW - w - 2, Math.round(cx + dx - w / 2)));
    const yy = Math.max(2, Math.min(CONFIG.viewH - h - 2, Math.round(y + dy)));
    // Words over words is the worst clash, furniture next, a
    // neighbour's wall last — and every pixel of drift from home
    // costs, so a tag only wanders when staying home would cover
    // another label's letters.
    const clash = labelClash(x, yy, w, h, state, 1) + (Math.abs(dx) + Math.abs(dy)) * 20;
    if (clash === 0) {
      best = { x, y: yy, clash };
      break;
    }
    if (!best || clash < best.clash) best = { x, y: yy, clash };
  }
  if (best.x !== homeX || best.y !== homeY) {
    ctx.strokeStyle = 'rgba(231,220,198,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.max(best.x + 3, Math.min(best.x + w - 3, cx)) + 0.5, best.y + h);
    ctx.lineTo(cx + 0.5, homeY + h + 2);
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  ctx.fillRect(best.x, best.y, w, h);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(best.x + 0.5, best.y + 0.5, w - 1, h - 1);
  ctx.strokeStyle = border;
  ctx.strokeRect(best.x + 1.5, best.y + 1.5, w - 3, h - 3);
  drawText(ctx, text, best.x + 6, best.y + 4, textColor, 2);
  placedPlates.push({ x: best.x, y: best.y, w, h });
  return best;
}

// Place a keeper's name plate where it covers nothing: try above the
// head first, then closer, below, shifted sideways, and far above —
// the first spot with zero clash wins, else the least-clashing spot.
// Clash counts building bodies, the fixed furniture, and every label
// already placed this frame. A short leader line ties the plate back
// to its keeper whenever the plate had to move away from the head.
function placeNamePlate(ctx, state, keeper, border = PALETTE.paper) {
  const p = toScreen(state, keeper.x * T, keeper.y * T);
  const w = measureText(keeper.name, 2) + 12;
  const h = 22;
  const candidates = [
    { cx: p.x, y: p.y - 34 * p.zoom },
    { cx: p.x, y: p.y - 28 * p.zoom },
    { cx: p.x, y: p.y + 10 * p.zoom },
    { cx: p.x, y: p.y + 14 * p.zoom },
    { cx: p.x - 28, y: p.y - 28 * p.zoom },
    { cx: p.x + 28, y: p.y - 28 * p.zoom },
    { cx: p.x - 28, y: p.y - 34 * p.zoom },
    { cx: p.x + 28, y: p.y - 34 * p.zoom },
    { cx: p.x - 28, y: p.y + 10 * p.zoom },
    { cx: p.x + 28, y: p.y + 10 * p.zoom },
    { cx: p.x, y: p.y - 56 * p.zoom },
    { cx: p.x - 28, y: p.y - 56 * p.zoom },
    { cx: p.x + 28, y: p.y - 56 * p.zoom },
    { cx: p.x - 28, y: p.y + 14 * p.zoom },
    { cx: p.x + 28, y: p.y + 14 * p.zoom },
    { cx: p.x, y: p.y + 36 * p.zoom },
  ];
  let best = null;
  for (const c of candidates) {
    const x = Math.max(2, Math.min(CONFIG.viewW - w - 2, Math.round(c.cx - w / 2)));
    const y = Math.max(2, Math.min(CONFIG.viewH - h - 2, Math.round(c.y)));
    const clash = labelClash(x, y, w, h, state, 3);
    if (clash === 0) {
      best = { x, y, clash };
      break;
    }
    if (!best || clash < best.clash) best = { x, y, clash };
  }
  const plateCx = best.x + w / 2;
  const headY = p.y - 7 * p.zoom;
  const fromY = best.y + h <= headY ? best.y + h : best.y;
  if (Math.abs(fromY - headY) > 4 || Math.abs(plateCx - p.x) > 6) {
    ctx.strokeStyle = 'rgba(231,220,198,0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.max(best.x + 3, Math.min(best.x + w - 3, p.x)) + 0.5, fromY);
    ctx.lineTo(p.x + 0.5, headY);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(16,12,8,0.9)';
  ctx.fillRect(best.x, best.y, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(best.x + 0.5, best.y + 0.5, w - 1, h - 1);
  drawText(ctx, keeper.name, best.x + 6, best.y + 4, PALETTE.paper, 2);
  placedPlates.push({ x: best.x, y: best.y, w, h });
  return best;
}

function keeperTag(ctx, state, keeper) {
  const selected = state.ui.selectedKeeperId === keeper.id;
  // Names at double size, placed clear of every building: the contact
  // sheet reads who is who before it reads anything else, and no name
  // is allowed to hide a roof. A selected keeper adds their verb.
  const placed = placeNamePlate(ctx, state, keeper, selected ? PALETTE.lanternBright : PALETTE.paper);
  if (selected) {
    plate(ctx, keeper.verb, placed.x + (measureText(keeper.name, 2) + 12) / 2, placed.y + 24, PALETTE.lanternBright);
  }
}

function buildingTag(ctx, state, building) {
  const p = toScreen(state, (building.x + building.w / 2) * T, building.y * T);
  const stage = deteriorationStage(state, building);
  // Tags sit above the roof, except on the top row where the forecast
  // banner lives — there they drop to the stilt line instead.
  const tagY = p.y < 58 * p.zoom ? p.y + 25 * p.zoom : p.y - 26 * p.zoom;
  if (building.state === 'sunk') {
    plateTag(ctx, state, 'SUNK', p.x, p.y + 4 * p.zoom, PALETTE.danger);
    return;
  }
  if (building.state === 'site') {
    plateTag(ctx, state, 'BUILDING', p.x, tagY, 'rgba(16,12,8,0.92)', PALETTE.paper, PALETTE.lanternBright);
    return;
  }
  if (stage === 'sagging') {
    plateTag(ctx, state, 'SAGGING', p.x, tagY, PALETTE.danger);
  } else if (stage === 'low') {
    plateTag(ctx, state, 'LOW', p.x, tagY, '#6e4a0d', PALETTE.paper, PALETTE.lanternBright);
  } else if (state.ui.selectedBuildingId === building.id) {
    plateTag(ctx, state, BUILDINGS[building.type].name, p.x, tagY, 'rgba(16,12,8,0.92)', PALETTE.paper, PALETTE.lanternBright);
  }
}

function drawSprites(ctx, state, animT) {
  const drawables = [];
  for (const b of state.buildings) {
    drawables.push({ sortY: (b.y + b.h) * T, kind: 'building', ref: b });
  }
  for (const k of state.keepers) {
    if (k.gone) continue;
    drawables.push({ sortY: k.y * T, kind: 'keeper', ref: k });
  }
  drawables.sort((a, b) => a.sortY - b.sortY);
  // Sprites first, labels last: a tag or name plate collected during
  // the sprite pass is drawn only after every building and keeper is
  // down, so no roof, stilt or frame post can ever paint over a
  // label's letters. Labels keep their painter's order among
  // themselves, and their placement already steers them clear of
  // building bodies — the late pass only removes sprite paint-over.
  const labelDraws = [];
  for (const d of drawables) {
    if (d.kind === 'building') {
      const b = d.ref;
      const p = toScreen(state, b.x * T, b.y * T);
      const stage = deteriorationStage(state, b);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.zoom, p.zoom);
      // A sagging plot leans: the whole frame tips a few degrees around
      // its stilt line, direction fixed by building id so the lean is
      // part of the scene, never of the frame rate.
      if (stage === 'sagging') {
        ctx.translate((b.w * T) / 2, 30);
        ctx.rotate(b.id % 2 === 0 ? -0.05 : 0.05);
        ctx.translate(-(b.w * T) / 2, -30);
      }
      drawBuilding(ctx, b, 0, 0, animT, stage);
      drawYardProps(ctx, b, 0, 0);
      ctx.restore();
      labelDraws.push(() => buildingTag(ctx, state, b));
      drawCycleBar(ctx, state, b);
    } else {
      const k = d.ref;
      const p = toScreen(state, k.x * T, k.y * T);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.zoom, p.zoom);
      drawKeeper(ctx, k, 0, -6, animT);
      ctx.restore();
      labelDraws.push(() => keeperTag(ctx, state, k));
    }
  }
  for (const drawLabel of labelDraws) drawLabel();
}

// A working building wears its cycle as a bar at its feet: how far
// the weave or the smoke has come, readable without opening a panel.
function drawCycleBar(ctx, state, building) {
  if (!building.cycleActive) return;
  const p = toScreen(state, building.x * T, building.y * T);
  const w = building.w * T * p.zoom - 4;
  const x = p.x + 2;
  const y = p.y + building.h * T * p.zoom - 5;
  ctx.fillStyle = 'rgba(16,12,8,0.85)';
  ctx.fillRect(x - 1, y - 1, w + 2, 5);
  ctx.fillStyle = PALETTE.lanternBright;
  ctx.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, building.progress ?? 0))), 3);
}

function drawNightAndLanterns(ctx, state, animT) {
  const [r, g, b, a] = skyTint(state.clock.phase);
  if (a > 0) {
    ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
    ctx.fillRect(0, 0, CONFIG.viewW, CONFIG.viewH);
  }
  // Lanterns glow whenever the light is not full day — dawn included,
  // so a lit hamlet reads as lit in the first hour too.
  if (state.clock.phase === 'day') return;
  for (const building of state.buildings) {
    if (!building.lit) continue;
    const cx = (building.x + building.w / 2) * T;
    const cy = (building.y + building.h / 2) * T;
    const p = toScreen(state, cx, cy);
    // The hearth throws the widest pool of light; lantern posts pool
    // tighter. Two gradient stops keep a hot core and a soft rim.
    const base = building.type === 'hearth' ? 48 : 40;
    const radius = base * p.zoom * (1 + Math.sin(animT * 3 + building.id) * 0.05);
    const grad = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, radius);
    grad.addColorStop(0, 'rgba(245,154,60,0.36)');
    grad.addColorStop(0.55, 'rgba(245,154,60,0.14)');
    grad.addColorStop(1, 'rgba(245,154,60,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
  }
}

// Wetmoon rain: slanted streaks whose positions come from a fixed
// arithmetic hash of the streak index and the animation clock — the
// same frozen frame always rains the same rain. Splash ticks mark
// where drops land on open water.
function drawRain(ctx, state, animT) {
  if (!state.ui.rain) return;
  ctx.strokeStyle = 'rgba(170,200,225,0.55)';
  ctx.lineWidth = 1;
  const fall = Math.floor(animT * 140);
  ctx.beginPath();
  for (let i = 0; i < 120; i++) {
    const hx = (i * 73 + 19) % (CONFIG.viewW + 20);
    const hy = ((i * 47 + fall) % (CONFIG.viewH + 16)) - 8;
    const len = 6 + (i % 3) * 2;
    ctx.moveTo(hx + 0.5, hy);
    ctx.lineTo(hx - 2 + 0.5, hy + len);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(127,168,189,0.7)';
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const hx = (i * 97 + 31) % CONFIG.viewW;
    const hy = CONFIG.viewH - 52 + ((i * 29 + fall) % 44);
    ctx.moveTo(hx - 2, hy + 0.5);
    ctx.lineTo(hx + 3, hy + 0.5);
  }
  ctx.stroke();
}

function drawWaterGauge(ctx, state, animT) {
  // A wide gauge on the right edge: the word WATER over the column,
  // a tick per level, the next rise marked red, the level big below.
  const boxW = 40;
  const x = CONFIG.viewW - boxW - 4;
  const top = 34;
  const height = 104;
  ctx.fillStyle = 'rgba(16,12,8,0.85)';
  ctx.fillRect(x, top - 16, boxW, height + 44);
  ctx.strokeStyle = PALETTE.paper;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, top - 15.5, boxW - 1, height + 43);
  drawText(ctx, 'WATER', x + 5, top - 12, PALETTE.paper);
  const level = state.map.waterLevel;
  const maxLevel = 6;
  const barX = x + 6;
  const barW = 12;
  const fillH = Math.min(height, (level / maxLevel) * height);
  ctx.fillStyle = PALETTE.waterLight;
  ctx.fillRect(barX, top + height - fillH, barW, fillH);
  ctx.fillStyle = PALETTE.paper;
  for (let i = 0; i <= maxLevel; i++) {
    const ty = top + height - (i / maxLevel) * height;
    ctx.fillRect(barX - 4, ty, 3, 1);
    if (i > 0) drawText(ctx, `${i}`, barX + barW + 4, ty - 3, PALETTE.paper);
  }
  const nextY = top + height - ((level + 1) / maxLevel) * height;
  ctx.fillStyle = PALETTE.danger;
  ctx.fillRect(barX - 3, nextY, barW + 6, 2);
  drawText(ctx, `+${level}`, x + 7, top + height + 5, PALETTE.lanternBright, 2);
}

function drawForecastBanner(ctx, state) {
  const today = wetmoonOnDay(state.clock.day);
  const days = today ? 0 : daysUntilWetmoon(state.clock.day);
  if (!today && days > 2) return;
  const atRisk = plotsAtRisk(state).length;
  const text = today
    ? `WETMOON TODAY · ${atRisk} AT RISK`
    : `WETMOON IN ${days}D · ${atRisk} AT RISK`;
  const w = measureText(text, 2) + 16;
  ctx.fillStyle = today ? PALETTE.danger : 'rgba(16,12,8,0.88)';
  ctx.fillRect(4, 4, w, 24);
  ctx.strokeStyle = PALETTE.lanternBright;
  ctx.lineWidth = 1;
  ctx.strokeRect(4.5, 4.5, w - 1, 23);
  drawText(ctx, text, 12, 9, PALETTE.paper, 2);
}

// The two production chains as a full-width strip along the bottom of
// the world view: double-size type, live counts on both sides of each
// arrow, and a progress bar under each chain's words so the whole
// economy reads in one glance at contact-sheet size. With two racks
// standing, the strip follows the rack furthest through its weave.
function drawChainStrip(ctx, state) {
  if (!state.ui.chainStrip) return;
  const s = state.stocks;
  const activeRacks = state.buildings.filter((b) => b.type === 'rack' && b.cycleActive);
  const rackProg = activeRacks.length
    ? Math.max(...activeRacks.map((b) => b.progress ?? 0))
    : null;
  const smoke = state.buildings.find((b) => b.type === 'smokehouse');
  const rows = [
    { icon: 'reeds', text: `REEDS ${s.reeds} → THATCH ${s.thatch}`, prog: rackProg },
    { icon: 'fish', text: `FISH ${s.fish}+PEAT ${s.peat}→RATIONS ${s.rations}`, prog: smoke?.cycleActive ? smoke.progress : null },
  ];
  const x = 4;
  const w = CONFIG.viewW - 8;
  const h = 52;
  const y = CONFIG.viewH - h - 4;
  ctx.fillStyle = 'rgba(16,12,8,0.92)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PALETTE.lanternBright;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.strokeStyle = PALETTE.paper;
  ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
  rows.forEach((row, i) => {
    const ry = y + 6 + i * 23;
    ctx.save();
    ctx.translate(x + 7, ry + 1);
    ctx.scale(2, 2);
    drawResourceIcon(ctx, row.icon, 0, 0);
    ctx.restore();
    drawText(ctx, row.text, x + 26, ry, PALETTE.paper, 2);
    const bx = x + 26;
    const bw = w - 34;
    const by = ry + 16;
    ctx.strokeStyle = PALETTE.paper;
    ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, 4);
    if (row.prog != null) {
      const frac = Math.max(0, Math.min(1, row.prog));
      ctx.fillStyle = PALETTE.lanternBright;
      ctx.fillRect(bx + 1, by + 1, Math.round((bw - 2) * frac), 3);
      drawText(ctx, `${Math.round(frac * 100)}%`, x + w - 36, ry + 3, PALETTE.lanternBright);
    }
  });
}

function drawSelectionRing(ctx, state) {
  const id = state.ui.selectedBuildingId;
  if (id == null) return;
  const b = state.buildings.find((bb) => bb.id === id);
  if (!b) return;
  const p = toScreen(state, b.x * T, b.y * T);
  ctx.strokeStyle = PALETTE.lanternBright;
  ctx.lineWidth = 1;
  ctx.strokeRect(p.x - 1.5, p.y - 1.5, b.w * T * p.zoom + 3, b.h * T * p.zoom + 3);
}

export function renderWorld(ctx, state, animT) {
  placedPlates = [];
  const ghostLabel = ghostLabelRect(state);
  if (ghostLabel) placedPlates.push(ghostLabel);
  ctx.fillStyle = PALETTE.water;
  ctx.fillRect(0, 0, CONFIG.viewW, CONFIG.viewH);
  drawTiles(ctx, state, animT);
  drawContourEdges(ctx, state);
  drawDesignations(ctx, state, animT);
  drawSprites(ctx, state, animT);
  drawGhost(ctx, state);
  drawSelectionRing(ctx, state);
  drawNightAndLanterns(ctx, state, animT);
  drawRain(ctx, state, animT);
  drawWaterGauge(ctx, state, animT);
  drawForecastBanner(ctx, state);
  drawChainStrip(ctx, state);
}
