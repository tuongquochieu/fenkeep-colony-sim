// Fenkeep — the simulation.
//
// Creates the starting hamlet and advances the whole marsh one fixed step
// at a time: clock boundaries, Wetmoon rises, dawn rations, meter drift,
// job assignment, keeper movement, win and lose. boot.js (the live game)
// and the shot director (the screenshots) both drive the world through
// stepSimulation, so a screenshot and a playtest run the identical rules
// a player does — nothing in a shot is staged outside the sim.

import { createRng, CONFIG } from './worldSeed.js';
import { createMap, tileAt } from './settlementMap.js';
import { createKeepers, assignHousing, housedCapacity, activeKeepers, refreshMoods } from './colonistRoster.js';
import { createClock, advanceClock, wetmoonOnDay, daysUntilWetmoon } from './dayClock.js';
import { createMeters, tickMeters, tickLanternBurnout, lightLanterns, dawnNeeds } from './needMeters.js';
import { riseWater, plotsAtRisk } from './waterline.js';
import { assignJobs, stepKeepers, sendHome, wakeKeepers, say } from './haulJobs.js';
import { recipeFor, tickConversion } from './productionChains.js';
import { placeStanding } from './buildMenu.js';
import { bleep } from './soundBleep.js';

export function createInitialState(seed = 1) {
  const rng = createRng(seed);
  const map = createMap(rng);
  const state = {
    seed,
    rng,
    map,
    stocks: { ...CONFIG.startStocks },
    meters: createMeters(),
    clock: createClock(),
    keepers: [],
    buildings: [],
    designations: [],
    chronicle: [],
    flags: {},
    over: null,
    frozen: false,
    frozenAnimT: 2.0,
    ui: {
      speed: 1,
      buildOpen: false,
      chainsOpen: false,
      chosenBuilding: null,
      selectedKeeperId: null,
      selectedBuildingId: null,
      hoverTile: null,
      zoom: 1,
      camX: 0,
      camY: 0,
      muted: false,
      introShown: true,
      wetmoonTomorrow: false,
    },
  };

  // Boardwalk planks through the hamlet: a cross the keepers actually
  // prefer, because boardwalk is faster than marsh grass.
  for (let x = 4; x <= 12; x++) {
    const t = tileAt(map, x, 6);
    if (t && t.kind === 'ground') t.walkway = true;
  }
  for (let y = 3; y <= 9; y++) {
    const t = tileAt(map, 8, y);
    if (t && t.kind === 'ground') t.walkway = true;
  }

  // The starting hamlet on the plateau: rack, hearth, rick across the
  // top; two cots and a lantern below. Four beds for six keepers — the
  // first thatch chain the player finishes houses the rest, and the
  // chronicle says so on day one.
  placeStanding(state, 'rack', 4, 3);
  placeStanding(state, 'hearth', 7, 3);
  placeStanding(state, 'rick', 11, 3);
  placeStanding(state, 'cot', 4, 7);
  placeStanding(state, 'lantern', 8, 7);
  placeStanding(state, 'cot', 10, 7);

  state.keepers = createKeepers([
    { x: 6, y: 5 }, { x: 7, y: 5 }, { x: 9, y: 5 },
    { x: 6, y: 6 }, { x: 9, y: 6 }, { x: 8, y: 5 },
  ]);
  assignHousing(state);
  say(state, 'The keepers raise their first poles above the fen. Two still sleep rough.');
  return state;
}

function regrowTiles(state) {
  for (const t of state.map.tiles) {
    if (t.kind === 'reed') t.stock = Math.min(8, t.stock + 1);
    else if (t.kind === 'peat') t.stock = Math.min(24, t.stock + 1);
  }
}

function checkEnd(state) {
  if (state.over) return;
  const alive = activeKeepers(state).length;
  if (state.clock.day > CONFIG.winDay) {
    state.over = {
      result: 'win',
      title: 'FENKEEP ENDURES',
      text: `Thirty days held against the water. ${alive} keepers still stand, the hearth is lit, and the stilts remember every rise. The marsh breathes on — and so does Fenkeep.`,
    };
    bleep('win');
    return;
  }
  if (state.clock.day >= 2 && housedCapacity(state) === 0) {
    state.over = {
      result: 'lose',
      title: 'THE LAST COT SANK',
      text: `On day ${state.clock.day} the water took the last roof. With nowhere dry to sleep, the keepers poled away into the fen mist.`,
    };
    bleep('lose');
    return;
  }
  if (alive <= 3) {
    state.over = {
      result: 'lose',
      title: 'THE KEEPERS LEFT',
      text: `By day ${state.clock.day} only ${alive} keepers remained. A hamlet cannot be kept by so few hands, and the fen took the rest.`,
    };
    bleep('lose');
  }
}

export function stepSimulation(state, dt) {
  if (state.over) return;
  const chronicle = (text) => say(state, text);

  const events = advanceClock(state.clock, dt);
  for (const ev of events) {
    if (ev === 'dusk') {
      lightLanterns(state, chronicle);
      tickMeters(state, 0);
      if (state.meters.light < CONFIG.nightLightFloor) {
        say(state, 'The paths are dark. The keepers head home early.');
        sendHome(state);
      }
      // The night before a Wetmoon, the chronicle warns by name: which
      // plots the dawn water will sag or take.
      if (daysUntilWetmoon(state.clock.day) === 1) {
        const atRisk = plotsAtRisk(state);
        if (atRisk.length > 0) {
          say(state, `Wetmoon at dawn. ${atRisk.length} plot${atRisk.length === 1 ? '' : 's'} stand${atRisk.length === 1 ? 's' : ''} too low.`);
        } else {
          say(state, 'Wetmoon at dawn. Every plot clears the coming water.');
        }
      }
    } else if (ev === 'night') {
      sendHome(state);
    } else if (ev === 'dawn') {
      if (state.clock.day > CONFIG.winDay) {
        checkEnd(state);
        return;
      }
      if (wetmoonOnDay(state.clock.day)) {
        riseWater(state, chronicle);
        bleep('splash');
      }
      dawnNeeds(state, chronicle);
      regrowTiles(state);
      assignHousing(state);
      wakeKeepers(state);
      checkEnd(state);
      if (state.over) return;
    }
  }

  tickMeters(state, dt);
  tickLanternBurnout(state);
  assignJobs(state);
  stepKeepers(state, dt);
  // Converters switched on with no tender standing at them still turn
  // over, at half rate.
  for (const b of state.buildings) {
    if (b.state !== 'built' || !recipeFor(b.type)) continue;
    const tended = state.keepers.some(
      (k) => k.job && k.job.kind === 'tend' && k.job.buildingId === b.id && k.phase === 'tending',
    );
    if (!tended && b.tended) tickConversion(state, b, null, dt);
  }
  if (state.flags.housingDirty) {
    state.flags.housingDirty = false;
    assignHousing(state);
  }
  refreshMoods(state);
  checkEnd(state);
}

export function fastForward(state, seconds) {
  const steps = Math.round(seconds * 30);
  for (let i = 0; i < steps; i++) {
    stepSimulation(state, 1 / 30);
    if (state.over) break;
  }
}
