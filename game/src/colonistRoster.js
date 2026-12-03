// Fenkeep — the six keepers and what their hands are good at.
//
// Every keeper carries a trade, and a trade is a speed multiplier on one
// kind of work: cutters swing faster at peat and reeds, the fisher reads
// the water, the builder raises poles quickly, the cook smokes fish
// without waste, the weaver turns reeds to thatch in half the passes.
// Mood and hunger bend those numbers down — a miserable, hungry keeper
// still works, just at the pace the fen allows. Housing is simple: each
// standing cot sleeps two, and keepers take beds in roster order.

const ROSTER = [
  ['BRAM', 'cutter', '#b33a2b', '#e8b98a'],
  ['NESSA', 'fisher', '#2f6d78', '#c98d5f'],
  ['ODO', 'builder', '#c6a15a', '#e8b98a'],
  ['MIRA', 'cook', '#6e8f4e', '#8a5a3a'],
  ['TOVIN', 'cutter', '#786ba8', '#e8b98a'],
  ['SELA', 'weaver', '#d4762e', '#c98d5f'],
];

export const KEEPER_DEFS = ROSTER.map(([name, trade, color, skin]) => ({
  name,
  trade,
  color,
  skin,
}));

export const TRADE_SPEED = {
  cutter: { peat: 1.35, reeds: 1.35 },
  fisher: { fish: 1.4 },
  builder: { build: 1.45 },
  cook: { smoke: 1.4 },
  weaver: { thatch: 1.4 },
};

const MOOD_FACTOR = { CONTENT: 1, WARY: 0.86, MISERABLE: 0.68 };

export function workSpeedFor(keeper, workKind) {
  const tradeBonus = TRADE_SPEED[keeper.trade]?.[workKind] ?? 1;
  const moodFactor = MOOD_FACTOR[keeper.mood] ?? 1;
  const bellyFactor = keeper.hungry ? 0.75 : 1;
  return tradeBonus * moodFactor * bellyFactor;
}

function freshKeeper(def, index, spawn) {
  return {
    id: index,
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
}

export function createKeepers(spawnTiles) {
  return KEEPER_DEFS.map((def, i) =>
    freshKeeper(def, i, spawnTiles[i % spawnTiles.length]),
  );
}

export function keeperById(state, id) {
  for (const k of state.keepers) {
    if (k.id === id) return k;
  }
  return null;
}

export function activeKeepers(state) {
  return state.keepers.filter((k) => !k.gone);
}

export function freeKeepers(state) {
  return state.keepers.filter(
    (k) =>
      !k.gone &&
      !k.leaving &&
      !k.stayedIn &&
      k.job === null &&
      k.state === 'idle',
  );
}

// Mood is the hamlet read through one keeper: how warm the hearth kept
// them, whether the lanterns held the dark back, whether there is a roof
// with their name on it, and whether breakfast happened.
export function refreshMoods(state) {
  const warmthShare = state.meters.warmth / 20;
  const lightShare = state.meters.light / 20;
  for (const k of state.keepers) {
    if (k.gone) continue;
    let score = warmthShare * 0.4 + lightShare * 0.3;
    score += k.housed ? 0.3 : -0.15;
    if (k.hungry) score -= 0.25;
    k.mood = score >= 0.55 ? 'CONTENT' : score >= 0.3 ? 'WARY' : 'MISERABLE';
  }
}

function standingCots(state) {
  return state.buildings.filter(
    (b) => b.type === 'cot' && (b.state === 'built' || b.state === 'sagging'),
  );
}

export function housedCapacity(state) {
  return standingCots(state).length * 2;
}

export function assignHousing(state) {
  const beds = [];
  for (const cot of standingCots(state)) {
    beds.push(cot.id, cot.id);
  }
  let bedIndex = 0;
  for (const k of state.keepers) {
    if (k.gone) {
      k.housed = false;
      k.homeCotId = null;
      continue;
    }
    if (bedIndex < beds.length) {
      k.housed = true;
      k.homeCotId = beds[bedIndex];
      bedIndex += 1;
    } else {
      k.housed = false;
      k.homeCotId = null;
    }
  }
}
