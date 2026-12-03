// Fenkeep — the water keeps its appointments.
//
// Every sixth dawn the Wetmoon lifts the fen by one tile. A building
// survives a rise while its plot elevation plus its stilt height still
// clears the new level; the first rise that passes it leaves it
// sagging — dropped, cracked, one more rise from gone — and the next
// one takes it under. The forecast reads the same arithmetic forward:
// a plot is at risk when the coming rise would sag or sink it, and the
// chronicle names those plots the night before, while there is still
// time to haul the last thatch uphill.

import { BUILDINGS, safeLevel, risesLeft } from './buildingCatalog.js';
import { assignHousing } from './colonistRoster.js';

const TYPE_NOUN = {
  hearth: 'hearth hall',
  lantern: 'lantern post',
  smokehouse: 'smokehouse',
  cot: 'stilt cot',
  rick: 'peat rick',
  rack: 'reed rack',
};

export function plotName(building) {
  const where = building.x < 8 ? 'west' : building.x < 16 ? 'middle' : 'east';
  return `The ${where} ${TYPE_NOUN[building.type] ?? building.type}`;
}

// 'sound' clears the next rise, 'low' sags at it, 'sagging' sinks at
// it, 'sunk' is already gone. Sites report 'sound' — stakes do not sag.
export function deteriorationStage(state, building) {
  if (building.state === 'sunk') return 'sunk';
  if (building.state === 'sagging') return 'sagging';
  if (building.state !== 'built') return 'sound';
  const left = risesLeft(building, state.map.waterLevel);
  return left <= 1 ? 'low' : 'sound';
}

export function plotsAtRisk(state) {
  return state.buildings.filter((b) => {
    const stage = deteriorationStage(state, b);
    return stage === 'low' || stage === 'sagging';
  });
}

export function sinkBuilding(state, building, chronicle) {
  building.state = 'sunk';
  building.sunkDay = state.clock.day;
  building.lit = false;
  building.tenderId = null;
  chronicle(`${plotName(building)} went under. Only the roof shows.`);
  assignHousing(state);
}

export function riseWater(state, chronicle) {
  state.map.waterLevel += 1;
  const w = state.map.waterLevel;
  chronicle(`The Wetmoon lifts the water. The fen stands at +${w}.`);
  for (const b of state.buildings) {
    if (b.state === 'sunk' || b.state === 'site') continue;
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

export function saggingBuildings(state) {
  return state.buildings.filter((b) => b.state === 'sagging');
}

export function standingBuildings(state, type = null) {
  return state.buildings.filter(
    (b) => (b.state === 'built' || b.state === 'sagging') && (type === null || b.type === type),
  );
}

export function builtBuildings(state, type = null) {
  return standingBuildings(state, type);
}

export { BUILDINGS };
