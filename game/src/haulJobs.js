// Fenkeep — how work finds hands.
//
// The player speaks in flags and switches: a harvest designation says
// "this tile, keep cutting", a tended building says "keep this mouth
// fed". assignJobs turns those wishes into keeper jobs every tick —
// build sites first, then harvest flags, then tenders for the switched
// -on buildings, so a tender never starves a flag the player planted.
// Each job is a small loop of phases (walk out, work, carry home) and
// stepKeepers advances every loop by dt. A keeper ordered by hand keeps
// that job until it finishes or the player cancels it; automatic jobs
// dissolve the moment their reason does.

import { CONFIG } from './worldSeed.js';
import { tileAt, doorTile, isWalkable, walkSpeedAt } from './settlementMap.js';
import { findPath, findPathBeside } from './pathfind.js';
import { BUILDINGS } from './buildingCatalog.js';
import { HARVEST_YIELDS, tickConversion, recipeFor, dropPointFor } from './productionChains.js';
import { workSpeedFor, freeKeepers, assignHousing } from './colonistRoster.js';
import { bleep } from './soundBleep.js';

let nextDesignationId = 1;

const TENDABLE = ['hearth', 'lantern', 'smokehouse', 'rack'];

export function say(state, text) {
  state.chronicle.push({ day: state.clock.day, text });
  if (state.chronicle.length > 80) state.chronicle.splice(0, state.chronicle.length - 80);
}

function resourceAtTile(state, tile) {
  if (!tile) return null;
  if (tile.kind === 'peat') return 'peat';
  if (tile.kind === 'reed') return 'reeds';
  if (tile.kind === 'water') {
    const spot = state.map.fishingSpots?.some((s) => s.x === tile.x && s.y === tile.y);
    return spot ? 'fish' : null;
  }
  return null;
}

function clearTileFlag(state, d) {
  const t = tileAt(state.map, d.x, d.y);
  if (t && !state.designations.some((o) => o.x === t.x && o.y === t.y)) {
    t.designated = null;
  }
}

function dropDesignation(state, d) {
  const i = state.designations.findIndex((o) => o.id === d.id);
  if (i >= 0) state.designations.splice(i, 1);
  clearTileFlag(state, d);
  for (const k of state.keepers) {
    if (k.job && k.job.designationId === d.id) cancelKeeperJob(state, k);
  }
}

export function designateHarvest(state, x, y) {
  const tile = tileAt(state.map, x, y);
  const resource = resourceAtTile(state, tile);
  if (!resource) return false;
  const existing = state.designations.find((d) => d.x === x && d.y === y);
  if (existing) {
    dropDesignation(state, existing);
    bleep('click');
    return true;
  }
  state.designations.push({ id: nextDesignationId++, kind: 'harvest', resource, x, y });
  tile.designated = resource;
  bleep('click');
  return true;
}

function buildingById(state, id) {
  return state.buildings.find((b) => b.id === id) || null;
}

function tenderOf(state, building) {
  return state.keepers.find(
    (k) => !k.gone && k.job && k.job.kind === 'tend' && k.job.buildingId === building.id,
  ) || null;
}

export function toggleTend(state, building) {
  if (!TENDABLE.includes(building.type)) return false;
  if (building.state !== 'built' && building.state !== 'sagging') return false;
  building.tended = !building.tended;
  if (!building.tended) {
    const tender = tenderOf(state, building);
    if (tender) cancelKeeperJob(state, tender);
    building.tenderId = null;
  }
  bleep('click');
  return true;
}

function assignTend(state, building, keeper, manual = false) {
  keeper.job = { kind: 'tend', buildingId: building.id, manual };
  keeper.phase = 'toWork';
  keeper.path = null;
  building.tenderId = keeper.id;
}

export function cancelKeeperJob(state, keeper) {
  if (keeper.job && keeper.job.kind === 'build' && keeper.carry) {
    const site = buildingById(state, keeper.job.buildingId);
    if (site) {
      site.inTransit[keeper.carry] = Math.max(0, (site.inTransit[keeper.carry] ?? 1) - 1);
      state.stocks[keeper.carry] = (state.stocks[keeper.carry] ?? 0) + 1;
    }
  }
  if (keeper.job && keeper.job.kind === 'tend') {
    const b = buildingById(state, keeper.job.buildingId);
    if (b && b.tenderId === keeper.id) b.tenderId = null;
  }
  keeper.job = null;
  keeper.path = null;
  keeper.phase = null;
  keeper.carry = null;
  keeper.workKind = null;
  keeper.state = 'idle';
  keeper.verb = 'WAITING';
}

export function orderKeeper(state, keeper, x, y) {
  if (!keeper || keeper.gone) return false;
  const tile = tileAt(state.map, x, y);
  if (!tile) return false;
  cancelKeeperJob(state, keeper);

  if (tile.buildingId != null) {
    const b = buildingById(state, tile.buildingId);
    if (b && b.state === 'site') {
      keeper.job = { kind: 'build', buildingId: b.id, manual: true };
      keeper.phase = 'fetch';
      return true;
    }
    if (b && TENDABLE.includes(b.type) && (b.state === 'built' || b.state === 'sagging')) {
      b.tended = true;
      assignTend(state, b, keeper, true);
      return true;
    }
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
  let bestDist = Infinity;
  for (const k of freeKeepers(state)) {
    const dist = Math.abs(k.tileX - x) + Math.abs(k.tileY - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = k;
    }
  }
  return best;
}

function stealHarvester(state, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const k of state.keepers) {
    if (k.gone || k.leaving || k.stayedIn) continue;
    if (!k.job || k.job.kind !== 'harvest' || k.job.manual) continue;
    const dist = Math.abs(k.tileX - x) + Math.abs(k.tileY - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = k;
    }
  }
  if (best) cancelKeeperJob(state, best);
  return best;
}

function siteNeedsMaterial(site) {
  return Object.entries(site.materialsNeeded ?? {}).some(
    ([res, n]) => (site.delivered[res] ?? 0) + (site.inTransit[res] ?? 0) < n,
  );
}

function stealTender(state, types) {
  for (const type of types) {
    for (const k of state.keepers) {
      if (k.gone || k.leaving || k.stayedIn) continue;
      if (!k.job || k.job.kind !== 'tend' || k.job.manual) continue;
      const b = buildingById(state, k.job.buildingId);
      if (b && b.type === type) {
        cancelKeeperJob(state, k);
        return k;
      }
    }
  }
  return null;
}

function bestFreeKeeper(state, x, y, workKind) {
  let best = null;
  let bestScore = -Infinity;
  for (const k of freeKeepers(state)) {
    const dist = Math.abs(k.tileX - x) + Math.abs(k.tileY - y);
    const score = workSpeedFor(k, workKind) * 100 - dist;
    if (score > bestScore) {
      bestScore = score;
      best = k;
    }
  }
  return best;
}

export function assignJobs(state) {
  if (state.clock.phase === 'night') return;

  // Harvest flags first: a flag the player planted is a promise, and a
  // tender drafted over it starves every chain downstream.
  for (const d of state.designations) {
    const worked = state.keepers.some((k) => !k.gone && k.job && k.job.designationId === d.id);
    if (worked) continue;
    const workKind = HARVEST_YIELDS[d.resource]?.workKind ?? d.resource;
    const k = bestFreeKeeper(state, d.x, d.y, workKind)
      || stealTender(state, ['lantern', 'hearth']);
    if (k) {
      k.job = { kind: 'harvest', designationId: d.id, resource: d.resource, x: d.x, y: d.y };
      k.phase = 'toWork';
    }
  }

  for (const site of state.buildings) {
    if (site.state !== 'site') continue;
    const builders = state.keepers.filter(
      (k) => !k.gone && k.job && k.job.kind === 'build' && k.job.buildingId === site.id,
    ).length;
    const wanted = siteNeedsMaterial(site) ? 2 : 1;
    for (let slot = builders; slot < wanted; slot++) {
      const k = bestFreeKeeper(state, site.x, site.y, 'build')
        || stealTender(state, ['rack', 'smokehouse', 'lantern', 'hearth']);
      if (!k) break;
      k.job = { kind: 'build', buildingId: site.id };
      k.phase = 'fetch';
    }
  }

  // Hearth and lantern tenders keep the night at bay; recipe tenders
  // only speed a conversion that already runs at half rate unattended,
  // so they take whoever is left.
  const tendOrder = ['hearth', 'lantern', 'smokehouse', 'rack'];
  const tendTargets = state.buildings
    .filter((b) => TENDABLE.includes(b.type) && b.tended && (b.state === 'built' || b.state === 'sagging'))
    .sort((a, b) => tendOrder.indexOf(a.type) - tendOrder.indexOf(b.type));
  for (const b of tendTargets) {
    if (tenderOf(state, b)) continue;
    const recipe = recipeFor(b.type);
    const k = recipe
      ? bestFreeKeeper(state, b.x, b.y, recipe.workKind)
      : nearestFreeKeeper(state, b.x, b.y);
    if (k) assignTend(state, b, k);
  }
}

export function sendHome(state) {
  for (const k of state.keepers) {
    if (k.gone) continue;
    const nightDuty = k.job && k.job.kind === 'tend' && (() => {
      const b = buildingById(state, k.job.buildingId);
      return b && (b.type === 'hearth' || b.type === 'lantern');
    })();
    if (nightDuty) continue;
    cancelKeeperJob(state, k);
    let home = { x: 8, y: 6 };
    if (k.homeCotId != null) {
      const cot = buildingById(state, k.homeCotId);
      if (cot) home = doorTile(state.map, cot.x, cot.y, cot.w, cot.h) || home;
    }
    k.job = { kind: 'move', x: home.x, y: home.y, homeward: true };
    k.phase = 'toWork';
  }
}

export function wakeKeepers(state) {
  for (const k of state.keepers) {
    if (k.gone) continue;
    if (k.state === 'resting') {
      k.state = 'idle';
      k.verb = 'WAITING';
    }
    if (k.job && k.job.homeward) cancelKeeperJob(state, k);
    k.stayedIn = false;
  }
}

// ---- movement ------------------------------------------------------------

function planPath(state, k, tx, ty, beside = false) {
  const path = beside
    ? findPathBeside(state.map, k.tileX, k.tileY, tx, ty)
    : findPath(state.map, k.tileX, k.tileY, tx, ty);
  if (!path || path.length === 0) return false;
  k.path = path;
  k.pathI = path.length > 1 && path[0].x === k.tileX && path[0].y === k.tileY ? 1 : 0;
  return true;
}

function walkToward(state, k, tx, ty, dt, beside = false) {
  if (!k.path) {
    if (!planPath(state, k, tx, ty, beside)) return 'blocked';
  }
  const target = k.path[k.pathI];
  if (!target) {
    k.path = null;
    return 'arrived';
  }
  const destX = target.x + 0.5;
  const destY = target.y + 0.5;
  const dx = destX - k.x;
  const dy = destY - k.y;
  const dist = Math.hypot(dx, dy);
  const speed = walkSpeedAt(state.map, k.tileX, k.tileY) || CONFIG.keeperSpeed;
  const step = speed * dt;
  k.state = 'walking';
  k.walkPhase += dt * speed;
  if (dx !== 0) k.facing = dx > 0 ? 1 : -1;
  if (dist <= step || dist < 0.05) {
    k.x = destX;
    k.y = destY;
    k.pathI += 1;
    if (k.pathI >= k.path.length) {
      k.path = null;
      return 'arrived';
    }
  } else {
    k.x += (dx / dist) * step;
    k.y += (dy / dist) * step;
  }
  return 'walking';
}

function walkToBuilding(state, k, building, dt) {
  const door = doorTile(state.map, building.x, building.y, building.w, building.h);
  if (!door) return 'blocked';
  return walkToward(state, k, door.x, door.y, dt);
}

// ---- job steps -----------------------------------------------------------

function retargetDesignation(state, d) {
  const kind = d.resource === 'peat' ? 'peat' : d.resource === 'reeds' ? 'reed' : null;
  if (!kind) return false;
  let best = null;
  let bestDist = Infinity;
  for (const t of state.map.tiles) {
    if (t.kind !== kind || (t.stock ?? 0) <= 0) continue;
    if (state.designations.some((o) => o.id !== d.id && o.x === t.x && o.y === t.y)) continue;
    const dist = Math.abs(t.x - d.x) + Math.abs(t.y - d.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = t;
    }
  }
  if (!best) return false;
  clearTileFlag(state, d);
  d.x = best.x;
  d.y = best.y;
  best.designated = d.resource;
  return true;
}

function rotateFishingSpot(state, d) {
  const spots = state.map.fishingSpots ?? [];
  if (spots.length < 2) return;
  const others = spots.filter((s) => !(s.x === d.x && s.y === d.y));
  const pick = state.rng?.int ? state.rng.int(0, others.length - 1) : 0;
  const next = others[pick];
  clearTileFlag(state, d);
  d.x = next.x;
  d.y = next.y;
  const t = tileAt(state.map, next.x, next.y);
  if (t) t.designated = 'fish';
}

function stepHarvest(state, k, dt) {
  const job = k.job;
  const d = state.designations.find((o) => o.id === job.designationId);
  if (!d) {
    cancelKeeperJob(state, k);
    return;
  }
  job.x = d.x;
  job.y = d.y;
  const yieldDef = HARVEST_YIELDS[job.resource];
  const tile = tileAt(state.map, d.x, d.y);

  if (k.phase === 'toWork' || !k.phase) {
    k.verb = yieldDef.verb;
    const r = walkToward(state, k, d.x, d.y, dt, job.resource === 'fish');
    if (r === 'blocked') {
      if (!retargetDesignation(state, d)) dropDesignation(state, d);
      k.path = null;
    } else if (r === 'arrived') {
      if (job.resource !== 'fish' && tile && (tile.stock ?? 0) <= 0) {
        if (!retargetDesignation(state, d)) {
          dropDesignation(state, d);
          return;
        }
        k.path = null;
        return;
      }
      k.phase = 'working';
      k.workTimer = CONFIG.harvestSeconds * (job.resource === 'fish' ? 2.5 : 1);
      k.workKind = yieldDef.workKind;
    }
    return;
  }

  if (k.phase === 'working') {
    k.state = 'working';
    k.verb = yieldDef.verb;
    k.swingPhase += dt;
    k.workTimer -= dt * workSpeedFor(k, yieldDef.workKind);
    if (k.workTimer <= 0) {
      if (tile && job.resource !== 'fish') tile.stock = Math.max(0, (tile.stock ?? 0) - 1);
      k.carry = job.resource;
      k.verb = yieldDef.carryVerb;
      k.phase = 'carry';
      k.path = null;
    }
    return;
  }

  if (k.phase === 'carry') {
    const drop = dropPointFor(state, job.resource);
    const r = walkToward(state, k, drop.x, drop.y, dt, true);
    if (r === 'arrived' || r === 'blocked') {
      state.stocks[job.resource] = (state.stocks[job.resource] ?? 0) + 1;
      k.carry = null;
      if (job.resource === 'fish') rotateFishingSpot(state, d);
      const depleted = job.resource !== 'fish' && tile && (tile.stock ?? 0) <= 0;
      if (depleted && !retargetDesignation(state, d)) {
        dropDesignation(state, d);
        return;
      }
      k.phase = 'toWork';
      k.path = null;
    }
  }
}

function stepTend(state, k, dt) {
  const b = buildingById(state, k.job.buildingId);
  if (!b || !b.tended || (b.state !== 'built' && b.state !== 'sagging')) {
    cancelKeeperJob(state, k);
    return;
  }
  const def = BUILDINGS[b.type];
  if (k.phase !== 'tending') {
    k.verb = def.tendVerb ?? 'TENDING';
    const r = walkToBuilding(state, k, b, dt);
    if (r === 'blocked') {
      cancelKeeperJob(state, k);
    } else if (r === 'arrived') {
      k.phase = 'tending';
      k.path = null;
    }
    return;
  }
  k.state = 'working';
  k.swingPhase += dt;
  const recipe = recipeFor(b.type);
  if (recipe) {
    const result = tickConversion(state, b, k, dt);
    k.verb = result === 'waiting' ? recipe.waitingVerb : recipe.verb;
    k.workKind = recipe.workKind;
  } else {
    k.verb = def.tendVerb ?? 'TENDING';
    k.tendTimer += dt;
  }
}

function missingMaterial(state, site) {
  for (const [res, n] of Object.entries(site.materialsNeeded ?? {})) {
    if ((site.delivered[res] ?? 0) + (site.inTransit[res] ?? 0) < n) return res;
  }
  return null;
}

function materialsComplete(site) {
  return Object.entries(site.materialsNeeded ?? {}).every(
    ([res, n]) => (site.delivered[res] ?? 0) >= n,
  );
}

function nearestPorch(state, k) {
  let best = null;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    if (b.state !== 'built' && b.state !== 'sagging') continue;
    const door = doorTile(state.map, b.x, b.y, b.w, b.h);
    if (!door) continue;
    const dist = Math.abs(door.x - k.tileX) + Math.abs(door.y - k.tileY) + (b.type === 'hearth' ? 0 : 0.5);
    if (dist < bestDist) {
      bestDist = dist;
      best = door;
    }
  }
  return best || { x: 8, y: 6 };
}

function stepBuild(state, k, dt) {
  const site = buildingById(state, k.job.buildingId);
  if (!site || site.state !== 'site') {
    cancelKeeperJob(state, k);
    return;
  }
  site.inTransit = site.inTransit || {};
  site.delivered = site.delivered || {};

  if (k.phase === 'fetch' || !k.phase) {
    if (materialsComplete(site)) {
      k.phase = 'build';
      k.path = null;
      return;
    }
    const res = missingMaterial(state, site);
    if (!res) {
      k.phase = 'build';
      return;
    }
    if ((state.stocks[res] ?? 0) <= 0) {
      k.verb = `NEEDS ${res.toUpperCase()}`;
      k.state = 'idle';
      return;
    }
    const source = nearestPorch(state, k);
    k.verb = `FETCHING ${res.toUpperCase()}`;
    const r = walkToward(state, k, source.x, source.y, dt);
    if (r === 'arrived' || r === 'blocked') {
      if ((state.stocks[res] ?? 0) > 0) {
        state.stocks[res] -= 1;
        site.inTransit[res] = (site.inTransit[res] ?? 0) + 1;
        k.carry = res;
        k.verb = `HAULING ${res.toUpperCase()}`;
        k.phase = 'deliver';
        k.path = null;
      }
    }
    return;
  }

  if (k.phase === 'deliver') {
    const r = walkToBuilding(state, k, site, dt);
    if (r === 'arrived' || r === 'blocked') {
      if (k.carry) {
        site.delivered[k.carry] = (site.delivered[k.carry] ?? 0) + 1;
        site.inTransit[k.carry] = Math.max(0, (site.inTransit[k.carry] ?? 1) - 1);
        k.carry = null;
      }
      k.phase = materialsComplete(site) ? 'build' : 'fetch';
      k.path = null;
    }
    return;
  }

  if (k.phase === 'build') {
    const r = walkToBuilding(state, k, site, dt);
    if (r === 'walking') {
      k.verb = 'BUILDING';
      return;
    }
    k.state = 'working';
    k.verb = 'BUILDING';
    k.swingPhase += dt;
    site.progress += (dt * workSpeedFor(k, 'build')) / CONFIG.buildSeconds;
    if (site.progress >= 1) completeSite(state, site);
  }
}

function stepMove(state, k, dt) {
  const r = walkToward(state, k, k.job.x, k.job.y, dt);
  k.verb = k.job.homeward ? 'HEADING HOME' : 'WALKING';
  if (r === 'arrived' || r === 'blocked') {
    const homeward = k.job.homeward;
    cancelKeeperJob(state, k);
    if (homeward) {
      k.state = 'resting';
      k.verb = 'RESTING';
    }
  }
}

export function completeSite(state, site) {
  site.state = 'built';
  site.progress = 1;
  for (const k of state.keepers) {
    if (k.job && k.job.kind === 'build' && k.job.buildingId === site.id) {
      cancelKeeperJob(state, k);
    }
  }
  assignHousing(state);
  say(state, `The ${BUILDINGS[site.type].name.toLowerCase()} stands on its poles.`);
  bleep('click');
}

export function stepKeepers(state, dt) {
  for (const k of state.keepers) {
    if (k.gone) continue;
    k.tileX = Math.floor(k.x);
    k.tileY = Math.floor(k.y);
    if (!k.job) {
      if (k.state !== 'resting') {
        k.state = 'idle';
        k.verb = 'WAITING';
      }
      continue;
    }
    switch (k.job.kind) {
      case 'harvest':
        stepHarvest(state, k, dt);
        break;
      case 'tend':
        stepTend(state, k, dt);
        break;
      case 'build':
        stepBuild(state, k, dt);
        break;
      case 'move':
        stepMove(state, k, dt);
        break;
      default:
        cancelKeeperJob(state, k);
    }
    k.tileX = Math.floor(k.x);
    k.tileY = Math.floor(k.y);
  }
}
