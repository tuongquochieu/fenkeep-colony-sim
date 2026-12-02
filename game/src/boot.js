// Fenkeep boot: wires the page together — canvas sizing, mouse and keyboard
// orders, the fixed-timestep loop, and the window.fenkeep hooks the
// playtest drives. A ?shot=<scene>&seed=1 URL composes a screenshot scene
// through the shot director and freezes it for capture.

import { CONFIG } from './worldSeed.js';
import { createInitialState, stepSimulation, fastForward } from './simulation.js';
import { renderWorld, screenToTile, viewTransform } from './drawWorld.js';
import { syncHud } from './drawHud.js';
import { designateHarvest, toggleTend, orderKeeper, cancelKeeperJob } from './haulJobs.js';
import { toggleBuildMenu, chooseBuilding, placeBuilding } from './buildMenu.js';
import { tileAt } from './settlementMap.js';
import { composeShot } from './shotDirector.js';
import { bleep, setMuted } from './soundBleep.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1);
const shot = params.get('shot');

const state = createInitialState(seed);
if (shot) composeShot(state, shot);

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

function fitCanvas() {
  const stage = document.getElementById('stage');
  const availW = stage.clientWidth - 8;
  const availH = stage.clientHeight - 8;
  const scale = Math.min(availW / CONFIG.viewW, availH / CONFIG.viewH);
  canvas.style.width = `${Math.floor(CONFIG.viewW * scale)}px`;
  canvas.style.height = `${Math.floor(CONFIG.viewH * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    sx: ((event.clientX - rect.left) / rect.width) * CONFIG.viewW,
    sy: ((event.clientY - rect.top) / rect.height) * CONFIG.viewH,
  };
}

function keeperAtTile(x, y) {
  return state.keepers.find(
    (k) => !k.gone && Math.abs(k.tileX - x) <= 0 && Math.abs(k.tileY - y) <= 0,
  ) || state.keepers.find(
    (k) => !k.gone && Math.abs(k.x - (x + 0.5)) < 0.7 && Math.abs(k.y - (y + 0.5)) < 0.9,
  );
}

function handleTileClick(x, y) {
  state.ui.introShown = false;
  if (state.over) return;
  const tile = tileAt(state.map, x, y);
  if (!tile) return;

  if (state.ui.chosenBuilding) {
    const def = state.ui.chosenBuilding;
    const site = placeBuilding(state, def, x, y);
    if (site) {
      state.ui.chosenBuilding = null;
      state.ui.selectedBuildingId = site.id;
    } else {
      bleep('alarm');
    }
    return;
  }

  const keeper = keeperAtTile(x, y);
  if (keeper) {
    state.ui.selectedKeeperId = keeper.id;
    state.ui.selectedBuildingId = null;
    bleep('click');
    return;
  }

  if (tile.buildingId !== null) {
    const b = state.buildings.find((bb) => bb.id === tile.buildingId);
    if (b) {
      state.ui.selectedBuildingId = b.id;
      state.ui.selectedKeeperId = null;
      if (b.state === 'built' || b.state === 'sagging') {
        toggleTend(state, b);
      }
      bleep('click');
      return;
    }
  }

  const selected = state.keepers.find((k) => k.id === state.ui.selectedKeeperId && !k.gone);
  if (selected) {
    if (orderKeeper(state, selected, x, y)) {
      bleep('click');
      return;
    }
  }

  if (designateHarvest(state, x, y)) {
    bleep('click');
    return;
  }

  state.ui.selectedKeeperId = null;
  state.ui.selectedBuildingId = null;
}

canvas.addEventListener('click', (event) => {
  const { sx, sy } = canvasPoint(event);
  const { x, y } = screenToTile(state, sx, sy);
  handleTileClick(x, y);
});

canvas.addEventListener('mousemove', (event) => {
  const { sx, sy } = canvasPoint(event);
  const { x, y } = screenToTile(state, sx, sy);
  state.ui.hoverTile = { x, y };
});

canvas.addEventListener('mouseleave', () => {
  state.ui.hoverTile = null;
});

function setSpeed(speed) {
  state.ui.speed = speed;
  if (speed > 0) state.frozen = false;
}

function toggleZoom() {
  state.ui.zoom = state.ui.zoom === 1 ? 2 : 1;
  if (state.ui.zoom === 2) {
    const k = state.keepers.find((kk) => kk.id === state.ui.selectedKeeperId);
    const cx = k ? k.x * CONFIG.tile : CONFIG.viewW / 2;
    const cy = k ? k.y * CONFIG.tile : CONFIG.viewH / 2;
    state.ui.camX = cx - CONFIG.viewW / 4;
    state.ui.camY = cy - CONFIG.viewH / 4;
  } else {
    state.ui.camX = 0;
    state.ui.camY = 0;
  }
}

document.getElementById('btn-pause').addEventListener('click', () => setSpeed(state.ui.speed === 0 ? 1 : 0));
document.getElementById('btn-1x').addEventListener('click', () => setSpeed(1));
document.getElementById('btn-3x').addEventListener('click', () => setSpeed(3));
document.getElementById('btn-build').addEventListener('click', () => { toggleBuildMenu(state); bleep('click'); });
document.getElementById('btn-chains').addEventListener('click', () => { state.ui.chainsOpen = !state.ui.chainsOpen; bleep('click'); });
document.getElementById('btn-zoom').addEventListener('click', toggleZoom);
document.getElementById('btn-sound').addEventListener('click', () => {
  state.ui.muted = setMuted(!state.ui.muted);
});
document.getElementById('btn-restart').addEventListener('click', () => location.reload());

document.getElementById('build-list').addEventListener('click', (event) => {
  const btn = event.target.closest('[data-build]');
  if (!btn) return;
  chooseBuilding(state, btn.dataset.build);
  bleep('click');
});

document.getElementById('roster-list').addEventListener('click', (event) => {
  const row = event.target.closest('[data-keeper]');
  if (!row) return;
  state.ui.selectedKeeperId = Number(row.dataset.keeper);
  state.ui.selectedBuildingId = null;
  bleep('click');
});

window.addEventListener('keydown', (event) => {
  if (event.key === ' ') {
    event.preventDefault();
    setSpeed(state.ui.speed === 0 ? 1 : 0);
  } else if (event.key === '1') setSpeed(1);
  else if (event.key === '3') setSpeed(3);
  else if (event.key === 'b' || event.key === 'B') toggleBuildMenu(state);
  else if (event.key === 'c' || event.key === 'C') state.ui.chainsOpen = !state.ui.chainsOpen;
  else if (event.key === 'z' || event.key === 'Z') toggleZoom();
  else if (event.key === 'm' || event.key === 'M') state.ui.muted = setMuted(!state.ui.muted);
  else if (event.key === 'Escape') {
    state.ui.buildOpen = false;
    state.ui.chosenBuilding = null;
    state.ui.chainsOpen = false;
    state.ui.selectedKeeperId = null;
    state.ui.selectedBuildingId = null;
  } else if (event.key.startsWith('Arrow') && state.ui.zoom === 2) {
    event.preventDefault();
    const step = 24;
    if (event.key === 'ArrowLeft') state.ui.camX -= step;
    if (event.key === 'ArrowRight') state.ui.camX += step;
    if (event.key === 'ArrowUp') state.ui.camY -= step;
    if (event.key === 'ArrowDown') state.ui.camY += step;
  }
});

// Playtest hooks: the same calls the mouse makes, scriptable.
window.fenkeep = {
  state,
  step(seconds) { fastForward(state, seconds); },
  designate(x, y) { return designateHarvest(state, x, y); },
  order(name, x, y) {
    const k = state.keepers.find((kk) => kk.name === name);
    return k ? orderKeeper(state, k, x, y) : false;
  },
  place(type, x, y) { return placeBuilding(state, type, x, y); },
  tend(type) {
    const b = state.buildings.find((bb) => bb.type === type && bb.state === 'built');
    return b ? toggleTend(state, b) : false;
  },
  cancel(name) {
    const k = state.keepers.find((kk) => kk.name === name);
    if (k) cancelKeeperJob(state, k);
  },
  setSpeed,
  view() { return viewTransform(state); },
};

let lastTime = performance.now();
let accumulator = 0;
let animT = 0;
let firstFrame = true;

function frame(now) {
  const realDt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (!state.frozen) {
    animT += realDt;
    accumulator += realDt * state.ui.speed;
    const step = 1 / 30;
    let guard = 0;
    while (accumulator >= step && guard < 12) {
      stepSimulation(state, step);
      accumulator -= step;
      guard++;
    }
    if (guard >= 12) accumulator = 0;
  }
  renderWorld(ctx, state, state.frozen ? state.frozenAnimT : animT);
  syncHud(state);
  if (firstFrame) {
    firstFrame = false;
    window.__fenkeepReady = true;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
