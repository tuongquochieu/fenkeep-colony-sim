// Fenkeep — the world renderer.
//
// Tiles with contour edges, buildings and keepers depth-sorted, dotted
// job paths, keeper name plates, the placement ghost, the night overlay
// with lantern glow — and the crisis forecast drawn in-world when the
// Wetmoon is near: a banner counting the days and naming how many plots
// the next rise will take. Everything a screenshot shows is composed
// here from live sim state; labels are diegetic cause-and-effect text
// ("EAST RICK SANK · TOO LOW"), never instructions to the viewer.

import { CONFIG, PALETTE } from './worldSeed.js';
import { tileAt, canBuildAt } from './settlementMap.js';
import { BUILDINGS } from './buildingCatalog.js';
import { drawTile, drawBuilding, drawKeeper, drawResourceIcon } from './tileAtlas.js';
import { drawText, measureText } from './bitmapFont.js';
import { skyTint, daysUntilWetmoon } from './dayClock.js';
import { deteriorationStage, plotsAtRisk } from './waterline.js';
import { ghostRisesLeft } from './buildMenu.js';

const T = CONFIG.tile;

export function viewTransform(state) {
  const zoom = state.ui.zoom;
  const viewW = CONFIG.viewW / zoom;
  const viewH = CONFIG.viewH / zoom;
  const camX = Math.max(0, Math.min(CONFIG.viewW - viewW, state.ui.camX));
  const camY = Math.max(0, Math.min(CONFIG.viewH - viewH, state.ui.camY));
  return { zoom, camX, camY, viewW, viewH };
}

export function screenToTile(state, sx, sy) {
  const { zoom, camX, camY } = viewTransform(state);
  const wx = camX + sx / zoom;
  const wy = camY + sy / zoom;
  return { x: Math.floor(wx / T), y: Math.floor(wy / T), wx, wy };
}

function drawContourEdges(ctx, map) {
  ctx.fillStyle = 'rgba(26,22,18,0.35)';
  for (const t of map.tiles) {
    if (t.kind !== 'ground') continue;
    const south = tileAt(map, t.x, t.y + 1);
    if (south && south.kind === 'ground' && south.elevation < t.elevation) {
      ctx.fillRect(t.x * T, t.y * T + T - 2, T, 2);
    }
    const east = tileAt(map, t.x + 1, t.y);
    if (east && east.kind === 'ground' && east.elevation < t.elevation) {
      ctx.fillRect(t.x * T + T - 2, t.y * T, 2, T);
    }
  }
}

function drawDesignations(ctx, state, animT) {
  for (const d of state.designations) {
    const px = d.x * T;
    const py = d.y * T;
    ctx.fillStyle = PALETTE.timberDark;
    ctx.fillRect(px + 7, py + 2, 1, 9);
    ctx.fillStyle = PALETTE.lantern;
    ctx.beginPath();
    ctx.moveTo(px + 8, py + 2);
    ctx.lineTo(px + 14, py + 4);
    ctx.lineTo(px + 8, py + 6);
    ctx.closePath();
    ctx.fill();
    drawResourceIcon(ctx, d.resource, px + 4, py + 8);
    if (d.resource === 'fish') {
      const r = 3 + ((animT * 2) % 3);
      ctx.strokeStyle = 'rgba(231,220,198,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px + 8, py + 9, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawPaths(ctx, state) {
  for (const k of state.keepers) {
    if (!k.path || k.state !== 'walking') continue;
    for (let i = k.pathI; i < k.path.length; i++) {
      const p = k.path[i];
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(p.x * T + 6, p.y * T + 6, 4, 4);
      ctx.fillStyle = PALETTE.lanternBright;
      ctx.fillRect(p.x * T + 7, p.y * T + 7, 2, 2);
    }
    const last = k.path[k.path.length - 1];
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(last.x * T + 5, last.y * T + 5, 6, 6);
    ctx.fillStyle = PALETTE.lanternBright;
    ctx.fillRect(last.x * T + 6, last.y * T + 6, 4, 4);
  }
}

function plate(ctx, text, cx, y, border, color) {
  const w = measureText(text) + 6;
  const x = Math.round(Math.max(1, Math.min(CONFIG.viewW - w - 1, cx - w / 2)));
  ctx.fillStyle = 'rgba(26,22,18,0.9)';
  ctx.fillRect(x, y, w, 9);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 8);
  drawText(ctx, text, x + 3, y + 1, color);
}

function keeperLabel(ctx, keeper) {
  const showVerb = !['WAITING', 'RESTING'].includes(keeper.verb);
  if (!showVerb && !keeper.stayedIn && !keeper.leaving) return;
  const cx = keeper.x * T;
  const name = keeper.name;
  const verb = keeper.verb;
  const w = Math.max(measureText(name), measureText(verb)) + 6;
  const h = 17;
  const x = Math.round(Math.max(1, Math.min(CONFIG.viewW - w - 1, cx - w / 2)));
  const y = Math.round(Math.max(1, keeper.y * T - 26));
  ctx.fillStyle = 'rgba(26,22,18,0.9)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = keeper.stayedIn || keeper.leaving ? PALETTE.danger : PALETTE.ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  drawText(ctx, name, x + 3, y + 1, keeper.color === '#c6a15a' ? '#ffd98a' : '#e7dcc6');
  drawText(ctx, verb, x + 3, y + 9, keeper.stayedIn || keeper.leaving ? '#ff9a8a' : '#f59a3c');
}

const SHORT_NAME = {
  hearth: 'HEARTH', lantern: 'LANTERN', smokehouse: 'SMOKEHOUSE',
  cot: 'COT', rick: 'RICK', rack: 'RACK',
};

function buildingLabel(ctx, state, building) {
  const cx = (building.x + building.w / 2) * T;
  const stage = deteriorationStage(state, building);
  if (stage === 'sunk') {
    const side = building.x >= 15 ? 'EAST' : building.x <= 6 ? 'WEST' : 'MIDDLE';
    let text = `${side} ${SHORT_NAME[building.type]} SANK · TOO LOW`;
    if (measureText(text) > 150) text = `${side} ${SHORT_NAME[building.type]} SANK`;
    plate(ctx, text, cx, building.y * T - 13, PALETTE.danger, '#ff9a8a');
  } else if (stage === 'sagging') {
    // Short plates: neighbouring buildings share a row, and the forecast
    // panel carries the full sentence. The plate only has to shout.
    plate(ctx, 'SAGGING', cx, building.y * T - 11, PALETTE.danger, '#ff9a8a');
  } else if (stage === 'low') {
    plate(ctx, 'LOW', cx, building.y * T - 11, PALETTE.lantern, '#f59a3c');
  }
}

function drawGhost(ctx, state) {
  const type = state.ui.chosenBuilding;
  const hover = state.ui.hoverTile;
  if (!type || !hover) return;
  const def = BUILDINGS[type];
  const valid = canBuildAt(state.map, hover.x, hover.y, def.w, def.h);
  const px = hover.x * T;
  const py = hover.y * T;
  ctx.fillStyle = valid ? 'rgba(78,122,53,0.4)' : 'rgba(179,58,43,0.45)';
  ctx.fillRect(px, py, def.w * T, def.h * T);
  ctx.strokeStyle = valid ? '#e7dcc6' : PALETTE.danger;
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, def.w * T - 1, def.h * T - 1);
  ctx.globalAlpha = 0.55;
  drawBuilding(ctx, { type, state: 'built', w: def.w, h: def.h, lit: false, cycleActive: false, progress: 0 }, px, py, 0);
  ctx.globalAlpha = 1;
  if (valid) {
    // The ghost answers the only question that matters on this plot:
    // how many Wetmoon rises would it survive here?
    const rises = ghostRisesLeft(state, type, hover.x, hover.y);
    const text = rises >= 5 ? 'SURVIVES 5+ RISES' : `SURVIVES ${rises} RISE${rises === 1 ? '' : 'S'}`;
    plate(ctx, text, px + (def.w * T) / 2, py - 12, rises <= 1 ? PALETTE.danger : PALETTE.ink, rises <= 1 ? '#ff9a8a' : '#e7dcc6');
  }
}

function drawLanternGlows(ctx, state, animT) {
  for (const b of state.buildings) {
    if (b.type === 'lantern' && b.state === 'built' && b.lit) {
      const cx = b.x * T + 8;
      const cy = b.y * T + 4;
      const flicker = 1 + Math.sin(animT * 7 + b.id) * 0.08;
      for (const [r, a] of [[30, 0.10], [21, 0.14], [13, 0.2]]) {
        ctx.fillStyle = `rgba(245,154,60,${a})`;
        ctx.beginPath();
        ctx.arc(cx, cy, r * flicker, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (b.type === 'hearth' && b.state === 'built' && b.lit) {
      const cx = b.x * T + 16;
      const cy = b.y * T + 20;
      ctx.fillStyle = 'rgba(245,154,60,0.16)';
      ctx.beginPath();
      ctx.arc(cx, cy, 15, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawWaterGauge(ctx, state, animT) {
  const gx = CONFIG.viewW - 9;
  const gy = CONFIG.viewH - 52;
  ctx.fillStyle = 'rgba(26,22,18,0.85)';
  ctx.fillRect(gx - 1, gy - 10, 10, 56);
  for (let i = 0; i <= 5; i++) {
    const y = gy + 40 - i * 8;
    ctx.fillStyle = i <= state.map.waterLevel ? PALETTE.lanternBright : 'rgba(231,220,198,0.35)';
    ctx.fillRect(gx + 1, y, 6, 3);
  }
  drawText(ctx, 'W', gx + 2, gy - 9, '#e7dcc6');
  if (state.ui.wetmoonTomorrow) {
    const bob = Math.sin(animT * 4) > 0 ? 0 : 1;
    drawText(ctx, '↑', gx + 2, gy - 18 - bob, PALETTE.lanternBright);
  }
}

// The crisis forecast banner: shown in-world when the Wetmoon is two
// days out or closer, so the threat reads even in a cropped thumbnail.
function drawForecastBanner(ctx, state) {
  const until = daysUntilWetmoon(state.clock.day);
  if (until > 2 || state.over) return;
  const atRisk = plotsAtRisk(state).length;
  const w = state.map.waterLevel;
  const line1 = until === 1 ? 'WETMOON TOMORROW' : `WETMOON IN ${until} DAYS`;
  const line2 = `WATER +${w} → +${w + 1}${atRisk > 0 ? ` · ${atRisk} AT RISK` : ' · ALL PLOTS CLEAR'}`;
  const bw = Math.max(measureText(line1), measureText(line2)) + 12;
  // Anchored top-left: the peat bogs and their keeper plates own the
  // top-right of the frame.
  const x = 4;
  const y = 4;
  ctx.fillStyle = 'rgba(26,22,18,0.92)';
  ctx.fillRect(x, y, bw, 20);
  ctx.strokeStyle = atRisk > 0 ? PALETTE.danger : PALETTE.lantern;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, 19);
  drawText(ctx, line1, x + 6, y + 2, '#f59a3c');
  drawText(ctx, line2, x + 6, y + 11, atRisk > 0 ? '#ff9a8a' : '#e7dcc6');
}

export function renderWorld(ctx, state, animT) {
  const { zoom, camX, camY } = viewTransform(state);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = PALETTE.water;
  ctx.fillRect(0, 0, CONFIG.viewW, CONFIG.viewH);
  ctx.setTransform(zoom, 0, 0, zoom, -camX * zoom, -camY * zoom);

  for (const tile of state.map.tiles) {
    drawTile(ctx, state.map, tile, tile.x * T, tile.y * T, animT);
  }
  drawContourEdges(ctx, state.map);
  drawDesignations(ctx, state, animT);

  const drawables = [];
  for (const b of state.buildings) {
    drawables.push({ y: (b.y + b.h) * T, kind: 'building', b });
  }
  for (const k of state.keepers) {
    if (!k.gone) drawables.push({ y: k.y * T + 14, kind: 'keeper', k });
  }
  drawables.sort((a, b) => a.y - b.y);

  drawPaths(ctx, state);

  for (const d of drawables) {
    if (d.kind === 'building') {
      drawBuilding(ctx, d.b, d.b.x * T, d.b.y * T, animT, deteriorationStage(state, d.b));
    } else {
      if (state.ui.selectedKeeperId === d.k.id) {
        ctx.strokeStyle = PALETTE.lanternBright;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(d.k.x * T, d.k.y * T + 13, 8, 3.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawKeeper(ctx, d.k, d.k.x * T - 5, d.k.y * T - 7, animT);
    }
  }

  drawGhost(ctx, state);

  for (const b of state.buildings) buildingLabel(ctx, state, b);
  for (const k of state.keepers) {
    if (!k.gone) keeperLabel(ctx, k);
  }

  const [r, g, bl, a] = skyTint(state.clock.phase);
  if (a > 0) {
    ctx.fillStyle = `rgba(${r},${g},${bl},${a})`;
    ctx.fillRect(camX, camY, CONFIG.viewW / zoom, CONFIG.viewH / zoom);
  }
  drawLanternGlows(ctx, state, animT);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawForecastBanner(ctx, state);
  drawWaterGauge(ctx, state, animT);
}
