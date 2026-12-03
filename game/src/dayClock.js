// Fenkeep — the day clock and the Wetmoon forecast.
//
// One day is 78 seconds of marsh light: dawn, day, dusk, night. The clock
// only tracks time and reports boundary crossings; simulation.js applies
// the consequences (rations at dawn, lanterns at dusk, the Wetmoon rising)
// so the modules stay one-directional. The forecast helpers here feed the
// crisis strip in the top bar: how many days until the water rises, and
// what it will take when it does.

import { CONFIG } from './worldSeed.js';

export const PHASES = [
  { id: 'dawn', from: 0.0, to: 0.12 },
  { id: 'day', from: 0.12, to: 0.58 },
  { id: 'dusk', from: 0.58, to: 0.72 },
  { id: 'night', from: 0.72, to: 1.0 },
];

export function createClock() {
  return { day: 1, t: 0.16, phase: 'day' };
}

export function phaseAt(t) {
  for (const p of PHASES) {
    if (t >= p.from && t < p.to) return p.id;
  }
  return 'night';
}

export function isDark(phase) {
  return phase === 'night' || phase === 'dusk';
}

// Advance by dt game-seconds; returns the boundary events crossed, in
// order. Dawn rolls the day counter.
export function advanceClock(clock, dt) {
  const events = [];
  let remaining = dt / CONFIG.daySeconds;
  while (remaining > 0) {
    const phase = PHASES.find((p) => p.id === clock.phase);
    const untilBoundary = phase.to - clock.t;
    if (remaining < untilBoundary) {
      clock.t += remaining;
      remaining = 0;
    } else {
      remaining -= untilBoundary;
      clock.t = phase.to;
      if (clock.phase === 'day') { clock.phase = 'dusk'; events.push('dusk'); }
      else if (clock.phase === 'dusk') { clock.phase = 'night'; events.push('night'); }
      else if (clock.phase === 'night') {
        clock.phase = 'dawn';
        clock.t = 0;
        clock.day += 1;
        events.push('dawn');
      } else if (clock.phase === 'dawn') { clock.phase = 'day'; events.push('day'); }
    }
  }
  return events;
}

export function daysUntilWetmoon(day) {
  const every = CONFIG.wetmoonEvery;
  const into = (day - 1) % every;
  return every - into;
}

export function wetmoonOnDay(day) {
  return day > 1 && (day - 1) % CONFIG.wetmoonEvery === 0;
}

// The crisis forecast, one line: "WETMOON IN 2 DAYS · WATER +1 → +2".
// atRisk counts buildings the next rise will sag or sink, so the player
// sees the cost of the coming water before it arrives.
export function forecastText(state, atRisk) {
  const until = daysUntilWetmoon(state.clock.day);
  const w = state.map.waterLevel;
  const when = wetmoonOnDay(state.clock.day)
    ? 'WETMOON TODAY'
    : until === 1 ? 'WETMOON TOMORROW' : `WETMOON IN ${until} DAYS`;
  const risk = atRisk > 0 ? ` · ${atRisk} PLOT${atRisk === 1 ? '' : 'S'} AT RISK` : '';
  return `${when} · WATER +${w} → +${w + 1}${risk}`;
}

export function dayReadout(state) {
  const { day, phase } = state.clock;
  const w = state.map.waterLevel;
  const until = daysUntilWetmoon(day);
  const when = wetmoonOnDay(day)
    ? 'WETMOON TODAY'
    : until === 1 ? 'WETMOON TOMORROW' : `WETMOON IN ${until} DAYS`;
  return `DAY ${day} · ${phase.toUpperCase()} · ${when} · WATER +${w}`;
}

// Sky tint per phase: an [r,g,b,alpha] wash the renderer lays over the map.
export function skyTint(phase) {
  switch (phase) {
    case 'dawn': return [232, 176, 106, 0.14];
    case 'dusk': return [50, 34, 86, 0.31];
    case 'night': return [10, 18, 44, 0.36];
    default: return [0, 0, 0, 0];
  }
}
