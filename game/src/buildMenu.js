// Fenkeep — stakes, ghosts, and the price of a roof.
//
// Placement is a promise the keepers then pay off by hand: a site
// costs nothing the moment it is staked, and every plank of its price
// arrives on a keeper's back out of the stockpile. The ghost under the
// cursor answers the only question that matters on a flooding map —
// how many Wetmoon rises would this building survive on this plot —
// and the menu rows say the same in words: cost, stilt height, and
// what is missing when the stores run short.

import { BUILDINGS, BUILD_ORDER, canAfford, missingText, costText, risesLeft } from './buildingCatalog.js';
import { canBuildAt, plotElevation, tileAt } from './settlementMap.js';
import { say } from './haulJobs.js';
import { bleep } from './soundBleep.js';

let nextBuildingId = 1;

export function createBuilding(state, type, x, y, built = false) {
  const def = BUILDINGS[type];
  const building = {
    id: nextBuildingId++,
    type,
    x,
    y,
    w: def.w,
    h: def.h,
    elevation: plotElevation(state.map, x, y, def.w, def.h),
    state: built ? 'built' : 'site',
    progress: built ? 1 : 0,
    materialsNeeded: built ? {} : { ...def.cost },
    delivered: {},
    inTransit: {},
    // The rack starts switched off: the first reeds a new hamlet cuts
    // should be able to become a smokehouse instead of vanishing into
    // thatch before the player has chosen anything.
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

export function placementValid(state, type, x, y) {
  const def = BUILDINGS[type];
  if (!def) return false;
  return canBuildAt(state.map, x, y, def.w, def.h);
}

export function placeBuilding(state, type, x, y) {
  const def = BUILDINGS[type];
  if (!def || !placementValid(state, type, x, y)) return null;
  const site = createBuilding(state, type, x, y, false);
  say(state, `Stakes go in for a ${def.name.toLowerCase()}.`);
  bleep('click');
  return site;
}

export function placeStanding(state, type, x, y) {
  return createBuilding(state, type, x, y, true);
}

export function ghostRisesLeft(state, type, x, y) {
  const def = BUILDINGS[type];
  const elevation = plotElevation(state.map, x, y, def.w, def.h);
  return risesLeft({ elevation, type }, state.map.waterLevel);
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
      stiltText: `stilts +${def.stiltBonus}`,
      locked: !afford,
      lockText: afford ? '' : missingText(state.stocks, def),
      chosen: state.ui.chosenBuilding === id,
    };
  });
}

export function toggleBuildMenu(state, force = null) {
  state.ui.buildOpen = force === null ? !state.ui.buildOpen : force;
  if (!state.ui.buildOpen) state.ui.chosenBuilding = null;
  return state.ui.buildOpen;
}

export function chooseBuilding(state, type) {
  state.ui.chosenBuilding = state.ui.chosenBuilding === type ? null : type;
  return state.ui.chosenBuilding;
}
