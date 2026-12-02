// Fenkeep building catalog: the six buildings a keeper can raise, what each
// costs, how tall its stilts stand, and the one-line job it does. The build
// menu, the construction jobs and the waterline all read this table.

export const BUILDINGS = {
  hearth: {
    id: 'hearth',
    name: 'HEARTH HALL',
    icon: 'H',
    color: '#e36a22',
    cost: { reeds: 8, thatch: 2 },
    stiltBonus: 2,
    tendVerb: 'STOKING',
    blurb: 'Burns peat for WARMTH. A cold hearth sends keepers to bed.',
    w: 2, h: 2,
  },
  lantern: {
    id: 'lantern',
    name: 'LANTERN POST',
    icon: 'L',
    color: '#e8b53a',
    cost: { reeds: 4, peat: 1 },
    stiltBonus: 1,
    tendVerb: 'LIGHTING',
    blurb: 'Burns peat for LIGHT. Dark paths send keepers home early.',
    w: 1, h: 1,
  },
  smokehouse: {
    id: 'smokehouse',
    name: 'SMOKEHOUSE',
    icon: 'S',
    color: '#b36a3a',
    cost: { reeds: 4, thatch: 1 },
    stiltBonus: 1,
    tendVerb: 'SMOKING',
    blurb: '1 fish + 1 peat → 3 rations. The only way fish feeds anyone.',
    w: 2, h: 2,
  },
  cot: {
    id: 'cot',
    name: 'STILT COT',
    icon: 'C',
    color: '#c6a15a',
    cost: { thatch: 4 },
    stiltBonus: 3,
    tendVerb: 'RESTING',
    blurb: 'Houses 2 keepers on tall stilts. Needs thatch from the rack.',
    w: 2, h: 2,
    houses: 2,
  },
  rick: {
    id: 'rick',
    name: 'PEAT RICK',
    icon: 'P',
    color: '#2c2118',
    cost: { reeds: 4 },
    stiltBonus: 0,
    tendVerb: 'STACKING',
    blurb: 'Peat store. Cutters haul here; a sunk rick loses its peat.',
    w: 2, h: 2,
    stores: 'peat',
  },
  rack: {
    id: 'rack',
    name: 'REED RACK',
    icon: 'R',
    color: '#6e8f4e',
    cost: { reeds: 4 },
    stiltBonus: 1,
    tendVerb: 'WEAVING',
    blurb: '2 reeds → 1 thatch. Thatch unlocks cots and smokehouses.',
    w: 2, h: 2,
  },
};

export const BUILD_ORDER = ['hearth', 'lantern', 'smokehouse', 'cot', 'rick', 'rack'];

export function costText(def) {
  return Object.entries(def.cost)
    .map(([res, n]) => `${n} ${res.toUpperCase()}`)
    .join(' · ');
}

export function canAfford(stocks, def) {
  return Object.entries(def.cost).every(([res, n]) => (stocks[res] ?? 0) >= n);
}

export function missingText(stocks, def) {
  const missing = Object.entries(def.cost)
    .filter(([res, n]) => (stocks[res] ?? 0) < n)
    .map(([res]) => res);
  if (missing.length === 0) return '';
  return `needs ${missing.join(' + ')}`;
}

export function payCost(stocks, def) {
  for (const [res, n] of Object.entries(def.cost)) stocks[res] -= n;
}

// A building survives while elevation + stilts still clear the waterline.
export function safeLevel(building) {
  return building.elevation + BUILDINGS[building.type].stiltBonus;
}
