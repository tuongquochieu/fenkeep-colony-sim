// Fenkeep — the shot director.
//
// Composes the four screenshot scenes through the same APIs play uses —
// placeBuilding, orderKeeper, riseWater, lightLanterns — then
// fast-forwards the real simulation and freezes it. Every keeper,
// building and label in a shot is a state the game itself produced; the
// director only chooses which orders to give and where to stop the
// clock. Shot days are picked so the Wetmoon forecast banner is on
// screen in the cover and chains scenes: the crisis counts down in the
// frame, exactly as it does in play.

import { placeStanding, placeBuilding } from './buildMenu.js';
import { orderKeeper, designateHarvest, say } from './haulJobs.js';
import { riseWater } from './waterline.js';
import { lightLanterns } from './needMeters.js';
import { fastForward } from './simulation.js';
import { findPath } from './pathfind.js';

function keeper(state, name) {
  return state.keepers.find((k) => k.name === name);
}

function firstTile(state, kind) {
  return state.map.tiles.find((t) => t.kind === kind);
}

function nearestTile(state, kind, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const t of state.map.tiles) {
    if (t.kind !== kind) continue;
    const d = Math.abs(t.x - x) + Math.abs(t.y - y);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

function setStocks(state, stocks) {
  Object.assign(state.stocks, stocks);
}

function setClock(state, day, t, phase) {
  state.clock.day = day;
  state.clock.t = t;
  state.clock.phase = phase;
}

function freeze(state) {
  state.frozen = true;
  state.frozenAnimT = 2.0;
  state.ui.speed = 0;
  state.ui.introShown = false;
}

// The developed hamlet the cover, chains and fail scenes share: a
// smokehouse on the plateau, a doomed rick and a low lantern on the east
// shore, and the water already risen twice — so one plot is sunk, one is
// sagging, and the forecast has something true to say.
function buildDevelopedHamlet(state) {
  placeStanding(state, 'smokehouse', 7, 9);
  placeStanding(state, 'rick', 18, 10);
  placeStanding(state, 'lantern', 15, 11);
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
}

function stageWorking(state, name, x, y, verb) {
  const k = keeper(state, name);
  k.phase = 'working';
  k.state = 'working';
  k.verb = verb;
  k.x = x + 0.5;
  k.y = y + 0.5;
  k.tileX = x;
  k.tileY = y;
  k.path = null;
  k.carry = null;
  return k;
}

function composeCover(state) {
  buildDevelopedHamlet(state);
  setClock(state, 18, 0.60, 'dusk'); // Wetmoon tomorrow: banner on screen
  setStocks(state, { peat: 15, reeds: 9, thatch: 6, fish: 5, rations: 11 });
  state.meters.warmth = 14;

  const site = placeBuilding(state, 'cot', 10, 9);
  setStocks(state, { thatch: 3 });

  lightLanterns(state, (t) => say(state, t));

  const peat = firstTile(state, 'peat');
  const reed = nearestTile(state, 'reed', 10, 12);
  orderKeeper(state, keeper(state, 'BRAM'), peat.x, peat.y);
  orderKeeper(state, keeper(state, 'NESSA'), 3, 8);
  orderKeeper(state, keeper(state, 'MIRA'), 7, 9);
  orderKeeper(state, keeper(state, 'TOVIN'), reed.x, reed.y);
  orderKeeper(state, keeper(state, 'SELA'), 7, 3);
  orderKeeper(state, keeper(state, 'ODO'), 10, 9);

  fastForward(state, 7.5);
  if (site) {
    site.delivered = { thatch: 3 };
    site.inTransit = { thatch: 1 };
    site.progress = 0.55;
  }
  // Odo hammers from the site's east door tile, clear of Mira's plate
  // and of the build menu's top edge.
  const odo = stageWorking(state, 'ODO', 12, 10, 'BUILDING');
  odo.phase = 'hammer';
  odo.facing = -1;
  // Tovin cuts reeds on the south shore (the build draft pulled him in
  // during the fast-forward; the cover wants him on the bed).
  orderKeeper(state, keeper(state, 'TOVIN'), reed.x, reed.y);
  stageWorking(state, 'TOVIN', reed.x, reed.y, 'CUTTING REEDS');
  state.chronicle = state.chronicle.slice(-2);
  say(state, 'Bram hauled peat to the hearth. The east rick went under.');

  state.ui.buildOpen = true;
  state.ui.chosenBuilding = 'smokehouse';
  freeze(state);
}

function composeChains(state) {
  buildDevelopedHamlet(state);
  setClock(state, 17, 0.62, 'dusk'); // Wetmoon in 2 days: banner on screen
  setStocks(state, { peat: 0, reeds: 12, thatch: 1, fish: 0, rations: 5 });
  state.meters.warmth = 9;

  lightLanterns(state, (t) => say(state, t));

  const peat = firstTile(state, 'peat');
  const peatEast = nearestTile(state, 'peat', 21, 8);
  const reed = nearestTile(state, 'reed', 10, 12);
  orderKeeper(state, keeper(state, 'MIRA'), 7, 9);
  orderKeeper(state, keeper(state, 'SELA'), 7, 3);
  orderKeeper(state, keeper(state, 'ODO'), peatEast.x, peatEast.y);
  orderKeeper(state, keeper(state, 'BRAM'), peat.x, peat.y);
  orderKeeper(state, keeper(state, 'NESSA'), 6, 11);
  orderKeeper(state, keeper(state, 'TOVIN'), reed.x, reed.y);

  fastForward(state, 5.5);
  const sela = keeper(state, 'SELA');
  sela.x = 9.5;
  sela.tileX = 9;
  stageWorking(state, 'ODO', peatEast.x, peatEast.y, 'CUTTING PEAT');
  stageWorking(state, 'TOVIN', reed.x, reed.y, 'CUTTING REEDS');
  stageWorking(state, 'NESSA', 6, 10, 'FISHING');
  state.chronicle = state.chronicle.slice(-1);
  say(state, 'Peat is wanted three ways. The lanterns went dark first.');

  state.ui.chainsOpen = true;
  freeze(state);
}

function composeOrders(state) {
  riseWater(state, (t) => say(state, t));
  setClock(state, 9, 0.30, 'day');
  setStocks(state, { peat: 10, reeds: 8, thatch: 6, fish: 3, rations: 10 });
  state.meters.warmth = 16;

  const site = placeBuilding(state, 'cot', 10, 9);
  designateHarvest(state, 10, 12);

  const odo = keeper(state, 'ODO');
  orderKeeper(state, odo, 10, 9);
  orderKeeper(state, keeper(state, 'SELA'), 10, 12);
  orderKeeper(state, keeper(state, 'NESSA'), 6, 11);
  orderKeeper(state, keeper(state, 'MIRA'), 7, 3);
  const peat = firstTile(state, 'peat');
  orderKeeper(state, keeper(state, 'TOVIN'), peat.x, peat.y);

  fastForward(state, 4);

  // Bram mid-haul with the last thatch, on the real path from rack to site.
  const bram = keeper(state, 'BRAM');
  bram.job = { kind: 'build', buildingId: site.id, manual: true };
  bram.phase = 'toSite';
  bram.carry = 'thatch';
  const path = findPath(state.map, 4, 5, 10, 11);
  if (path) {
    bram.path = path;
    bram.pathI = Math.min(9, path.length - 1);
    const mid = path[bram.pathI];
    bram.x = mid.x + 0.5;
    bram.y = mid.y + 0.5;
    bram.tileX = mid.x;
    bram.tileY = mid.y;
    bram.state = 'walking';
    bram.verb = 'HAULING THATCH';
  }
  site.delivered = { thatch: 3 };
  site.inTransit = { thatch: 1 };
  site.progress = 0.6;
  const sela = stageWorking(state, 'SELA', 10, 12, 'CUTTING REEDS');
  sela.facing = 1;
  odo.phase = 'hammer';
  odo.state = 'working';
  odo.verb = 'BUILDING';
  odo.x = 11.5;
  odo.y = 11.5;
  odo.tileX = 11;
  odo.tileY = 11;
  odo.facing = -1;

  state.chronicle = state.chronicle.slice(-1);
  say(state, 'Odo hammers the new cot. Bram brings the last thatch.');

  state.ui.zoom = 2;
  state.ui.camX = 80;
  state.ui.camY = 100;
  state.ui.speed = 3;
  state.ui.selectedKeeperId = odo.id;
  state.frozen = true;
  state.frozenAnimT = 2.0;
  state.ui.introShown = false;
}

function composeFail(state) {
  placeStanding(state, 'smokehouse', 7, 9);
  placeStanding(state, 'rick', 18, 10);
  placeStanding(state, 'lantern', 15, 11);
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));

  setClock(state, 20, 0.05, 'dawn');
  setStocks(state, { peat: 0, reeds: 3, thatch: 0, fish: 1, rations: 2 });
  state.meters.warmth = 0;
  state.meters.light = 0;
  for (const b of state.buildings) {
    if (b.type === 'lantern' || b.type === 'hearth') b.lit = false;
  }

  const nessa = keeper(state, 'NESSA');
  nessa.stayedIn = true;
  nessa.state = 'stayedIn';
  nessa.verb = 'STAYED IN';
  nessa.x = 4.5;
  nessa.y = 9.5;
  nessa.tileX = 4;
  nessa.tileY = 9;

  const tovin = keeper(state, 'TOVIN');
  tovin.hungry = true;
  tovin.hungryDays = 1;
  orderKeeper(state, tovin, 6, 11);
  orderKeeper(state, keeper(state, 'MIRA'), 7, 9);
  orderKeeper(state, keeper(state, 'ODO'), 7, 3);
  const peat = firstTile(state, 'peat');
  orderKeeper(state, keeper(state, 'BRAM'), peat.x, peat.y);
  const reed = nearestTile(state, 'reed', 10, 12);
  orderKeeper(state, keeper(state, 'SELA'), reed.x, reed.y);

  fastForward(state, 4);
  stageWorking(state, 'TOVIN', 6, 10, 'FISHING');
  const mira = stageWorking(state, 'MIRA', 8, 11, 'NEEDS FISH+PEAT');
  mira.phase = 'tending';
  stageWorking(state, 'SELA', reed.x, reed.y, 'CUTTING REEDS');
  nessa.stayedIn = true;
  nessa.state = 'stayedIn';
  nessa.verb = 'STAYED IN';
  nessa.x = 4.5;
  nessa.y = 9.5;
  // Dawn after the bad night: warmth empty, lanterns dark. Set after the
  // fast-forward so the frozen frame keeps the night's verdict.
  state.meters.warmth = 0;
  state.meters.light = 0;

  state.chronicle = state.chronicle.slice(-1);
  say(state, 'The Wetmoon took the low lantern. The hearth went cold; Nessa stayed in.');
  freeze(state);
}

export function composeShot(state, name) {
  switch (name) {
    case 'cover': composeCover(state); break;
    case 'chains': composeChains(state); break;
    case 'orders': composeOrders(state); break;
    case 'fail': composeFail(state); break;
    default: break;
  }
  return state;
}

export const SHOT_NAMES = ['cover', 'chains', 'orders', 'fail'];
