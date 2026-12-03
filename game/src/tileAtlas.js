// Fenkeep — every sprite is drawn with flat rectangles.
//
// The contact sheet shrinks a 384x240 frame to a thumbnail, so each
// sprite is a handful of loud shapes with a hard ink edge: a roof you
// can name at 96 pixels wide, a lantern that reads as a dot of fire.
// Buildings sit on stilts whose height comes from the catalog, and the
// deterioration stage changes the drawing, not just a label: a low plot
// wears a water stain at its base, a sagging one drops three pixels,
// shows cracks, and takes a wash of fen water across its floor.

import { PALETTE } from './worldSeed.js';
import { TILE, isFlooded, floodsNextRise } from './settlementMap.js';

const P = PALETTE;

function box(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function frame(ctx, x, y, w, h) {
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, w - 1, h - 1);
}

function stilts(ctx, px, py, w, drop) {
  const legs = w >= 32 ? [3, 13, 24] : [3, 10];
  for (const off of legs) {
    box(ctx, px + off, py + 22 - drop, 3, 10 + drop, P.timberDark);
  }
}

function waterStain(ctx, px, py, w) {
  box(ctx, px + 1, py + 24, w - 2, 5, P.water);
  box(ctx, px + 1, py + 23, w - 2, 1, P.waterLight);
  box(ctx, px + 3, py + 27, 5, 1, P.waterFoam);
  box(ctx, px + w - 9, py + 26, 5, 1, P.waterFoam);
}

function cracks(ctx, px, py) {
  box(ctx, px + 6, py + 8, 1, 5, P.ink);
  box(ctx, px + 7, py + 11, 3, 1, P.ink);
  box(ctx, px + 22, py + 6, 1, 6, P.ink);
  box(ctx, px + 20, py + 10, 3, 1, P.ink);
}

// ---- tiles ---------------------------------------------------------------

function groundTone(tile) {
  if (tile.elevation >= 3) return P.groundHigh;
  if (tile.elevation === 2) return P.groundMid;
  return P.groundLow;
}

function drawGround(ctx, tile, px, py) {
  box(ctx, px, py, 16, 16, groundTone(tile));
  const seed = tile.tuftSeed ?? 0.5;
  if (seed > 0.45) {
    box(ctx, px + 3 + tile.deco, py + 9, 1, 4, P.reedDark);
    box(ctx, px + 5 + tile.deco, py + 10, 1, 3, P.reed);
  }
  if (seed < 0.2) box(ctx, px + 10, py + 4, 3, 2, P.mud);
  if (tile.walkway) {
    box(ctx, px, py + 5, 16, 6, P.timber);
    box(ctx, px + 2, py + 5, 1, 6, P.timberDark);
    box(ctx, px + 8, py + 5, 1, 6, P.timberDark);
    box(ctx, px + 13, py + 5, 1, 6, P.timberDark);
  }
}

function drawWater(ctx, tile, px, py, animT) {
  box(ctx, px, py, 16, 16, P.water);
  const drift = Math.floor(animT * 2 + tile.deco) % 3;
  box(ctx, px + 2 + drift, py + 5, 5, 1, P.waterLight);
  box(ctx, px + 9 - drift, py + 11, 4, 1, P.waterLight);
  if (tile.deco === 2) box(ctx, px + 6, py + 8, 2, 1, P.waterFoam);
}

function drawReeds(ctx, tile, px, py, animT) {
  box(ctx, px, py, 16, 16, P.groundLow);
  box(ctx, px, py + 12, 16, 4, P.water);
  const sway = Math.sin(animT * 2 + tile.tuftSeed * 9) > 0 ? 1 : 0;
  const stalks = Math.min(6, 2 + Math.floor((tile.stock ?? 4) / 2));
  for (let i = 0; i < stalks; i++) {
    const sx = px + 2 + i * 2 + (i % 2);
    box(ctx, sx + sway, py + 2 + (i % 3), 1, 11, i % 2 ? P.reed : P.reedDark);
    box(ctx, sx + sway, py + 1 + (i % 3), 1, 2, P.reedGold);
  }
}

function drawPeat(ctx, tile, px, py) {
  box(ctx, px, py, 16, 16, P.peatLight);
  box(ctx, px + 1, py + 2, 6, 5, P.peat);
  box(ctx, px + 8, py + 7, 6, 5, P.peat);
  box(ctx, px + 3, py + 11, 5, 4, P.peat);
  if ((tile.stock ?? 0) > 12) box(ctx, px + 11, py + 2, 4, 3, P.peat);
}

export function drawTile(ctx, map, tile, px, py, animT) {
  if (tile.kind === TILE.WATER) drawWater(ctx, tile, px, py, animT);
  else if (tile.kind === TILE.REED) drawReeds(ctx, tile, px, py, animT);
  else if (tile.kind === TILE.PEAT) drawPeat(ctx, tile, px, py);
  else drawGround(ctx, tile, px, py);

  if (tile.kind !== TILE.WATER && isFlooded(map, tile)) {
    ctx.globalAlpha = 0.55;
    box(ctx, px, py, 16, 16, P.water);
    ctx.globalAlpha = 1;
    box(ctx, px + 2, py + 13, 5, 1, P.waterFoam);
  } else if (tile.kind === TILE.GROUND && floodsNextRise(map, tile)) {
    ctx.globalAlpha = 0.3;
    box(ctx, px, py + 11, 16, 5, P.water);
    ctx.globalAlpha = 1;
  }
}

// ---- buildings -----------------------------------------------------------

function roof(ctx, px, py, w, color, dark) {
  box(ctx, px + 1, py + 2, w - 2, 5, color);
  box(ctx, px + 3, py, w - 6, 3, color);
  box(ctx, px + 1, py + 6, w - 2, 1, dark);
  frame(ctx, px + 1, py, w - 2, 7);
}

function walls(ctx, px, py, w, color) {
  box(ctx, px + 2, py + 7, w - 4, 15, color);
  frame(ctx, px + 2, py + 7, w - 4, 15);
}

function smoke(ctx, px, py, animT) {
  for (let i = 0; i < 3; i++) {
    const rise = (animT * 6 + i * 7) % 18;
    ctx.globalAlpha = 0.5 - rise / 50;
    box(ctx, px + Math.sin(animT * 2 + i) * 2, py - rise, 4, 3, '#cfc8ba');
  }
  ctx.globalAlpha = 1;
}

function paintHearth(ctx, px, py, b, animT) {
  roof(ctx, px, py, 32, P.thatch, P.thatchDark);
  walls(ctx, px, py, 32, P.timber);
  box(ctx, px + 13, py + 12, 6, 10, P.ink);
  if (b.lit) {
    const flick = Math.sin(animT * 11) > 0 ? 1 : 0;
    box(ctx, px + 14, py + 15 + flick, 4, 5, P.lantern);
    box(ctx, px + 15, py + 16 + flick, 2, 3, P.lanternBright);
    smoke(ctx, px + 22, py - 2, animT);
  }
  box(ctx, px + 5, py + 10, 3, 3, P.paper);
  box(ctx, px + 24, py + 10, 3, 3, P.paper);
}

function paintLantern(ctx, px, py, b, animT) {
  box(ctx, px + 7, py + 4, 2, 22, P.timberDark);
  box(ctx, px + 3, py + 26, 10, 3, P.timberDark);
  box(ctx, px + 4, py, 8, 3, P.timber);
  frame(ctx, px + 4, py, 8, 3);
  box(ctx, px + 5, py + 3, 6, 7, P.ink);
  if (b.lit) {
    const flick = Math.sin(animT * 9 + px) > -0.4 ? 1 : 0;
    ctx.globalAlpha = 0.35;
    box(ctx, px + 3, py + 2, 10, 9, P.lanternBright);
    ctx.globalAlpha = 1;
    box(ctx, px + 6, py + 4 + flick, 4, 5, P.lantern);
    box(ctx, px + 7, py + 5 + flick, 2, 3, P.lanternBright);
    box(ctx, px + 7, py + 3 + flick, 2, 1, '#fff3c4');
  } else {
    box(ctx, px + 6, py + 4, 4, 5, '#4a4238');
  }
}

function paintSmokehouse(ctx, px, py, b, animT) {
  roof(ctx, px, py, 32, P.timberDark, P.ink);
  walls(ctx, px, py, 32, P.timber);
  box(ctx, px + 4, py + 9, 24, 2, P.timberDark);
  for (let i = 0; i < 4; i++) {
    box(ctx, px + 6 + i * 6, py + 11, 2, 5, P.waterFoam);
  }
  box(ctx, px + 13, py + 17, 6, 5, P.ink);
  if (b.cycleActive) smoke(ctx, px + 10, py - 2, animT);
}

function paintCot(ctx, px, py, b, animT) {
  roof(ctx, px, py, 32, P.thatch, P.thatchDark);
  walls(ctx, px, py, 32, '#a87c50');
  box(ctx, px + 13, py + 13, 6, 9, P.timberDark);
  box(ctx, px + 5, py + 10, 4, 4, P.paper);
  box(ctx, px + 23, py + 10, 4, 4, P.paper);
  box(ctx, px + 5, py + 18, 4, 2, P.reedGold);
}

function paintRick(ctx, px, py, b, animT) {
  box(ctx, px + 2, py + 20, 28, 3, P.timberDark);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4; i++) {
      const bx = px + 4 + i * 7 + (row % 2) * 2;
      const by = py + 15 - row * 5;
      box(ctx, bx, by, 6, 4, P.peat);
      frame(ctx, bx, by, 6, 4);
    }
  }
  box(ctx, px + 4, py + 1, 24, 3, P.thatchDark);
}

function paintRack(ctx, px, py, b, animT) {
  box(ctx, px + 3, py + 4, 2, 20, P.timberDark);
  box(ctx, px + 27, py + 4, 2, 20, P.timberDark);
  box(ctx, px + 3, py + 6, 26, 2, P.timber);
  box(ctx, px + 3, py + 14, 26, 2, P.timber);
  for (let i = 0; i < 5; i++) {
    box(ctx, px + 6 + i * 5, py + 8, 2, 10, i % 2 ? P.reed : P.reedGold);
  }
  if (b.cycleActive) {
    box(ctx, px + 12, py + 18, 8, 3, P.thatch);
    frame(ctx, px + 12, py + 18, 8, 3);
  }
}

const PAINTERS = {
  hearth: paintHearth,
  lantern: paintLantern,
  smokehouse: paintSmokehouse,
  cot: paintCot,
  rick: paintRick,
  rack: paintRack,
};

function paintSite(ctx, b, px, py, animT) {
  const w = b.w * 16;
  box(ctx, px + 2, py + 24, w - 4, 2, P.timberDark);
  for (const off of [3, w - 5]) {
    box(ctx, px + off, py + 8, 2, 18, P.timber);
  }
  box(ctx, px + 3, py + 8, w - 6, 2, P.timber);
  const needed = Object.values(b.materialsNeeded ?? {}).reduce((a, n) => a + n, 0);
  const delivered = Object.values(b.delivered ?? {}).reduce((a, n) => a + n, 0);
  const bundles = needed > 0 ? Math.round((delivered / needed) * 4) : 0;
  for (let i = 0; i < bundles; i++) {
    box(ctx, px + 7 + i * 6, py + 19, 5, 4, P.thatch);
    frame(ctx, px + 7 + i * 6, py + 19, 5, 4);
  }
  drawProgressArc(ctx, px + w / 2, py + 12, b.progress ?? 0);
}

function paintSunk(ctx, b, px, py, animT) {
  const w = b.w * 16;
  ctx.globalAlpha = 0.85;
  roof(ctx, px, py + 14, w, P.thatchDark, P.ink);
  ctx.globalAlpha = 1;
  box(ctx, px + 4, py + 24, 6, 1, P.waterFoam);
  box(ctx, px + w - 12, py + 26, 7, 1, P.waterFoam);
  box(ctx, px + 8, py + 10, 2, 6, P.timberDark);
}

export function drawBuilding(ctx, building, px, py, animT, stage = 'sound') {
  const w = building.w * 16;
  if (building.state === 'sunk') {
    paintSunk(ctx, building, px, py, animT);
    return;
  }
  if (building.state === 'site') {
    paintSite(ctx, building, px, py, animT);
    return;
  }
  const sagging = stage === 'sagging' || building.state === 'sagging';
  const drop = sagging ? 3 : 0;
  stilts(ctx, px, py, w, drop);
  const paint = PAINTERS[building.type] ?? paintCot;
  paint(ctx, px, py + drop, building, animT);
  if (building.cycleActive) {
    drawProgressArc(ctx, px + w - 4, py + drop + 4, building.progress ?? 0);
  }
  if (sagging) {
    cracks(ctx, px, py + drop);
    ctx.globalAlpha = 0.5;
    box(ctx, px + 2, py + 18 + drop, w - 4, 5, P.water);
    ctx.globalAlpha = 1;
    box(ctx, px + 4, py + 24 + drop, 6, 1, P.waterFoam);
    box(ctx, px + w - 11, py + 23 + drop, 6, 1, P.waterFoam);
  } else if (stage === 'low') {
    waterStain(ctx, px, py, w);
  }
}

export function drawProgressArc(ctx, cx, cy, progress) {
  ctx.strokeStyle = P.paper;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, progress)));
  ctx.stroke();
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
  ctx.stroke();
}

// ---- yard props ----------------------------------------------------------
//
// The clutter of a working hamlet, drawn at each building's feet: thatch
// bundles by the rack, peat stacks by the rick and hearth, fish crates
// and ration sacks by the smokehouse, a barrel by each cot. Pile counts
// derive from the building id, so every seed grows the same yard and a
// screenshot never depends on a coin flip. Props hug the footprint's
// south corners so the cycle bar across the middle stays readable.

function thatchBundle(ctx, x, y) {
  box(ctx, x, y, 6, 4, P.thatch);
  frame(ctx, x, y, 6, 4);
  box(ctx, x + 2, y, 1, 4, P.thatchDark);
}

function peatStack(ctx, x, y, rows) {
  for (let r = 0; r < rows; r++) {
    box(ctx, x + (r % 2) * 2, y - r * 3, 7, 3, P.peat);
    frame(ctx, x + (r % 2) * 2, y - r * 3, 7, 3);
  }
}

function reedSheaf(ctx, x, y) {
  box(ctx, x, y, 1, 7, P.reed);
  box(ctx, x + 2, y - 1, 1, 8, P.reedDark);
  box(ctx, x + 4, y, 1, 7, P.reed);
  box(ctx, x + 2, y - 2, 1, 2, P.reedGold);
  box(ctx, x, y + 4, 5, 1, P.thatchDark);
}

function fishCrate(ctx, x, y) {
  box(ctx, x, y, 8, 5, P.timber);
  frame(ctx, x, y, 8, 5);
  box(ctx, x + 1, y + 1, 4, 2, P.waterFoam);
  box(ctx, x + 5, y + 2, 2, 2, P.waterLight);
}

function rationSack(ctx, x, y) {
  box(ctx, x, y, 5, 6, P.paper);
  frame(ctx, x, y, 5, 6);
  box(ctx, x + 1, y + 2, 3, 2, P.lantern);
}

function logPile(ctx, x, y) {
  box(ctx, x, y + 3, 9, 2, P.timberDark);
  box(ctx, x + 1, y + 1, 8, 2, P.timber);
  box(ctx, x + 8, y + 1, 2, 2, P.reedGold);
}

function barrel(ctx, x, y) {
  box(ctx, x, y, 5, 7, P.timberDark);
  frame(ctx, x, y, 5, 7);
  box(ctx, x, y + 2, 5, 1, P.ink);
  box(ctx, x + 1, y + 1, 3, 1, P.waterLight);
}

export function drawYardProps(ctx, building, px, py) {
  if (building.state === 'sunk' || building.state === 'site') return;
  const w = building.w * 16;
  const groundY = py + 28;
  const piles = 2 + (building.id % 3);
  switch (building.type) {
    case 'rack':
      for (let i = 0; i < piles; i++) thatchBundle(ctx, px + 1 + i * 2, groundY - 4 - (i % 2) * 3);
      reedSheaf(ctx, px + w - 7, groundY - 7);
      break;
    case 'rick':
      peatStack(ctx, px + 1, groundY - 3, piles);
      peatStack(ctx, px + w - 10, groundY - 3, 2);
      break;
    case 'smokehouse':
      fishCrate(ctx, px + 1, groundY - 5);
      rationSack(ctx, px + w - 7, groundY - 6);
      if (piles > 2) fishCrate(ctx, px + w - 16, groundY - 5);
      break;
    case 'hearth':
      peatStack(ctx, px + 1, groundY - 3, piles);
      logPile(ctx, px + w - 11, groundY - 5);
      break;
    case 'cot':
      barrel(ctx, px + 1, groundY - 7);
      reedSheaf(ctx, px + w - 7, groundY - 7);
      break;
    case 'lantern':
      peatStack(ctx, px + 9, groundY - 3, 2);
      break;
    default:
      break;
  }
}

// ---- icons and keepers ---------------------------------------------------

export function drawResourceIcon(ctx, resource, x, y) {
  if (resource === 'peat') {
    box(ctx, x, y + 2, 6, 4, P.peat);
    frame(ctx, x, y + 2, 6, 4);
  } else if (resource === 'reeds') {
    box(ctx, x + 1, y, 1, 7, P.reed);
    box(ctx, x + 3, y, 1, 7, P.reedDark);
    box(ctx, x + 5, y, 1, 7, P.reed);
    box(ctx, x + 3, y - 1, 1, 2, P.reedGold);
  } else if (resource === 'thatch') {
    box(ctx, x, y + 2, 7, 4, P.thatch);
    frame(ctx, x, y + 2, 7, 4);
    box(ctx, x + 3, y + 2, 1, 4, P.thatchDark);
  } else if (resource === 'fish') {
    box(ctx, x, y + 2, 5, 3, P.waterFoam);
    box(ctx, x + 5, y + 1, 2, 5, P.waterLight);
    box(ctx, x + 1, y + 3, 1, 1, P.ink);
  } else if (resource === 'rations') {
    box(ctx, x, y + 1, 6, 5, P.paper);
    frame(ctx, x, y + 1, 6, 5);
    box(ctx, x + 2, y + 3, 2, 2, P.lantern);
  }
}

export function drawKeeper(ctx, keeper, px, py, animT) {
  const bob = keeper.state === 'walking' ? Math.abs(Math.sin(keeper.walkPhase * 6)) * 1.5 : 0;
  const top = py - bob;
  box(ctx, px - 3, py + 8, 7, 2, 'rgba(0,0,0,0.25)');
  if (keeper.state === 'working') {
    // A lantern-gold ring at the feet of anyone mid-job, so work in
    // progress reads at thumbnail size.
    const pulse = 0.55 + Math.sin(animT * 5 + px) * 0.2;
    ctx.strokeStyle = `rgba(245,154,60,${pulse.toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(px, py + 9, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  box(ctx, px - 2, top + 4, 5, 5, keeper.color);
  frame(ctx, px - 2, top + 4, 5, 5);
  box(ctx, px - 2, top, 5, 4, keeper.skin);
  frame(ctx, px - 2, top, 5, 4);
  box(ctx, px - 2, top - 1, 5, 2, keeper.color);
  const eyeX = keeper.facing >= 0 ? px + 1 : px - 1;
  box(ctx, eyeX, top + 2, 1, 1, P.ink);
  if (keeper.state === 'walking') {
    const stride = Math.sin(keeper.walkPhase * 6) > 0 ? 1 : -1;
    box(ctx, px - 2 + stride, top + 9, 2, 3, P.ink);
    box(ctx, px + 1 - stride, top + 9, 2, 3, P.ink);
  } else {
    box(ctx, px - 2, top + 9, 2, 3, P.ink);
    box(ctx, px + 1, top + 9, 2, 3, P.ink);
  }
  if (keeper.state === 'working') {
    const swing = Math.sin(keeper.swingPhase * 7) > 0 ? 2 : 0;
    box(ctx, px + 3, top + 3 + swing, 2, 4, P.timberDark);
  }
  if (keeper.carry) {
    drawResourceIcon(ctx, keeper.carry, px - 3, top - 7);
  }
  if (keeper.hungry) {
    box(ctx, px + 4, top - 4, 2, 2, P.danger);
  }
}
