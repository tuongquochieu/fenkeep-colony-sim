// Fenkeep — production chains.
//
// Two conversions carry the whole economy: reeds weave into thatch on the
// Reed Rack (thatch unlocks the tall Stilt Cots), and fish plus peat smoke
// into rations in the Smokehouse (raw fish feeds no one). Each conversion
// is a tended cycle with a visible progress bar; a starved chain says
// what it is waiting for in the tender's verb. Harvest yields live here
// too, so the job system reads one table for work and reward.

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
  return RECIPES[buildingType] || null;
}

export function inputsAvailable(stocks, recipe) {
  return Object.entries(recipe.inputs).every(([res, n]) => (stocks[res] ?? 0) >= n);
}

export function missingInput(stocks, recipe) {
  for (const [res, n] of Object.entries(recipe.inputs)) {
    if ((stocks[res] ?? 0) < n) return res;
  }
  return null;
}

// Advance one conversion cycle. A tender works at their trade speed; a
// building left switched on with nobody standing at it still converts at
// half rate — the chains slow down, they do not stop.
// Returns 'working' | 'waiting' | 'done'.
export function tickConversion(state, building, keeper, dt) {
  const recipe = recipeFor(building.type);
  if (!recipe) return 'done';
  const rate = keeper ? workSpeedFor(keeper, recipe.workKind) : 0.5;
  if (building.cycleActive) {
    building.progress += (dt * rate) / recipe.seconds;
    if (building.progress >= 1) {
      building.progress = 0;
      building.cycleActive = false;
      for (const [res, n] of Object.entries(recipe.outputs)) {
        state.stocks[res] = (state.stocks[res] ?? 0) + n;
      }
      building.cyclesDone = (building.cyclesDone ?? 0) + 1;
      return 'done';
    }
    return 'working';
  }
  if (inputsAvailable(state.stocks, recipe)) {
    for (const [res, n] of Object.entries(recipe.inputs)) state.stocks[res] -= n;
    building.cycleActive = true;
    building.progress = 0;
    return 'working';
  }
  return 'waiting';
}

// Where a harvester carries a load: the building that wants it most,
// falling back to the hearth steps as the hamlet's front porch.
export function dropPointFor(state, resource) {
  const want = { peat: 'rick', reeds: 'rack', fish: 'smokehouse', thatch: 'hearth' }[resource];
  const target = state.buildings.find((b) => b.type === want && b.state === 'built')
    || state.buildings.find((b) => b.type === 'hearth' && b.state === 'built')
    || state.buildings.find((b) => b.state === 'built');
  if (!target) return { x: 8, y: 6 };
  return { x: target.x, y: target.y + target.h };
}
