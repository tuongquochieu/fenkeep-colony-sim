// Fenkeep — the need meters: WARMTH, LIGHT, RATIONS.
//
// Three mouths, one stock of peat. The Hearth Hall burns peat for warmth,
// Lantern Posts burn it for light, and at dawn every keeper eats a ration.
// Failures land on named keepers, never on an abstract score: a cold night
// keeps someone in bed, an empty ration shelf sends someone away for good.

import { CONFIG } from './worldSeed.js';
import { builtBuildings } from './waterline.js';
import { activeKeepers } from './colonistRoster.js';

export function createMeters() {
  return { warmth: 14, light: 20, rationsNeed: 6 };
}

function hearthTended(state, hearth) {
  return state.keepers.some(
    (k) => !k.gone && k.job && k.job.kind === 'tend' && k.job.buildingId === hearth.id && k.state === 'working',
  );
}

export function lanternTended(state, lantern) {
  return state.keepers.some(
    (k) => !k.gone && k.job && k.job.kind === 'tend' && k.job.buildingId === lantern.id,
  );
}

// Continuous drift: hearth burn cycles, warmth decay, light after dark.
export function tickMeters(state, dt) {
  const m = state.meters;
  const phase = state.clock.phase;
  const dark = phase === 'dusk' || phase === 'night';

  for (const hearth of builtBuildings(state, 'hearth')) {
    if (!hearth.tended) { hearth.lit = false; continue; }
    hearth.burnTimer = (hearth.burnTimer ?? 0) - dt;
    if (hearth.burnTimer <= 0) {
      // A keeper standing at the hearth stokes it twice as often.
      hearth.burnTimer = CONFIG.hearthBurnSeconds * (hearthTended(state, hearth) ? 1 : 2);
      if (state.stocks.peat > 0) {
        state.stocks.peat -= 1;
        m.warmth = Math.min(CONFIG.meterMax, m.warmth + CONFIG.hearthWarmthGain);
        hearth.lit = true;
      } else {
        hearth.lit = false;
      }
    }
  }

  const decay = phase === 'night' ? CONFIG.warmthDecayNight : CONFIG.warmthDecayDay;
  m.warmth = Math.max(0, m.warmth - decay * dt);
  if (phase === 'night' && m.warmth <= 0.01) state.flags.coldNight = true;

  if (!dark) {
    m.light = CONFIG.meterMax;
  } else {
    let light = 0;
    for (const lantern of builtBuildings(state, 'lantern')) {
      if (lantern.lit) light += CONFIG.lanternLight;
    }
    m.light = Math.min(CONFIG.meterMax, light);
  }

  m.rationsNeed = activeKeepers(state).length;
}

// Dusk: every standing, switched-on lantern drinks a peat and lights. An
// untended lantern gutters out late in the night; a tended one holds.
export function lightLanterns(state, chronicle) {
  for (const lantern of builtBuildings(state, 'lantern')) {
    if (!lantern.tended) { lantern.lit = false; continue; }
    if (state.stocks.peat > 0) {
      state.stocks.peat -= CONFIG.lanternPeatPerNight;
      lantern.lit = true;
      lantern.burnoutAt = lanternTended(state, lantern) ? Infinity : 0.86;
    } else {
      lantern.lit = false;
      chronicle('A lantern stands dark. There is no peat to light it.');
    }
  }
}

export function tickLanternBurnout(state) {
  if (state.clock.phase !== 'night') return;
  for (const lantern of builtBuildings(state, 'lantern')) {
    if (lantern.lit && state.clock.t >= (lantern.burnoutAt ?? Infinity)) {
      lantern.lit = false;
    }
  }
}

// Dawn: rations are eaten; a cold night and two hungry dawns land on
// named keepers through the chronicle.
export function dawnNeeds(state, chronicle) {
  const keepers = activeKeepers(state);
  for (const k of keepers) {
    k.stayedIn = false;
    if (state.stocks.rations > 0) {
      state.stocks.rations -= 1;
      k.hungry = false;
      k.hungryDays = 0;
    } else {
      k.hungry = true;
      k.hungryDays += 1;
    }
  }

  for (const k of keepers) {
    if (k.hungryDays >= 2 && !k.leaving) {
      k.leaving = true;
      k.job = null;
      k.state = 'leaving';
      k.verb = 'LEAVING';
      chronicle(`${titleCase(k.name)} left the fen. There was no food.`);
    }
  }

  if (state.flags.coldNight) {
    state.flags.coldNight = false;
    const candidates = keepers.filter((k) => !k.leaving);
    if (candidates.length > 0) {
      // The keeper sleeping rough feels the cold first.
      const unlucky = candidates.find((k) => !k.housed)
        || candidates[state.rng.int(0, candidates.length - 1)];
      unlucky.stayedIn = true;
      unlucky.state = 'stayedIn';
      unlucky.verb = 'STAYED IN';
      chronicle(`The hearth went cold in the night. ${titleCase(unlucky.name)} stayed in.`);
    }
  }

  if (state.stocks.rations === 0) {
    chronicle('The ration shelf is empty.');
  }
}

export function titleCase(name) {
  return name.charAt(0) + name.slice(1).toLowerCase();
}
