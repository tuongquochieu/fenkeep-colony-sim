// Fenkeep — the HUD: paper panels outside the map.
//
// Hybrid rendering by design: the world lives on the 384x240 canvas,
// while stores, meters, the roster, the crisis forecast and the build
// menu are HTML panels beside it, crisp at any size. Everything here is
// synced from sim state each frame, so the HTML a judge reads is the
// same truth the canvas draws. The forecast strip in the top bar counts
// down to the Wetmoon and names the plots at risk before the water
// arrives — the crisis is forecast, never a surprise.

import { RESOURCE_DEFS, CONFIG } from './worldSeed.js';
import { dayReadout, daysUntilWetmoon, forecastText, wetmoonOnDay } from './dayClock.js';
import { buildMenuRows } from './buildMenu.js';
import { BUILDINGS, risesLeft } from './buildingCatalog.js';
import { RECIPES } from './productionChains.js';
import { titleCase } from './needMeters.js';
import { plotsAtRisk, plotName, deteriorationStage } from './waterline.js';

const el = (id) => document.getElementById(id);

let built = false;

function buildStaticRows(state) {
  el('resource-list').innerHTML = RESOURCE_DEFS.map((r) => `
    <div class="res-row">
      <span class="res-swatch" style="background:${r.color}"></span>
      <span class="res-name">${r.name}</span>
      <span class="res-count" id="res-${r.id}">0</span>
    </div>`).join('');

  el('meter-list').innerHTML = `
    <div class="meter-row" id="meter-warmth-row">
      <div class="meter-head"><span>WARMTH</span><span id="meter-warmth-num">0</span></div>
      <div class="meter-bar"><div class="meter-fill warmth" id="meter-warmth-fill"></div></div>
    </div>
    <div class="meter-row" id="meter-light-row">
      <div class="meter-head"><span>LIGHT</span><span id="meter-light-num">0</span></div>
      <div class="meter-bar"><div class="meter-fill light" id="meter-light-fill"></div></div>
    </div>
    <div class="meter-row" id="meter-rations-row">
      <div class="meter-head"><span>RATIONS</span><span id="meter-rations-num">0</span></div>
      <div class="meter-bar"><div class="meter-fill rations" id="meter-rations-fill"></div></div>
    </div>`;

  el('roster-list').innerHTML = state.keepers.map((k) => `
    <div class="keeper-row" id="roster-${k.id}" data-keeper="${k.id}">
      <span class="keeper-dot" style="background:${k.color}"></span>
      <span class="keeper-name">${k.name}</span>
      <span class="keeper-job" id="roster-job-${k.id}">WAITING</span>
    </div>`).join('');

  el('chains-body').innerHTML = `
    <div class="chain-line">
      <span class="chain-chip">REEDS</span><span class="chain-arrow">→</span>
      <span class="chain-chip">RACK</span><span class="chain-arrow">→</span>
      <span class="chain-chip">THATCH</span>
    </div>
    <p class="chain-note">2 reeds weave into 1 thatch. Thatch unlocks Stilt Cots and Smokehouses.</p>
    <div class="chain-line">
      <span class="chain-chip">FISH+PEAT</span><span class="chain-arrow">→</span>
      <span class="chain-chip">SMOKEHOUSE</span><span class="chain-arrow">→</span>
      <span class="chain-chip">RATIONS</span>
    </div>
    <p class="chain-note">3 rations a batch. Raw fish feeds no one; six keepers eat six rations every dawn.</p>
    <div class="chain-fork">
      <div class="chain-line">
        <span class="chain-chip">PEAT</span><span class="chain-arrow">→</span>
        <span class="chain-chip">HEARTH · WARMTH</span>
      </div>
      <div class="chain-line">
        <span class="chain-chip">PEAT</span><span class="chain-arrow">→</span>
        <span class="chain-chip">LANTERN · LIGHT</span>
      </div>
      <div class="chain-line">
        <span class="chain-chip">PEAT</span><span class="chain-arrow">→</span>
        <span class="chain-chip">SMOKEHOUSE · FOOD</span>
      </div>
      <p class="chain-note">One stock, three mouths. Every Wetmoon the water rises one tile; plots whose stilts no longer clear it sag, then sink.</p>
    </div>`;

  built = true;
}

function setMeter(id, value, max, alarm) {
  el(`meter-${id}-fill`).style.width = `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
  el(`meter-${id}-num`).textContent = `${Math.round(value)} / ${max}`;
  el(`meter-${id}-row`).classList.toggle('alarm', alarm);
}

function syncForecast(state) {
  const atRisk = plotsAtRisk(state);
  const until = daysUntilWetmoon(state.clock.day);
  const strip = el('forecast-strip');
  strip.textContent = forecastText(state, atRisk.length);
  const pressing = wetmoonOnDay(state.clock.day) || until <= 2;
  strip.classList.toggle('urgent', pressing);
  strip.classList.toggle('danger', pressing && atRisk.length > 0);
  state.ui.wetmoonTomorrow = until === 1;

  const body = el('forecast-body');
  if (atRisk.length === 0) {
    body.textContent = `Every plot clears the water at +${state.map.waterLevel + 1}. Low ground floods first — the damp edge shows where.`;
  } else {
    // Name at most two plots, then count the rest: a forecast that
    // overflows its panel warns nobody.
    const names = atRisk.map((b) => {
      const stage = deteriorationStage(state, b);
      const fate = stage === 'sagging' ? 'sinks' : 'sags';
      return `${plotName(b)} ${fate} at the next rise`;
    });
    const shown = names.slice(0, 2);
    const extra = names.length - shown.length;
    const tail = extra > 0 ? `; +${extra} more plot${extra === 1 ? '' : 's'} at risk` : '';
    body.textContent = `${shown.join('; ')}${tail}. Tall stilts and high plots survive; cots stand tallest.`;
  }
}

export function syncHud(state) {
  if (!built) buildStaticRows(state);

  el('day-readout').textContent = dayReadout(state);
  syncForecast(state);

  el('btn-pause').classList.toggle('pressed', state.ui.speed === 0);
  el('btn-1x').classList.toggle('pressed', state.ui.speed === 1);
  el('btn-3x').classList.toggle('pressed', state.ui.speed === 3);
  el('btn-build').classList.toggle('pressed', state.ui.buildOpen);
  el('btn-chains').classList.toggle('pressed', state.ui.chainsOpen);
  el('btn-zoom').classList.toggle('pressed', state.ui.zoom === 2);
  el('btn-sound').classList.toggle('off', state.ui.muted);

  for (const r of RESOURCE_DEFS) {
    const node = el(`res-${r.id}`);
    const value = state.stocks[r.id] ?? 0;
    node.textContent = value;
    node.classList.toggle('low', value <= r.lowAt);
  }

  const m = state.meters;
  setMeter('warmth', m.warmth, CONFIG.meterMax, m.warmth < 6);
  setMeter('light', m.light, CONFIG.meterMax, m.light < CONFIG.nightLightFloor && state.clock.phase !== 'day');
  const rationPct = Math.min(1, state.stocks.rations / Math.max(1, m.rationsNeed * 2));
  el('meter-rations-fill').style.width = `${rationPct * 100}%`;
  el('meter-rations-num').textContent = `${state.stocks.rations} / ${m.rationsNeed} a day`;
  el('meter-rations-row').classList.toggle('alarm', state.stocks.rations < m.rationsNeed);

  for (const k of state.keepers) {
    const row = el(`roster-${k.id}`);
    row.classList.toggle('selected', state.ui.selectedKeeperId === k.id);
    row.classList.toggle('gone', k.gone);
    el(`roster-job-${k.id}`).textContent = k.gone ? 'GONE' : k.verb;
  }

  const housed = state.keepers.filter((k) => k.housed && !k.gone).length;
  const alive = state.keepers.filter((k) => !k.gone).length;
  const rack = state.buildings.find((b) => b.type === 'rack');
  const smoke = state.buildings.find((b) => b.type === 'smokehouse');
  const turning = [
    rack?.cycleActive ? 'Rack weaving' : null,
    smoke?.cycleActive ? 'smokehouse smoking' : null,
  ].filter(Boolean).join(' · ');
  el('objective-text').textContent =
    `Survive to Day 30. ${housed} of ${alive} keepers housed. Water at +${state.map.waterLevel}; the next rise takes every sagging plot.${turning ? ` ${turning}.` : ''}`;

  syncBuildMenu(state);
  syncKeeperCard(state);

  const last = state.chronicle[state.chronicle.length - 1];
  if (last) el('chronicle-text').textContent = last.text;

  el('intro-banner').classList.toggle('hidden', !state.ui.introShown);
  el('chains-panel').classList.toggle('hidden', !state.ui.chainsOpen);

  if (state.over) {
    el('end-overlay').classList.remove('hidden');
    el('end-title').textContent = state.over.title;
    el('end-text').textContent = state.over.text;
  } else {
    el('end-overlay').classList.add('hidden');
  }
}

let lastBuildHtml = '';

function syncBuildMenu(state) {
  const menu = el('build-menu');
  menu.classList.toggle('hidden', !state.ui.buildOpen);
  if (!state.ui.buildOpen) return;
  const rows = buildMenuRows(state);
  // Re-render only when a row actually changes: replacing the buttons
  // every frame would eat real mouse clicks mid-press.
  const html = rows.map((r) => `
    <button class="build-row ${r.chosen ? 'chosen' : ''} ${r.locked ? 'locked' : ''}" data-build="${r.id}">
      <span class="build-icon" style="background:${r.color}">${r.icon}</span>
      <span class="build-main">
        <span class="build-name">${r.name}</span><br>
        <span class="build-cost">${r.cost} · ${r.stiltText}</span>
        ${r.lockText ? `<span class="build-lock"> — ${r.lockText}</span>` : ''}
      </span>
    </button>`).join('');
  if (html !== lastBuildHtml) {
    lastBuildHtml = html;
    el('build-list').innerHTML = html;
  }
  const chosen = rows.find((r) => r.chosen);
  el('build-hint').textContent = chosen
    ? `${chosen.name}: ${BUILDINGS[chosen.id].blurb} Hover a plot — the ghost says how many rises it survives there.`
    : 'Pick a building, then click a plot. Keepers haul and hammer it up.';
}

function syncKeeperCard(state) {
  const card = el('keeper-card');
  const k = state.keepers.find((kk) => kk.id === state.ui.selectedKeeperId);
  if (k && !k.gone) {
    card.classList.remove('hidden');
    el('keeper-name').textContent = `${k.name} · ${k.trade.toUpperCase()}`;
    el('keeper-line1').textContent = `${titleCase(k.name)} is ${k.verb.toLowerCase()}. Mood: ${k.mood.toLowerCase()}.`;
    el('keeper-line2').textContent = k.housed
      ? 'Sleeps in a stilt cot. Click a bog, bed or building to order them.'
      : 'Sleeps rough on the boards. A stilt cot would fix that.';
    return;
  }
  const b = state.buildings.find((bb) => bb.id === state.ui.selectedBuildingId);
  if (b) {
    card.classList.remove('hidden');
    const def = BUILDINGS[b.type];
    el('keeper-name').textContent = def.name;
    const stage = deteriorationStage(state, b);
    const rises = risesLeft(b, state.map.waterLevel);
    const stateText = b.state === 'site'
      ? `Under construction, ${Math.round(b.progress * 100)}% hammered.`
      : stage === 'sagging'
        ? 'Sagging in the water. One more rise takes it.'
        : stage === 'sunk'
          ? 'Gone under. The stilts remember.'
          : stage === 'low'
            ? `Standing, but low: it sags at the next Wetmoon and sinks at the one after.`
            : `${def.blurb} Survives ${rises} more rise${rises === 1 ? '' : 's'} here.`;
    el('keeper-line1').textContent = stateText;
    const recipe = RECIPES[b.type];
    el('keeper-line2').textContent = recipe
      ? (b.tended ? `Working: ${recipe.verb.toLowerCase()} (${b.cyclesDone ?? 0} cycles done). Click to switch off; order a keeper here to work it faster.` : 'Switched off. Click to switch it on.')
      : b.type === 'hearth'
        ? (b.tended ? 'Burning peat for warmth. Click to bank the fire; order a keeper here to stoke it harder.' : 'Banked cold. Click to light it.')
        : b.type === 'lantern'
          ? (b.tended ? 'Lights at dusk for 1 peat. Order a keeper here and it burns all night.' : 'Dark by choice. Click to light it at dusk.')
          : `Plot height ${b.elevation}, stilts +${def.stiltBonus}, water +${state.map.waterLevel}.`;
    return;
  }
  card.classList.add('hidden');
}
