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
import { drawTile, drawBuilding, drawKeeper, drawResourceIcon } from './tileAtlas.js';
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

function keeperTag(ctx, state, keeper) {
  const p = toScreen(state, keeper.x * T, keeper.y * T);
  const selected = state.ui.selectedKeeperId === keeper.id;
  // Names at double size: the contact sheet reads who is who before it
  // reads anything else. A selected keeper adds their verb underneath.
  if (selected) {
    plate2(ctx, keeper.name, p.x, p.y - 46 * p.zoom, PALETTE.lanternBright);
    plate(ctx, keeper.verb, p.x, p.y - 22 * p.zoom, PALETTE.lanternBright);
  } else {
    plate2(ctx, keeper.name, p.x, p.y - 34 * p.zoom);
  }
}

function buildingTag(ctx, state, building) {
  const p = toScreen(state, (building.x + building.w / 2) * T, building.y * T);
  const stage = deteriorationStage(state, building);
  if (building.state === 'sunk') {
    plate(ctx, 'SUNK', p.x, p.y + 8 * p.zoom, PALETTE.danger);
    return;
  }
  if (building.state === 'site') {
    plate(ctx, 'BUILDING', p.x, p.y - 14 * p.zoom);
    return;
  }
  if (stage === 'sagging') {
    plate(ctx, 'SAGGING', p.x, p.y - 14 * p.zoom, PALETTE.danger);
  } else if (stage === 'low') {
    plate(ctx, 'LOW', p.x, p.y - 14 * p.zoom, PALETTE.lanternBright);
  } else if (state.ui.selectedBuildingId === building.id) {
    plate(ctx, BUILDINGS[building.type].name, p.x, p.y - 14 * p.zoom, PALETTE.lanternBright);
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
  for (const d of drawables) {
    if (d.kind === 'building') {
      const b = d.ref;
      const p = toScreen(state, b.x * T, b.y * T);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.zoom, p.zoom);
      drawBuilding(ctx, b, 0, 0, animT, deteriorationStage(state, b));
      ctx.restore();
      buildingTag(ctx, state, b);
      drawCycleBar(ctx, state, b);
    } else {
      const k = d.ref;
      const p = toScreen(state, k.x * T, k.y * T);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.zoom, p.zoom);
      drawKeeper(ctx, k, 0, -6, animT);
      ctx.restore();
      keeperTag(ctx, state, k);
    }
  }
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
    const radius = 34 * p.zoom * (1 + Math.sin(animT * 3 + building.id) * 0.05);
    const grad = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, radius);
    grad.addColorStop(0, 'rgba(245,154,60,0.35)');
    grad.addColorStop(1, 'rgba(245,154,60,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
  }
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

// The two production chains as a strip along the bottom edge, with a
// progress bar per working building: the whole economy in one glance,
// shown when the shot director (or the player, via the chains panel)
// asks for it.
function drawChainStrip(ctx, state) {
  if (!state.ui.chainStrip) return;
  const s = state.stocks;
  const rack = state.buildings.find((b) => b.type === 'rack');
  const smoke = state.buildings.find((b) => b.type === 'smokehouse');
  const rows = [
    { text: `REEDS ${s.reeds} → THATCH ${s.thatch}`, prog: rack?.cycleActive ? rack.progress : null },
    { text: `FISH+PEAT → RATIONS ${s.rations}`, prog: smoke?.cycleActive ? smoke.progress : null },
  ];
  const textW = Math.max(...rows.map((r) => measureText(r.text)));
  const w = textW + 52;
  const h = 30;
  const x = 4;
  const y = CONFIG.viewH - h - 4;
  ctx.fillStyle = 'rgba(16,12,8,0.88)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PALETTE.paper;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  rows.forEach((row, i) => {
    const ry = y + 4 + i * 13;
    drawText(ctx, row.text, x + 5, ry, PALETTE.paper);
    const bx = x + textW + 10;
    ctx.strokeStyle = PALETTE.paper;
    ctx.strokeRect(bx + 0.5, ry + 0.5, 33, 7);
    if (row.prog != null) {
      ctx.fillStyle = PALETTE.lanternBright;
      ctx.fillRect(bx + 1, ry + 1, Math.round(32 * Math.max(0, Math.min(1, row.prog))), 6);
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
  ctx.fillStyle = PALETTE.water;
  ctx.fillRect(0, 0, CONFIG.viewW, CONFIG.viewH);
  drawTiles(ctx, state, animT);
  drawContourEdges(ctx, state);
  drawDesignations(ctx, state, animT);
  drawSprites(ctx, state, animT);
  drawGhost(ctx, state);
  drawSelectionRing(ctx, state);
  drawNightAndLanterns(ctx, state, animT);
  drawWaterGauge(ctx, state, animT);
  drawForecastBanner(ctx, state);
  drawChainStrip(ctx, state);
}
