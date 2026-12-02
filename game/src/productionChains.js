// Fenkeep production chains: reeds become thatch on the rack, fish and peat
// become rations in the smokehouse. Every conversion is a tended cycle with
// a visible progress arc; a starved chain says what it is waiting for.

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

// One tend cycle step for a keeper standing at a converter building.
// Returns 'working' | 'waiting' | 'done' so the job system can set verbs.
export function tickConversion(state, building, keeper, dt) {
  const recipe = recipeFor(building.type);
  if (!recipe) return 'done';
  // A tender works the building at their trade speed; left alone it still
  // converts, at half rate — the chains slow down, they do not stop.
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

// Where a harvester carries each resource: the building that wants it most,
// falling back to the hearth steps as the hamlet's front porch.
export function dropPointFor(state, resource) {
  const want = { peat: 'rick', reeds: 'rack', fish: 'smokehouse', thatch: 'hearth' }[resource];
  const target = state.buildings.find((b) => b.type === want && b.state === 'built')
    || state.buildings.find((b) => b.type === 'hearth' && b.state === 'built')
    || state.buildings.find((b) => b.state === 'built');
  if (!target) return { x: 8, y: 6 };
  return { x: target.x, y: target.y + target.h };
}
