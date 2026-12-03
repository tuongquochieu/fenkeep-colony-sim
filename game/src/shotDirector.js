// Fenkeep — staging the four screenshots.
//
// Each shot composes the same hamlet at a different hour of its life:
// the cover at dawn on day 12 with every chain turning and the Wetmoon
// due tomorrow, the chains shot deep in the third week with the water
// already up twice and three plots at risk, the orders shot with the
// build menu open, a smokehouse ghost on high ground and a cot half
// hammered, and the storm shot on Wetmoon day itself — water at +3, one
// lantern post gone under, lamps lit, nobody stopped working. Scenes
// are built from the game's own verbs — standing buildings, real
// designations, real water rises — then frozen, so what the camera
// sees is what play produces.

import { placeStanding, placeBuilding } from './buildMenu.js';
import { orderKeeper, designateHarvest, say } from './haulJobs.js';
import { riseWater } from './waterline.js';
import { assignHousing } from './colonistRoster.js';
import { fastForward } from './simulation.js';
import { findPath } from './pathfind.js';

function keeperNamed(state, name) {
  return state.keepers.find((k) => k.name === name);
}

function tileOfKind(state, kind, fromX, fromY) {
  let best = null;
  let bestDist = Infinity;
  for (const t of state.map.tiles) {
    if (t.kind !== kind) continue;
    if (kind !== 'water' && (t.stock ?? 0) <= 0) continue;
    const dist = Math.abs(t.x - fromX) + Math.abs(t.y - fromY);
    if (dist < bestDist) {
      bestDist = dist;
      best = t;
    }
  }
  return best;
}

function setStocks(state, stocks) {
  for (const [res, n] of Object.entries(stocks)) state.stocks[res] = n;
}

function setClock(state, day, t, phase) {
  state.clock.day = day;
  state.clock.t = t;
  state.clock.phase = phase;
}

function freeze(state) {
  state.frozen = true;
  state.frozenAnimT = 2.0;
  state.ui.introShown = false;
}

function stage(state, name, x, y, verb, carry = null) {
  const k = keeperNamed(state, name);
  if (!k) return;
  k.x = x + 0.5;
  k.y = y + 0.5;
  k.tileX = x;
  k.tileY = y;
  k.job = null;
  k.path = null;
  k.state = 'working';
  k.verb = verb;
  k.carry = carry;
  k.swingPhase = 1.2;
}

function setCycle(state, type, progress) {
  const b = state.buildings.find((bb) => bb.type === type);
  if (!b) return;
  b.tended = true;
  b.cycleActive = true;
  b.progress = progress;
}

function lightAll(state) {
  for (const b of state.buildings) {
    if (b.type === 'hearth' || (b.type === 'lantern' && b.state !== 'sunk')) b.lit = true;
  }
}

// The grown hamlet every late shot shares: smokehouse and a third cot
// on the east plateau, two extra lanterns, six beds for six keepers.
function growHamlet(state) {
  placeStanding(state, 'smokehouse', 13, 7);
  placeStanding(state, 'cot', 13, 3);
  placeStanding(state, 'lantern', 16, 6);
  placeStanding(state, 'lantern', 7, 5);
  assignHousing(state);
}

function plantFlags(state) {
  const peat = tileOfKind(state, 'peat', 6, 10);
  const reed = tileOfKind(state, 'reed', 4, 9);
  if (peat) designateHarvest(state, peat.x, peat.y);
  if (reed) designateHarvest(state, reed.x, reed.y);
  const spot = state.map.fishingSpots?.[0];
  if (spot) designateHarvest(state, spot.x, spot.y);
  return { peat, reed, spot };
}

function composeCover(state) {
  growHamlet(state);
  riseWater(state, (t) => say(state, t));
  setClock(state, 12, 0.06, 'dawn');
  setStocks(state, { peat: 24, reeds: 18, thatch: 9, fish: 8, rations: 30 });
  state.meters.warmth = 18;
  state.meters.light = 14;
  lightAll(state);
  setCycle(state, 'rack', 0.55);
  setCycle(state, 'smokehouse', 0.35);
  state.ui.chainStrip = true;
  const { peat } = plantFlags(state);
  if (peat) stage(state, 'BRAM', 18, 9, 'HAULING PEAT', 'peat');
  stage(state, 'NESSA', 3, 7, 'FISHING');
  stage(state, 'ODO', 8, 10, 'HAULING THATCH', 'thatch');
  stage(state, 'MIRA', 13, 10, 'SMOKING');
  stage(state, 'SELA', 6, 5, 'WEAVING');
  stage(state, 'TOVIN', 3, 11, 'CUTTING REEDS');
  say(state, 'Dawn on day 12. Stores full, both chains turning, and the Wetmoon comes tomorrow.');
  freeze(state);
}

function composeChains(state) {
  growHamlet(state);
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  setClock(state, 17, 0.3, 'day');
  setStocks(state, { peat: 16, reeds: 11, thatch: 6, fish: 5, rations: 22 });
  state.meters.warmth = 15;
  lightAll(state);
  setCycle(state, 'rack', 0.7);
  setCycle(state, 'smokehouse', 0.45);
  state.ui.chainsOpen = true;
  state.ui.chainStrip = true;
  const { peat } = plantFlags(state);
  if (peat) stage(state, 'BRAM', 18, 8, 'CUTTING PEAT');
  stage(state, 'SELA', 6, 5, 'WEAVING');
  stage(state, 'MIRA', 15, 10, 'SMOKING');
  stage(state, 'NESSA', 10, 9, 'HAULING FISH', 'fish');
  stage(state, 'ODO', 10, 5, 'STOKING');
  stage(state, 'TOVIN', 3, 9, 'CUTTING REEDS');
  say(state, 'Peat to the hearth, reeds to the rack, fish to the smoke. Every mouth fed.');
  freeze(state);
}

function composeOrders(state) {
  setClock(state, 5, 0.32, 'day');
  setStocks(state, { peat: 9, reeds: 12, thatch: 6, fish: 2, rations: 12 });
  plantFlags(state);
  const site = placeBuilding(state, 'cot', 13, 7);
  if (site) {
    site.progress = 0.55;
    site.delivered = { thatch: 2 };
    state.ui.selectedBuildingId = site.id;
  }
  state.ui.buildOpen = true;
  state.ui.chosenBuilding = 'smokehouse';
  state.ui.hoverTile = { x: 11, y: 5 };
  state.ui.selectedKeeperId = null;
  const { peat } = plantFlags(state);
  if (peat) stage(state, 'BRAM', peat.x, peat.y, 'CUTTING PEAT');
  stage(state, 'ODO', 13, 10, 'HAMMERING');
  stage(state, 'SELA', 6, 5, 'WEAVING');
  stage(state, 'MIRA', 10, 9, 'HAULING FISH', 'fish');
  stage(state, 'NESSA', 3, 7, 'FISHING');
  stage(state, 'TOVIN', 2, 9, 'CUTTING REEDS');
  say(state, 'A cot half hammered, and the smokehouse ghost already counting its rises.');
  freeze(state);
}

function composeStorm(state) {
  growHamlet(state);
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  setClock(state, 19, 0.62, 'dusk');
  setStocks(state, { peat: 3, reeds: 2, thatch: 1, fish: 1, rations: 5 });
  state.meters.warmth = 8;
  state.meters.light = 12;
  lightAll(state);
  setCycle(state, 'rack', 0.4);
  const { peat } = plantFlags(state);
  if (peat) stage(state, 'BRAM', 12, 9, 'HAULING PEAT', 'peat');
  stage(state, 'NESSA', 2, 6, 'FISHING');
  stage(state, 'TOVIN', 3, 11, 'CUTTING REEDS');
  stage(state, 'SELA', 4, 8, 'WEAVING');
  stage(state, 'MIRA', 11, 5, 'STOKING');
  stage(state, 'ODO', 18, 9, 'HAULING THATCH', 'thatch');
  say(state, 'Wetmoon day. Water at the door, lamps lit, and nobody stops working.');
  freeze(state);
}

export function composeShot(state, name) {
  switch (name) {
    case 'cover':
      composeCover(state);
      break;
    case 'chains':
      composeChains(state);
      break;
    case 'orders':
      composeOrders(state);
      break;
    case 'storm':
      composeStorm(state);
      break;
    default:
      freeze(state);
  }
}

export const SHOT_NAMES = ['cover', 'chains', 'orders', 'storm'];
