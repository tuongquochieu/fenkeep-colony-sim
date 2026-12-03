// Fenkeep — the keeper roster.
//
// Six named keepers, each with a trade that makes one kind of work faster:
// Bram and Tovin cut, Nessa fishes, Odo builds, Mira smokes, Sela weaves.
// A keeper is a small state machine — idle, walking a path, working a
// timer, carrying a load home — driven by the job system in haulJobs.js.
// Mood is read off the three mouths and the roof: fed, warm, lit, housed.

export const KEEPER_DEFS = [
  { name: 'BRAM', trade: 'cutter', color: '#b33a2b', skin: '#e8b98a' },
  { name: 'NESSA', trade: 'fisher', color: '#2f6d78', skin: '#c98d5f' },
  { name: 'ODO', trade: 'builder', color: '#c6a15a', skin: '#e8b98a' },
  { name: 'MIRA', trade: 'cook', color: '#6e8f4e', skin: '#8a5a3a' },
  { name: 'TOVIN', trade: 'cutter', color: '#786ba8', skin: '#e8b98a' },
  { name: 'SELA', trade: 'weaver', color: '#d4762e', skin: '#c98d5f' },
];

export const TRADE_SPEED = {
  cutter: { peat: 1.35, reeds: 1.35 },
  fisher: { fish: 1.4 },
  builder: { build: 1.45 },
  cook: { smoke: 1.4 },
  weaver: { thatch: 1.4 },
};

export function workSpeedFor(keeper, workKind) {
  const trade = TRADE_SPEED[keeper.trade] || {};
  let speed = trade[workKind] ?? 1;
  if (keeper.mood === 'MISERABLE') speed *= 0.68;
  else if (keeper.mood === 'WARY') speed *= 0.86;
  if (keeper.hungry) speed *= 0.75;
  return speed;
}

export function createKeepers(spawnTiles) {
  return KEEPER_DEFS.map((def, i) => {
    const spawn = spawnTiles[i % spawnTiles.length];
    return {
      id: i,
      name: def.name,
      trade: def.trade,
      color: def.color,
      skin: def.skin,
      x: spawn.x + 0.5,
      y: spawn.y + 0.5,
      tileX: spawn.x,
      tileY: spawn.y,
      facing: 1,
      state: 'idle',
      phase: null,
      job: null,
      path: null,
      pathI: 0,
      workTimer: 0,
      tendTimer: 0,
      workKind: null,
      carry: null,
      verb: 'WAITING',
      mood: 'CONTENT',
      housed: false,
      hungry: false,
      hungryDays: 0,
      stayedIn: false,
      gone: false,
      leaving: false,
      walkPhase: 0,
      swingPhase: 0,
      homeCotId: null,
    };
  });
}

export function keeperById(state, id) {
  return state.keepers.find((k) => k.id === id) || null;
}

export function activeKeepers(state) {
  return state.keepers.filter((k) => !k.gone);
}

export function freeKeepers(state) {
  return state.keepers.filter(
    (k) => !k.gone && !k.leaving && !k.stayedIn && !k.job && k.state === 'idle',
  );
}

export function refreshMoods(state) {
  for (const k of state.keepers) {
    if (k.gone) continue;
    let score = 0;
    if (k.housed) score += 1;
    if (!k.hungry) score += 1;
    if (state.meters.warmth >= 8) score += 1;
    if (state.meters.light >= 6) score += 1;
    k.mood = score >= 3 ? 'CONTENT' : score >= 2 ? 'WARY' : 'MISERABLE';
  }
}

export function housedCapacity(state) {
  return state.buildings
    .filter((b) => b.type === 'cot' && (b.state === 'built' || b.state === 'sagging'))
    .reduce((sum) => sum + 2, 0);
}

export function assignHousing(state) {
  const cots = state.buildings.filter(
    (b) => b.type === 'cot' && (b.state === 'built' || b.state === 'sagging'),
  );
  const beds = [];
  for (const cot of cots) { beds.push(cot.id, cot.id); }
  let i = 0;
  for (const k of state.keepers) {
    if (k.gone) { k.housed = false; k.homeCotId = null; continue; }
    if (i < beds.length) {
      k.housed = true;
      k.homeCotId = beds[i];
      i++;
    } else {
      k.housed = false;
      k.homeCotId = null;
    }
  }
}
