// Fenkeep — three chains, one stockpile.
//
// Reeds become thatch on the rack, fish and peat become rations in the
// smokehouse, and everything raw starts as a keeper swinging at a tile:
// peat from the dark beds, reeds from the shallows, fish from the
// marked water. A conversion cycle drinks its inputs when it starts
// and pays its outputs when it finishes; a tender standing at the
// building works at trade speed, and a building left switched on with
// nobody home still converts at half rate — the chains slow down, they
// do not stop. Harvesters carry each load to the building that wants
// it most, or to the hearth steps when nothing does.

import { workSpeedFor } from './colonistRoster.js';

export const RECIPES = {
  rack: {
    building: 'rack',
    inputs: { reeds: 2 },
    outputs: { thatch: 1 },
    seconds: 6,
    workKind: 'thatch',
    verb: 'WEAVING',
    waitingVerb: 'NEEDS REEDS',
  },
  smokehouse: {
    building: 'smokehouse',
    inputs: { fish: 1, peat: 1 },
    outputs: { rations: 3 },
    seconds: 7,
    workKind: 'smoke',
    verb: 'SMOKING',
    waitingVerb: 'NEEDS FISH+PEAT',
  },
};

export const HARVEST_YIELDS = {
  peat: { resource: 'peat', workKind: 'peat', verb: 'CUTTING PEAT', carryVerb: 'HAULING PEAT' },
  reeds: { resource: 'reeds', workKind: 'reeds', verb: 'CUTTING REEDS', carryVerb: 'HAULING REEDS' },
  fish: { resource: 'fish', workKind: 'fish', verb: 'FISHING', carryVerb: 'HAULING FISH' },
};

export function recipeFor(buildingType) {
  return RECIPES[buildingType] ?? null;
}

export function inputsAvailable(stocks, recipe) {
  for (const [res, n] of Object.entries(recipe.inputs)) {
    if ((stocks[res] ?? 0) < n) return false;
  }
  return true;
}

export function missingInput(stocks, recipe) {
  for (const [res, n] of Object.entries(recipe.inputs)) {
    if ((stocks[res] ?? 0) < n) return res;
  }
  return null;
}

function payInputs(state, recipe) {
  for (const [res, n] of Object.entries(recipe.inputs)) {
    state.stocks[res] -= n;
  }
}

function payOutputs(state, recipe) {
  for (const [res, n] of Object.entries(recipe.outputs)) {
    state.stocks[res] = (state.stocks[res] ?? 0) + n;
  }
}

// Advance one conversion cycle by dt. Returns 'working' while a cycle
// runs, 'waiting' when the inputs are not in the stockpile, and 'done'
// on the tick a cycle pays out.
export function tickConversion(state, building, keeper, dt) {
  const recipe = recipeFor(building.type);
  if (!recipe) return 'done';
  const rate = keeper ? workSpeedFor(keeper, recipe.workKind) : 0.5;
  if (!building.cycleActive) {
    if (!inputsAvailable(state.stocks, recipe)) return 'waiting';
    payInputs(state, recipe);
    building.cycleActive = true;
    building.progress = 0;
  }
  building.progress += (dt * rate) / recipe.seconds;
  if (building.progress >= 1) {
    building.progress = 0;
    building.cycleActive = false;
    building.cyclesDone = (building.cyclesDone ?? 0) + 1;
    payOutputs(state, recipe);
    return 'done';
  }
  return 'working';
}

const DROP_WANT = { peat: 'rick', reeds: 'rack', fish: 'smokehouse', thatch: 'hearth' };

export function dropPointFor(state, resource) {
  const want = DROP_WANT[resource];
  const standing = state.buildings.filter((b) => b.state === 'built' || b.state === 'sagging');
  const target = standing.find((b) => b.type === want)
    || standing.find((b) => b.type === 'hearth')
    || standing[0];
  if (!target) return { x: 8, y: 6 };
  return { x: target.x, y: target.y + target.h };
}
