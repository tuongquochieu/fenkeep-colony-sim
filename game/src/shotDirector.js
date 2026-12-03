// Fenkeep — staging the four screenshots.
//
// Each shot composes the same grown hamlet at a different hour of its
// life: the cover at dusk on day 18 with lanterns lit, both chains
// turning, the water already up twice and five plots flagged, the
// chains shot deep in the third week with the economy panel open, the
// orders shot on day 11 with the build menu open over a hamlet that
// has visibly grown, a smokehouse ghost on high ground and a cot half
// hammered, and the storm shot on Wetmoon day itself — water at +3,
// rain on the roofs, three plots gone under, lamps lit, nobody
// stopped working. Scenes are built from the game's own verbs —
// standing buildings, real designations, real water rises — then
// frozen, so what the camera sees is what play produces. Keepers are
// staged in the open lanes (the south boardwalk, the east spur, the
// west shore) so their name plates sit over ground, never over roofs.

import { placeStanding, placeBuilding } from './buildMenu.js';
import { orderKeeper, designateHarvest, say } from './haulJobs.js';
import { riseWater } from './waterline.js';
import { assignHousing } from './colonistRoster.js';
import { fastForward } from './simulation.js';
import { findPath } from './pathfind.js';
import { tileAt } from './settlementMap.js';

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

// Switch on one named building's cycle — with two racks standing, the
// cover wants both looms turning at different points in the weave.
function setCycleAt(state, type, x, y, progress) {
  const b = state.buildings.find((bb) => bb.type === type && bb.x === x && bb.y === y);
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
  placeStanding(state, 'lantern', 18, 5);
  placeStanding(state, 'lantern', 7, 5);
  assignHousing(state);
}

// The second building wave: a second reed rack mid-plateau, two more
// stilt cots, a peat rick on the low south-east plot and lanterns on
// the south lane and the east spur. The low rick and the shore lantern
// are the plots the water takes first — the crisis the shots stage.
function growDense(state) {
  placeStanding(state, 'rack', 9, 5);
  placeStanding(state, 'cot', 6, 8);
  placeStanding(state, 'cot', 13, 5);
  placeStanding(state, 'rick', 13, 9);
  placeStanding(state, 'rick', 17, 3);
  placeStanding(state, 'lantern', 5, 10);
  placeStanding(state, 'lantern', 15, 9);
  assignHousing(state);
}

// Boardwalk the hamlet's working lanes: the south lane the keepers
// haul along, the east spur to the peat bogs, and the short link down
// from the smokehouse. Planks read as lived-in ground and give the
// staged keepers open lanes to stand in.
function paveYard(state) {
  const pave = (x, y) => {
    const t = tileAt(state.map, x, y);
    if (t && t.kind === 'ground') t.walkway = true;
  };
  for (let x = 5; x <= 15; x++) pave(x, 10);
  for (let y = 5; y <= 9; y++) pave(15, y);
  for (let x = 13; x <= 15; x++) pave(x, 6);
  for (let y = 8; y <= 10; y++) pave(12, y);
}

// Harvest flags across the working map: both peat bogs, two reed beds
// on the south shore, and a fishing spot — work designated everywhere
// the eye lands, not one flag in a corner.
function plantFlagsMore(state) {
  const spots = [
    tileOfKind(state, 'peat', 20, 3),
    tileOfKind(state, 'peat', 21, 8),
    tileOfKind(state, 'reed', 4, 11),
    tileOfKind(state, 'reed', 10, 11),
  ];
  for (const t of spots) {
    if (t) designateHarvest(state, t.x, t.y);
  }
  const spot = state.map.fishingSpots?.[2] ?? state.map.fishingSpots?.[0];
  if (spot) designateHarvest(state, spot.x, spot.y);
  return { peat: spots[0] ?? null, reed: spots[2] ?? null, spot };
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
  growDense(state);
  paveYard(state);
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  setClock(state, 18, 0.64, 'dusk');
  setStocks(state, { peat: 26, reeds: 20, thatch: 11, fish: 9, rations: 34 });
  state.meters.warmth = 17;
  state.meters.light = 16;
  lightAll(state);
  setCycle(state, 'rack', 0.62);
  setCycleAt(state, 'rack', 9, 5, 0.34);
  setCycle(state, 'smokehouse', 0.48);
  state.ui.chainStrip = true;
  plantFlagsMore(state);
  stage(state, 'BRAM', 17, 9, 'HAULING PEAT', 'peat');
  stage(state, 'NESSA', 4, 9, 'FISHING');
  stage(state, 'ODO', 8, 10, 'HAULING THATCH', 'thatch');
  stage(state, 'MIRA', 12, 9, 'SMOKING', 'fish');
  stage(state, 'SELA', 5, 6, 'WEAVING', 'reeds');
  stage(state, 'TOVIN', 3, 11, 'CUTTING REEDS', 'reeds');
  say(state, 'Dusk on day 18. Lanterns lit, both chains turning, and the Wetmoon comes tomorrow.');
  freeze(state);
}

function composeChains(state) {
  growHamlet(state);
  growDense(state);
  paveYard(state);
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  setClock(state, 17, 0.3, 'day');
  setStocks(state, { peat: 16, reeds: 11, thatch: 6, fish: 5, rations: 22 });
  state.meters.warmth = 15;
  lightAll(state);
  setCycle(state, 'rack', 0.7);
  setCycleAt(state, 'rack', 9, 5, 0.45);
  setCycle(state, 'smokehouse', 0.5);
  state.ui.chainsOpen = true;
  state.ui.chainStrip = true;
  plantFlagsMore(state);
  stage(state, 'BRAM', 17, 8, 'CUTTING PEAT');
  stage(state, 'SELA', 5, 6, 'WEAVING', 'reeds');
  stage(state, 'MIRA', 16, 7, 'SMOKING', 'fish');
  stage(state, 'NESSA', 3, 9, 'HAULING FISH', 'fish');
  stage(state, 'ODO', 11, 9, 'STOKING', 'peat');
  stage(state, 'TOVIN', 9, 10, 'CUTTING REEDS');
  say(state, 'Peat to the hearth, reeds to the rack, fish to the smoke. Every mouth fed.');
  freeze(state);
}

function composeOrders(state) {
  growHamlet(state);
  growDense(state);
  paveYard(state);
  riseWater(state, (t) => say(state, t));
  setClock(state, 11, 0.32, 'day');
  setStocks(state, { peat: 14, reeds: 16, thatch: 8, fish: 3, rations: 18 });
  state.meters.warmth = 15;
  lightAll(state);
  setCycle(state, 'rack', 0.5);
  plantFlagsMore(state);
  const site = placeBuilding(state, 'cot', 9, 9);
  if (site) {
    site.progress = 0.55;
    site.delivered = { thatch: 2 };
    state.ui.selectedBuildingId = site.id;
  }
  state.ui.buildOpen = true;
  state.ui.chosenBuilding = 'smokehouse';
  state.ui.hoverTile = { x: 15, y: 3 };
  state.ui.selectedKeeperId = null;
  stage(state, 'BRAM', 18, 4, 'CUTTING PEAT');
  stage(state, 'ODO', 8, 10, 'HAMMERING');
  stage(state, 'SELA', 5, 6, 'WEAVING', 'reeds');
  stage(state, 'MIRA', 15, 10, 'HAULING FISH', 'fish');
  stage(state, 'NESSA', 3, 9, 'FISHING');
  stage(state, 'TOVIN', 11, 10, 'CUTTING REEDS');
  say(state, 'Day 11 and the hamlet has grown. A cot half hammered, and the ghost counts its rises.');
  freeze(state);
}

function composeStorm(state) {
  growHamlet(state);
  growDense(state);
  paveYard(state);
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  riseWater(state, (t) => say(state, t));
  setClock(state, 19, 0.62, 'dusk');
  setStocks(state, { peat: 3, reeds: 2, thatch: 1, fish: 1, rations: 5 });
  state.meters.warmth = 8;
  state.meters.light = 12;
  lightAll(state);
  setCycle(state, 'rack', 0.4);
  setCycle(state, 'smokehouse', 0.25);
  state.ui.chainStrip = true;
  state.ui.rain = true;
  plantFlagsMore(state);
  stage(state, 'BRAM', 17, 10, 'HAULING PEAT', 'peat');
  stage(state, 'NESSA', 3, 9, 'FISHING');
  stage(state, 'TOVIN', 3, 11, 'CUTTING REEDS', 'reeds');
  stage(state, 'SELA', 8, 9, 'WEAVING', 'reeds');
  stage(state, 'MIRA', 8, 10, 'STOKING');
  stage(state, 'ODO', 14, 11, 'HAULING THATCH', 'thatch');
  say(state, 'Wetmoon day. Rain on the roofs, water at the door, and nobody stops working.');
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
