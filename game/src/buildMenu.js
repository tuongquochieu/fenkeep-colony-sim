// Fenkeep build menu: choosing a building, previewing its ghost on a plot,
// and raising a construction site that keepers then haul materials to and
// hammer up. placeBuilding is the real API — the shot director composes its
// hamlet through the same call the player's clicks make.

import { BUILDINGS, BUILD_ORDER, canAfford, missingText, payCost, costText } from './buildingCatalog.js';
import { canBuildAt, plotElevation, tileAt } from './settlementMap.js';
import { say } from './haulJobs.js';
import { bleep } from './soundBleep.js';

let nextBuildingId = 1;

export function createBuilding(state, type, x, y, built = false) {
  const def = BUILDINGS[type];
  const building = {
    id: nextBuildingId++,
    type,
    x, y,
    w: def.w,
    h: def.h,
    elevation: plotElevation(state.map, x, y, def.w, def.h),
    state: built ? 'built' : 'site',
    progress: built ? 1 : 0,
    materialsNeeded: built ? {} : { ...def.cost },
    delivered: {},
    inTransit: {},
    // tended is the building's switch: on means it burns, lights or
    // converts. The rack starts off so the first reeds can become a
    // smokehouse instead of vanishing into thatch.
    tended: type !== 'rack',
    tenderId: null,
    lit: false,
    burnTimer: 0,
    cycleActive: false,
    cyclesDone: 0,
    sunkDay: null,
  };
  for (let dy = 0; dy < def.h; dy++) {
    for (let dx = 0; dx < def.w; dx++) {
      const t = tileAt(state.map, x + dx, y + dy);
      if (t) t.buildingId = building.id;
    }
  }
  state.buildings.push(building);
  return building;
}

// Player placement: checks the plot and the stores, stakes the site, and
// lets the build job haul each piece out of stock (fetching is what pays),
// so a site's cost is time and stock together.
export function placeBuilding(state, type, x, y) {
  const def = BUILDINGS[type];
  if (!def) return null;
  if (!canBuildAt(state.map, x, y, def.w, def.h)) return null;
  if (!canAfford(state.stocks, def)) return null;
  const site = createBuilding(state, type, x, y, false);
  site.materialsNeeded = { ...def.cost };
  say(state, `Stakes go in for a ${def.name.toLowerCase()}.`);
  bleep('click');
  return site;
}

// Direct placement for the starting hamlet and shot composition: the same
// building record, already standing, no cost paid.
export function placeStanding(state, type, x, y) {
  return createBuilding(state, type, x, y, true);
}

export function placementValid(state, type, x, y) {
  const def = BUILDINGS[type];
  if (!def) return false;
  return canBuildAt(state.map, x, y, def.w, def.h) && canAfford(state.stocks, def);
}

export function buildMenuRows(state) {
  return BUILD_ORDER.map((id) => {
    const def = BUILDINGS[id];
    const afford = canAfford(state.stocks, def);
    return {
      id,
      name: def.name,
      icon: def.icon,
      color: def.color,
      cost: costText(def),
      blurb: def.blurb,
      locked: !afford,
      lockText: afford ? '' : missingText(state.stocks, def),
      chosen: state.ui.chosenBuilding === id,
    };
  });
}

export function toggleBuildMenu(state, force = null) {
  state.ui.buildOpen = force !== null ? force : !state.ui.buildOpen;
  if (!state.ui.buildOpen) state.ui.chosenBuilding = null;
  return state.ui.buildOpen;
}

export function chooseBuilding(state, type) {
  state.ui.chosenBuilding = state.ui.chosenBuilding === type ? null : type;
  return state.ui.chosenBuilding;
}
