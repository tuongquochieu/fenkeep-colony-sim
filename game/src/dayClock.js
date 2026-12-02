// Fenkeep day clock: one day is 78 seconds of marsh light — dawn, day,
// dusk, night. The clock only tracks time and reports boundary crossings;
// boot.js applies the consequences (rations at dawn, lanterns at dusk,
// the Wetmoon rising) so modules stay one-directional.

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

// Advance the clock by dt game-seconds. Returns the boundary events crossed
// ('dusk', 'night', 'dawn') in order; dawn also rolls the day counter.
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
  clock.phase = phaseAt(clock.t) === 'dawn' && clock.phase !== 'dawn' ? clock.phase : clock.phase;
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

export function dayReadout(state) {
  const { day } = state.clock;
  const w = state.map.waterLevel;
  const until = daysUntilWetmoon(day);
  const when = until === 1 ? 'WETMOON TOMORROW' : `WETMOON IN ${until} DAYS`;
  return `DAY ${day} · ${when} · WATER +${w}`;
}

// Sky tint per phase: [r,g,b,alpha] overlay the renderer lays over the map.
export function skyTint(phase, t) {
  switch (phase) {
    case 'dawn': return [232, 176, 106, 0.16];
    case 'dusk': return [58, 44, 92, 0.34];
    case 'night': return [10, 18, 44, 0.46];
    default: return [0, 0, 0, 0];
  }
}
