// Fenkeep — the waterline.
//
// The marsh breathes. Every sixth dawn the Wetmoon lifts the water one
// tile. A building whose plot plus stilts no longer clears the water
// first sags — a visible, labelled warning, stilts in the water and
// cracks in the walls — then sinks at the next rise. Nothing here is a
// surprise: the forecast counts the days and names the plots at risk,
// and deterioration shows on the building before it goes.

import { BUILDINGS, safeLevel, risesLeft } from './buildingCatalog.js';
import { assignHousing } from './colonistRoster.js';

export function riseWater(state, chronicle) {
  state.map.waterLevel += 1;
  const w = state.map.waterLevel;
  chronicle(`The Wetmoon lifts the water. The fen stands at +${w}.`);
  for (const b of state.buildings) {
    if (b.state === 'sunk') continue;
    if (w > safeLevel(b)) {
      if (b.state === 'sagging') {
        sinkBuilding(state, b, chronicle);
      } else {
        b.state = 'sagging';
        chronicle(`${plotName(b)} sags in the water. One more rise takes it.`);
      }
    }
  }
  assignHousing(state);
}

export function plotName(building) {
  const def = BUILDINGS[building.type];
  const side = building.x >= 15 ? 'East' : building.x <= 6 ? 'West' : 'Middle';
  return `The ${side.toLowerCase()} ${def.name.toLowerCase()}`;
}

// Deterioration stage for rendering and warnings:
//   'sound'   — clears the next rise comfortably
//   'low'     — the next rise will make it sag (amber warning)
//   'sagging' — already in the water; one more rise sinks it
//   'sunk'    — gone
export function deteriorationStage(state, building) {
  if (building.state === 'sunk') return 'sunk';
  if (building.state === 'sagging') return 'sagging';
  if (building.state !== 'built') return 'sound';
  return risesLeft(building, state.map.waterLevel) <= 1 ? 'low' : 'sound';
}

// Buildings the next Wetmoon rise will sag or sink — the forecast count.
export function plotsAtRisk(state) {
  return state.buildings.filter((b) => {
    const stage = deteriorationStage(state, b);
    return stage === 'low' || stage === 'sagging';
  });
}

export function sinkBuilding(state, building, chronicle) {
  building.state = 'sunk';
  building.sunkDay = state.clock.day;
  const def = BUILDINGS[building.type];
  let extra = '';
  if (def.stores === 'peat') {
    const lost = Math.min(state.stocks.peat, 9);
    state.stocks.peat -= lost;
    if (lost > 0) extra = ` ${lost} peat lost with it.`;
  }
  chronicle(`${plotName(building)} went under.${extra}`);
  for (const k of state.keepers) {
    if (k.job && k.job.buildingId === building.id) {
      k.job = null;
      k.state = 'idle';
      k.verb = 'WAITING';
      k.path = null;
    }
  }
  assignHousing(state);
}

export function saggingBuildings(state) {
  return state.buildings.filter((b) => b.state === 'sagging');
}

export function standingBuildings(state, type = null) {
  return state.buildings.filter(
    (b) => b.state !== 'sunk' && (type === null || b.type === type),
  );
}

export function builtBuildings(state, type = null) {
  // Sagging buildings still stand and work; only sunk ones are gone.
  return state.buildings.filter(
    (b) => (b.state === 'built' || b.state === 'sagging') && (type === null || b.type === type),
  );
}
