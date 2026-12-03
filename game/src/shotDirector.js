// Fenkeep — staging the four screenshots.
//
// Each shot composes the same hamlet at a different hour of its life:
// the cover at dusk with every chain turning, the chains shot deep in
// the third week with the water already up twice, the orders shot with
// the build menu open and a ghost plot under the cursor, and the fail
// shot on the night the lanterns went out. Scenes are built from the
// game's own verbs — standing buildings, real designations, real water
// rises — then frozen, so what the camera sees is what play produces.

import { placeStanding, placeBuilding } from './buildMenu.js';
import { orderKeeper, designateHarvest, say } from './haulJobs.js';
import { riseWater } from './waterline.js';
import { lightLanterns } from './needMeters.js';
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

function growHamlet(state) {
  placeStanding(state, 'smokehouse', 13, 7);
  placeStanding(state, 'cot', 13, 3);
  placeStanding(state, 'lantern', 16, 6);
  setStocks(state, { peat: 14, reeds: 9, thatch: 5, fish: 3, rations: 16 });
  state.meters.warmth = 16;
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
  setClock(state, 9, 0.64, 'dusk');
  const { peat, reed, spot } = plantFlags(state);
  lightLanterns(state, (t) => say(state, t));
  const hearth = state.buildings.find((b) => b.type === 'hearth');
  if (hearth) hearth.lit = true;
  if (peat) stage(state, 'BRAM', peat.x, peat.y, 'CUTTING PEAT');
  if (spot) stage(state, 'NESSA', spot.x + 1, spot.y, 'FISHING');
  stage(state, 'ODO', 12, 10, 'HAULING THATCH', 'thatch');
  stage(state, 'MIRA', 14, 9, 'SMOKING');
  stage(state, 'SELA', 5, 5, 'WEAVING');
  if (reed) stage(state, 'TOVIN', reed.x, reed.y, 'CUTTING REEDS');
  say(state, 'Dusk on day 9. Lanterns lit, the rack weaving, the fen holding its breath.');
  freeze(state);
}

function composeChains(state) {
  growHamlet(state);
  setClock(state, 17, 0.3, 'day');
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  fastForward(state, 20);
  setStocks(state, { peat: 11, reeds: 6, thatch: 3, fish: 2, rations: 13 });
  state.ui.chainsOpen = true;
  const { peat, reed } = plantFlags(state);
  if (peat) stage(state, 'BRAM', peat.x, peat.y, 'CUTTING PEAT');
  stage(state, 'SELA', 5, 5, 'WEAVING');
  stage(state, 'MIRA', 14, 9, 'SMOKING');
  stage(state, 'NESSA', 4, 8, 'HAULING FISH', 'fish');
  stage(state, 'ODO', 11, 5, 'STOKING');
  if (reed) stage(state, 'TOVIN', reed.x, reed.y, 'HAULING REEDS', 'reeds');
  const smoke = state.buildings.find((b) => b.type === 'smokehouse');
  if (smoke) smoke.cycleActive = true;
  const rack = state.buildings.find((b) => b.type === 'rack');
  if (rack) {
    rack.tended = true;
    rack.cycleActive = true;
  }
  say(state, 'Peat to the hearth, reeds to the rack, fish to the smoke. Every mouth fed.');
  freeze(state);
}

function composeOrders(state) {
  setClock(state, 5, 0.32, 'day');
  setStocks(state, { peat: 9, reeds: 12, thatch: 2, fish: 1, rations: 10 });
  plantFlags(state);
  placeBuilding(state, 'smokehouse', 13, 7);
  state.ui.buildOpen = true;
  state.ui.chosenBuilding = 'cot';
  state.ui.hoverTile = { x: 16, y: 3 };
  const bram = keeperNamed(state, 'BRAM');
  if (bram) {
    state.ui.selectedKeeperId = bram.id;
    const peat = tileOfKind(state, 'peat', 6, 10);
    if (peat) orderKeeper(state, bram, peat.x, peat.y);
  }
  const odo = keeperNamed(state, 'ODO');
  if (odo) orderKeeper(state, odo, 13, 7);
  fastForward(state, 6);
  stage(state, 'SELA', 5, 5, 'WEAVING');
  say(state, 'Stakes go in for a smokehouse. The rack is weaving the cot roof.');
  freeze(state);
}

function composeFail(state) {
  growHamlet(state);
  setClock(state, 19, 0.8, 'night');
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  fastForward(state, 30);
  setStocks(state, { peat: 0, reeds: 1, thatch: 0, fish: 0, rations: 2 });
  state.meters.warmth = 2;
  state.meters.light = 0;
  for (const b of state.buildings) {
    if (b.type === 'lantern' || b.type === 'hearth') b.lit = false;
  }
  for (const k of state.keepers) {
    k.job = null;
    k.path = null;
    k.state = 'resting';
    k.verb = 'RESTING';
    k.hungry = true;
    k.mood = 'MISERABLE';
  }
  const restSpots = { BRAM: [5, 9], NESSA: [7, 9], TOVIN: [11, 9], SELA: [14, 5], MIRA: [9, 8] };
  for (const k of state.keepers) {
    const spot = restSpots[k.name];
    if (!spot) continue;
    k.x = spot[0] + 0.5;
    k.y = spot[1] + 0.5;
    k.tileX = spot[0];
    k.tileY = spot[1];
  }
  stage(state, 'ODO', 9, 6, 'WAITING');
  const odo = keeperNamed(state, 'ODO');
  if (odo) odo.state = 'idle';
  say(state, 'No peat, no light. The paths are dark and the water is at the door.');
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
    case 'fail':
      composeFail(state);
      break;
    default:
      freeze(state);
  }
}

export const SHOT_NAMES = ['cover', 'chains', 'orders', 'fail'];
