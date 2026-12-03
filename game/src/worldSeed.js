// Fenkeep — world seed and shared tuning.
//
// Everything random in the marsh flows from one mulberry32 stream created
// here, so a given ?seed= always grows the same fen: the screenshot scenes
// and the scripted playtest replay the identical world the player gets.
// This module also owns the numbers every other module reads (map size,
// day length, burn rates) and the flat palette the whole game is drawn in.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    range(lo, hi) { return lo + next() * (hi - lo); },
    int(lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); },
    pick(list) { return list[Math.floor(next() * list.length)]; },
    chance(p) { return next() < p; },
  };
}

export const CONFIG = {
  mapW: 24,
  mapH: 15,
  tile: 16,
  viewW: 384,
  viewH: 240,
  daySeconds: 78,
  winDay: 30,
  wetmoonEvery: 6,
  keeperSpeed: 2.35,
  wadeSpeed: 1.15,
  harvestSeconds: 2.6,
  buildSeconds: 9,
  startStocks: { peat: 7, reeds: 5, thatch: 1, fish: 0, rations: 12 },
  meterMax: 20,
  hearthBurnSeconds: 12,
  hearthWarmthGain: 3.4,
  warmthDecayDay: 0.055,
  warmthDecayNight: 0.16,
  lanternPeatPerNight: 1,
  lanternLight: 7,
  nightLightFloor: 6,
};

// Flat fills only, three-to-four tone ramps, no gradients: the contact
// sheet shrinks every frame to a thumbnail and JPEG mud eats detail, so
// each system gets one loud colour and a hard 1px outline.
export const PALETTE = {
  peat: '#1c1612',
  peatLight: '#3a2c20',
  water: '#163246',
  waterLight: '#24506e',
  waterFoam: '#7fa8bd',
  reed: '#6e8f4e',
  reedDark: '#4d6b34',
  reedGold: '#c6a15a',
  thatch: '#c6a15a',
  thatchDark: '#9a7a3e',
  timber: '#8a5436',
  timberDark: '#5d3822',
  lantern: '#e36a22',
  lanternBright: '#f59a3c',
  paper: '#e7dcc6',
  ink: '#1a1612',
  groundLow: '#5d6242',
  groundMid: '#77804f',
  groundHigh: '#a8a267',
  mud: '#6b5636',
  danger: '#b33a2b',
  good: '#4e7a35',
};

export const RESOURCE_DEFS = [
  { id: 'peat', name: 'PEAT', color: '#2c2118', lowAt: 4 },
  { id: 'reeds', name: 'REEDS', color: '#6e8f4e', lowAt: 3 },
  { id: 'thatch', name: 'THATCH', color: '#c6a15a', lowAt: 2 },
  { id: 'fish', name: 'FISH', color: '#7fa8bd', lowAt: 2 },
  { id: 'rations', name: 'RATIONS', color: '#b36a3a', lowAt: 7 },
];
