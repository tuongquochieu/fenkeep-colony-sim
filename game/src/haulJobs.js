// Fenkeep — haul jobs: the designate-and-work system.
//
// The player clicks a bog, a reed bed, a fishing spot, a building or a
// construction site. The nearest free keeper walks there along a visible
// dotted path, works with a swinging tool, carries the load home on their
// head and deposits it. Every verb a keeper shows — CUTTING PEAT, HAULING
// THATCH, NEEDS FISH+PEAT — is set in this module, so the screenshots
// read the simulation truthfully and a starved chain names its hunger.

import { CONFIG } from './worldSeed.js';
import { tileAt, doorTile, isWalkable, walkSpeedAt } from './settlementMap.js';
import { findPath, findPathBeside } from './pathfind.js';
import { BUILDINGS } from './buildingCatalog.js';
import { HARVEST_YIELDS, tickConversion, recipeFor, dropPointFor } from './productionChains.js';
import { workSpeedFor, freeKeepers } from './colonistRoster.js';
import { bleep } from './soundBleep.js';

export function say(state, text) {
  state.chronicle.push({ day: state.clock.day, text });
  if (state.chronicle.length > 40) state.chronicle.shift();
}

let nextDesignationId = 1;

function resourceAtTile(state, tile) {
  if (!tile) return null;
  if (tile.kind === 'peat') return 'peat';
  if (tile.kind === 'reed') return 'reeds';
  if (tile.kind === 'water' && state.map.fishingSpots.some((s) => s.x === tile.x && s.y === tile.y)) return 'fish';
  return null;
}

export function designateHarvest(state, x, y) {
  const tile = tileAt(state.map, x, y);
  if (!tile) return false;
  const existing = state.designations.findIndex((d) => d.x === x && d.y === y);
  if (existing >= 0) {
    const [gone] = state.designations.splice(existing, 1);
    releaseDesignation(state, gone.id);
    return true;
  }
  const resource = resourceAtTile(state, tile);
  if (!resource) return false;
  state.designations.push({ id: nextDesignationId++, kind: 'harvest', resource, x, y });
  tile.designated = resource;
  return true;
}

function releaseDesignation(state, designationId) {
  for (const k of state.keepers) {
    if (k.job && k.job.designationId === designationId) {
      k.job = null;
      k.state = 'idle';
      k.path = null;
      k.carry = null;
      k.verb = 'WAITING';
    }
  }
  for (const t of state.map.tiles) {
    if (t.designated && !state.designations.some((d) => d.x === t.x && d.y === t.y)) {
      t.designated = null;
    }
  }
}

const TENDABLE = ['hearth', 'lantern', 'smokehouse', 'rack'];

export function toggleTend(state, building) {
  if (!TENDABLE.includes(building.type)) return false;
  building.tended = !building.tended;
  if (!building.tended) {
    for (const k of state.keepers) {
      if (k.job && k.job.kind === 'tend' && k.job.buildingId === building.id) {
        k.job = null; k.state = 'idle'; k.path = null; k.verb = 'WAITING';
      }
    }
    building.tenderId = null;
  }
  return true;
}

export function cancelKeeperJob(state, keeper) {
  if (keeper.job && keeper.job.kind === 'build') {
    const site = state.buildings.find((b) => b.id === keeper.job.buildingId);
    if (site && keeper.carry) {
      site.inTransit[keeper.carry] = Math.max(0, (site.inTransit[keeper.carry] ?? 1) - 1);
    }
  }
  keeper.job = null;
  keeper.state = 'idle';
  keeper.path = null;
  keeper.carry = null;
  keeper.verb = 'WAITING';
}

function assignTend(state, building, keeper) {
  if (!TENDABLE.includes(building.type)) return false;
  building.tended = true;
  keeper.job = { kind: 'tend', buildingId: building.id, manual: true };
  keeper.phase = 'toWork';
  building.tenderId = keeper.id;
  return true;
}

// Direct order: the selected keeper takes this target personally.
export function orderKeeper(state, keeper, x, y) {
  const tile = tileAt(state.map, x, y);
  if (!tile) return false;
  cancelKeeperJob(state, keeper);
  if (tile.buildingId !== null) {
    const b = state.buildings.find((bb) => bb.id === tile.buildingId);
    if (b && b.state === 'site') {
      keeper.job = { kind: 'build', buildingId: b.id, manual: true };
      keeper.phase = 'fetch';
      return true;
    }
    if (b && b.state === 'built' && assignTend(state, b, keeper)) return true;
  }
  let resource = resourceAtTile(state, tile);
  if (!resource && tile.kind === 'water') resource = 'fish';
  if (resource) {
    let d = state.designations.find((dd) => dd.x === x && dd.y === y);
    if (!d) {
      d = { id: nextDesignationId++, kind: 'harvest', resource, x, y };
      state.designations.push(d);
      tile.designated = resource;
    }
    keeper.job = { kind: 'harvest', designationId: d.id, resource, x, y, manual: true };
    keeper.phase = 'toWork';
    return true;
  }
  if (isWalkable(state.map, x, y)) {
    keeper.job = { kind: 'move', x, y, manual: true };
    keeper.phase = 'toWork';
    return true;
  }
  return false;
}

function nearestFreeKeeper(state, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const k of freeKeepers(state)) {
    const d = Math.abs(k.tileX - x) + Math.abs(k.tileY - y);
    if (d < bestD) { bestD = d; best = k; }
  }
  return best;
}

// The harvester a build site may pull off work: designation hands first,
// directly ordered ones last; tenders and builders are never stolen.
function stealHarvester(state, x, y) {
  let best = null;
  let bestScore = Infinity;
  for (const k of state.keepers) {
    if (k.gone || k.leaving || k.stayedIn || !k.job || k.job.kind !== 'harvest') continue;
    const d = Math.abs(k.tileX - x) + Math.abs(k.tileY - y);
    const score = d + (k.job.manual ? 100 : 0);
    if (score < bestScore) { bestScore = score; best = k; }
  }
  return best;
}

export function assignJobs(state) {
  if (state.over) return;
  if (state.clock.phase === 'night') return;

  // Tenders are manual orders only (click a keeper, then a building):
  // auto-drafting tenders starved the harvest designations.

  // Build sites: up to two builders each. A freshly staked site outranks
  // harvest work — with nobody free, the nearest harvester is pulled off
  // their designation, which waits and reassigns afterwards. While the
  // next material is out of stock, one waiting builder is enough.
  for (const site of state.buildings) {
    if (site.state !== 'site') continue;
    let builders = state.keepers.filter(
      (k) => !k.gone && k.job && k.job.kind === 'build' && k.job.buildingId === site.id,
    ).length;
    while (builders < 2) {
      const neededRes = Object.entries(site.materialsNeeded).find(
        ([res, n]) => (site.delivered[res] ?? 0) + (site.inTransit[res] ?? 0) < n,
      )?.[0];
      if (neededRes && (state.stocks[neededRes] ?? 0) <= 0 && builders >= 1) break;
      const door = doorTile(state.map, site.x, site.y, site.w, site.h) || { x: site.x, y: site.y };
      const k = nearestFreeKeeper(state, door.x, door.y) || stealHarvester(state, door.x, door.y);
      if (!k) break;
      cancelKeeperJob(state, k);
      k.job = { kind: 'build', buildingId: site.id };
      k.phase = 'fetch';
      builders++;
    }
  }

  // Harvest designations: nearest free keeper takes each unworked flag.
  for (const d of state.designations) {
    const hasWorker = state.keepers.some(
      (k) => !k.gone && k.job && k.job.designationId === d.id,
    );
    if (hasWorker) continue;
    const k = nearestFreeKeeper(state, d.x, d.y);
    if (!k) break;
    k.job = { kind: 'harvest', designationId: d.id, resource: d.resource, x: d.x, y: d.y };
    k.phase = 'toWork';
  }
}

function setPath(keeper, path) {
  if (!path || path.length === 0) return false;
  keeper.path = path;
  keeper.pathI = path.length > 1 ? 1 : 0;
  keeper.state = 'walking';
  return true;
}

function walkTo(state, keeper, tx, ty, beside = false) {
  const path = beside
    ? findPathBeside(state.map, keeper.tileX, keeper.tileY, tx, ty)
    : findPath(state.map, keeper.tileX, keeper.tileY, tx, ty);
  if (!path) {
    keeper.state = 'idle';
    keeper.verb = 'NO PATH';
    return false;
  }
  return setPath(keeper, path);
}

function walkToBuilding(state, keeper, building) {
  const door = doorTile(state.map, building.x, building.y, building.w, building.h);
  if (!door) return false;
  return walkTo(state, keeper, door.x, door.y);
}

function moveAlong(state, keeper, dt) {
  if (!keeper.path || keeper.pathI >= keeper.path.length) return true;
  const target = keeper.path[keeper.pathI];
  const tx = target.x + 0.5;
  const ty = target.y + 0.5;
  const dx = tx - keeper.x;
  const dy = ty - keeper.y;
  const dist = Math.hypot(dx, dy);
  const speed = walkSpeedAt(state.map, keeper.tileX, keeper.tileY);
  const step = speed * dt;
  keeper.walkPhase += dt * speed * 3.2;
  if (Math.abs(dx) > 0.01) keeper.facing = dx > 0 ? 1 : -1;
  if (dist <= step) {
    keeper.x = tx;
    keeper.y = ty;
    keeper.tileX = target.x;
    keeper.tileY = target.y;
    keeper.pathI++;
    return keeper.pathI >= keeper.path.length;
  }
  keeper.x += (dx / dist) * step;
  keeper.y += (dy / dist) * step;
  keeper.tileX = Math.floor(keeper.x);
  keeper.tileY = Math.floor(keeper.y);
  return false;
}

export function sendHome(state) {
  for (const k of state.keepers) {
    if (k.gone || k.leaving || k.stayedIn) continue;
    const nightDuty = k.job && k.job.kind === 'tend'
      && ['lantern', 'hearth'].includes(
        (state.buildings.find((b) => b.id === k.job.buildingId) || {}).type,
      );
    if (nightDuty) continue;
    const cot = state.buildings.find((b) => b.id === k.homeCotId && b.state === 'built');
    const hearth = state.buildings.find((b) => b.type === 'hearth' && b.state === 'built');
    const home = cot || hearth;
    k.phase = 'toHome';
    k.verb = 'HEADING HOME';
    if (home) walkToBuilding(state, k, home);
    else { k.state = 'resting'; k.verb = 'RESTING'; }
  }
}

export function wakeKeepers(state) {
  for (const k of state.keepers) {
    if (k.gone || k.leaving) continue;
    if (k.stayedIn) { k.state = 'stayedIn'; k.verb = 'STAYED IN'; continue; }
    k.state = 'idle';
    k.path = null;
    if (k.job) k.phase = k.job.kind === 'build' ? 'fetch' : 'toWork';
    k.verb = 'WAITING';
  }
}

function stepHarvest(state, k, dt) {
  const job = k.job;
  const def = HARVEST_YIELDS[job.resource];
  const tile = tileAt(state.map, job.x, job.y);
  const designationAlive = state.designations.some((d) => d.id === job.designationId);
  if (job.designationId != null && !designationAlive) { cancelKeeperJob(state, k); return; }

  if (k.phase === 'toWork') {
    k.verb = def.carryVerb.replace('HAULING', 'FOR');
    if (k.state !== 'walking') {
      if (!walkTo(state, k, job.x, job.y, job.resource === 'fish')) { cancelKeeperJob(state, k); return; }
    }
    if (moveAlong(state, k, dt)) {
      k.phase = 'working';
      k.state = 'working';
      k.workTimer = CONFIG.harvestSeconds / workSpeedFor(k, def.workKind);
      k.verb = def.verb;
      k.facing = job.x >= k.tileX ? 1 : -1;
    }
    return;
  }
  if (k.phase === 'working') {
    k.swingPhase += dt * 6;
    k.workTimer -= dt;
    if (k.workTimer > 0) return;
    if (job.resource !== 'fish') {
      if (!tile || tile.stock <= 0) { cancelKeeperJob(state, k); return; }
      tile.stock -= 1;
      if (tile.stock <= 0) {
        // The flag walks to the nearest stocked tile of the same kind, so
        // a bog or reed bed is worked across rather than abandoned.
        const kind = job.resource === 'peat' ? 'peat' : 'reed';
        let next = null;
        let bestD = Infinity;
        for (const t of state.map.tiles) {
          if (t.kind !== kind || t.stock <= 0 || t.designated) continue;
          const d = Math.abs(t.x - tile.x) + Math.abs(t.y - tile.y);
          if (d < bestD) { bestD = d; next = t; }
        }
        const idx = state.designations.findIndex((d) => d.id === job.designationId);
        tile.designated = null;
        if (next && idx >= 0) {
          state.designations[idx].x = next.x;
          state.designations[idx].y = next.y;
          next.designated = job.resource;
          job.x = next.x;
          job.y = next.y;
        } else {
          if (idx >= 0) state.designations.splice(idx, 1);
          say(state, `The ${job.resource === 'peat' ? 'bog' : 'reed bed'} is cut bare. It will grow back.`);
        }
      }
    }
    k.carry = job.resource;
    k.phase = 'toDrop';
    k.state = 'idle';
    k.verb = def.carryVerb;
    return;
  }
  if (k.phase === 'toDrop') {
    if (k.state !== 'walking') {
      const drop = dropPointFor(state, job.resource);
      if (!walkTo(state, k, drop.x, drop.y)) { cancelKeeperJob(state, k); return; }
    }
    if (moveAlong(state, k, dt)) {
      state.stocks[job.resource] = (state.stocks[job.resource] ?? 0) + 1;
      k.carry = null;
      bleep('deposit');
      k.phase = 'toWork';
      k.state = 'idle';
    }
  }
}

function stepTend(state, k, dt) {
  const building = state.buildings.find((b) => b.id === k.job.buildingId);
  if (!building || building.state !== 'built') { cancelKeeperJob(state, k); return; }
  const def = BUILDINGS[building.type];

  if (k.phase === 'toWork') {
    k.verb = 'TO TEND';
    if (k.state !== 'walking') {
      if (!walkToBuilding(state, k, building)) { cancelKeeperJob(state, k); return; }
    }
    if (moveAlong(state, k, dt)) {
      k.phase = 'tending';
      k.state = 'working';
      k.tendTimer = 0;
    }
    return;
  }

  // Hearth tenders shuttle peat from the rick between stokes.
  if (k.phase === 'fetch') {
    k.verb = 'HAULING PEAT';
    if (k.state !== 'walking') {
      const rick = state.buildings.find((b) => b.type === 'rick' && b.state === 'built');
      const ok = rick ? walkToBuilding(state, k, rick) : walkTo(state, k, k.tileX, k.tileY);
      if (!ok) { k.phase = 'tending'; k.state = 'working'; return; }
      k.carry = 'peat';
    }
    if (moveAlong(state, k, dt)) {
      k.phase = 'return';
      k.state = 'idle';
    }
    return;
  }
  if (k.phase === 'return') {
    if (k.state !== 'walking') {
      if (!walkToBuilding(state, k, building)) { k.phase = 'tending'; k.state = 'working'; return; }
    }
    if (moveAlong(state, k, dt)) {
      k.carry = null;
      k.phase = 'tending';
      k.state = 'working';
      k.tendTimer = 0;
    }
    return;
  }

  k.state = 'working';
  k.swingPhase += dt * 4;
  const recipe = recipeFor(building.type);
  if (recipe) {
    const result = tickConversion(state, building, k, dt);
    k.verb = result === 'waiting' ? recipe.waitingVerb : recipe.verb;
    if (result === 'done') bleep('chime');
    return;
  }
  if (building.type === 'hearth') {
    k.verb = state.stocks.peat > 0 ? 'STOKING' : 'HEARTH COLD';
    k.tendTimer = (k.tendTimer ?? 0) + dt;
    if (k.tendTimer >= CONFIG.hearthBurnSeconds) {
      k.tendTimer = 0;
      k.phase = 'fetch';
      k.state = 'idle';
    }
    return;
  }
  if (building.type === 'lantern') {
    const dark = state.clock.phase === 'dusk' || state.clock.phase === 'night';
    k.verb = building.lit ? 'LIGHTING' : dark ? 'LANTERN DARK' : 'TENDING';
    return;
  }
  k.verb = def.tendVerb;
}

function stepBuild(state, k, dt) {
  const site = state.buildings.find((b) => b.id === k.job.buildingId);
  if (!site || site.state !== 'site') { cancelKeeperJob(state, k); return; }
  site.inTransit = site.inTransit || {};

  const neededMaterial = () => {
    for (const [res, n] of Object.entries(site.materialsNeeded)) {
      const have = (site.delivered[res] ?? 0) + (site.inTransit[res] ?? 0);
      if (have < n) return res;
    }
    return null;
  };
  const materialsDone = () => Object.entries(site.materialsNeeded)
    .every(([res, n]) => (site.delivered[res] ?? 0) >= n);

  if (k.phase === 'fetch') {
    const res = neededMaterial();
    if (!res) {
      k.phase = materialsDone() ? 'hammer' : 'waitSite';
      k.state = 'idle';
      return;
    }
    k.verb = `FETCHING ${res.toUpperCase()}`;
    if (k.state !== 'walking') {
      if ((state.stocks[res] ?? 0) <= 0) {
        // One builder waits on the missing material; a second goes back
        // to work instead of queueing idle beside the stakes.
        const otherWaiting = state.keepers.some(
          (o) => o !== k && o.job && o.job.kind === 'build' && o.job.buildingId === site.id && o.phase === 'fetch',
        );
        if (otherWaiting) { cancelKeeperJob(state, k); return; }
        k.verb = `NEEDS ${res.toUpperCase()}`;
        return;
      }
      const drop = dropPointFor(state, res);
      if (!walkTo(state, k, drop.x, drop.y)) { k.phase = 'waitSite'; return; }
      state.stocks[res] -= 1;
      site.inTransit[res] = (site.inTransit[res] ?? 0) + 1;
      k.carry = res;
      k.phase = 'toSite';
    }
    return;
  }
  if (k.phase === 'toSite') {
    k.verb = `HAULING ${(k.carry || '').toUpperCase()}`;
    if (k.state !== 'walking') {
      if (!walkToBuilding(state, k, site)) { k.phase = 'fetch'; return; }
    }
    if (moveAlong(state, k, dt)) {
      if (k.carry) {
        site.delivered[k.carry] = (site.delivered[k.carry] ?? 0) + 1;
        site.inTransit[k.carry] = Math.max(0, (site.inTransit[k.carry] ?? 1) - 1);
        k.carry = null;
        bleep('deposit');
      }
      k.phase = 'fetch';
      k.state = 'idle';
    }
    return;
  }
  if (k.phase === 'waitSite') {
    k.verb = 'WAITING ON MATERIALS';
    if (k.state !== 'walking') walkToBuilding(state, k, site);
    else moveAlong(state, k, dt);
    if (materialsDone()) { k.phase = 'hammer'; k.state = 'idle'; }
    else if (neededMaterial()) { k.phase = 'fetch'; k.state = 'idle'; }
    return;
  }
  if (k.phase === 'hammer') {
    if (k.state !== 'walking' && k.state !== 'working') {
      if (!walkToBuilding(state, k, site)) return;
    }
    if (k.state === 'walking') {
      if (moveAlong(state, k, dt)) k.state = 'working';
      return;
    }
    k.verb = 'BUILDING';
    k.swingPhase += dt * 7;
    site.progress += (dt * workSpeedFor(k, 'build')) / CONFIG.buildSeconds;
    if (site.progress >= 1) {
      completeSite(state, site);
    }
  }
}

export function completeSite(state, site) {
  site.state = 'built';
  site.progress = 1;
  const def = BUILDINGS[site.type];
  const tall = site.elevation + def.stiltBonus >= state.map.waterLevel + 2;
  say(state, `The ${def.name.toLowerCase()} stands. ${tall ? 'Its stilts are tall.' : 'Watch the water near it.'}`);
  bleep('build');
  for (const k of state.keepers) {
    if (k.job && k.job.kind === 'build' && k.job.buildingId === site.id) {
      k.job = null; k.state = 'idle'; k.path = null; k.verb = 'WAITING';
    }
  }
  if (def.houses) {
    state.flags.housingDirty = true;
  }
}

export function stepKeepers(state, dt) {
  for (const k of state.keepers) {
    if (k.gone) continue;

    if (k.leaving) {
      k.verb = 'LEAVING';
      if (k.state !== 'walking') {
        const path = findPath(state.map, k.tileX, k.tileY, 0, Math.min(11, Math.max(3, k.tileY)));
        if (path) setPath(k, path);
        else { k.gone = true; continue; }
      }
      if (moveAlong(state, k, dt)) {
        k.gone = true;
        state.flags.housingDirty = true;
      }
      continue;
    }

    if (k.stayedIn) {
      k.state = 'stayedIn';
      k.verb = 'STAYED IN';
      continue;
    }

    if (k.phase === 'toHome') {
      if (k.state === 'walking' && moveAlong(state, k, dt)) {
        k.state = 'resting';
        k.verb = 'RESTING';
        k.phase = 'rest';
      }
      continue;
    }
    if (k.phase === 'rest') continue;

    if (!k.job) {
      k.state = 'idle';
      k.verb = 'WAITING';
      continue;
    }

    switch (k.job.kind) {
      case 'harvest': stepHarvest(state, k, dt); break;
      case 'tend': stepTend(state, k, dt); break;
      case 'build': stepBuild(state, k, dt); break;
      case 'move': {
        k.verb = 'WALKING';
        if (k.state !== 'walking') {
          if (!walkTo(state, k, k.job.x, k.job.y)) cancelKeeperJob(state, k);
        } else if (moveAlong(state, k, dt)) {
          cancelKeeperJob(state, k);
        }
        break;
      }
      default: cancelKeeperJob(state, k);
    }
  }
}
