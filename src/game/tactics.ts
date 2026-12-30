import type { AiRivalState } from './ai';
import type { CombatUnit } from './combat';
import { getSiegeStandoff, getStationWeaponRange } from './stationWeapons';
import type { CtfSnapshot, StationSnapshot, TeamId } from './types';

const SIEGE_SEARCH_RANGE = 330;
const DEFEND_SEARCH_RANGE = 260;
const SIEGE_ORDER_SEC = 70;
const SIEGE_PAUSE_SEC = 12;
const RALLY_MARGIN = 16;
const CARRIER_ESCORTS = 2;
const MAX_INTERCEPTORS = 3;
const ESCORT_SEARCH_RANGE = 420;
const PUSH_RALLY_SEC = 12;
const PUSH_GROUP_RANGE = 85;

export interface StationOrder {
  kind: 'siege' | 'defend';
  stationId: number;
  slot: number;
  squadSize: number;
}

interface TeamPlan {
  siegeStationId: number | null;
  timer: number;
  /** Runner whose flag push is being organised, and how long it has waited for its group. */
  pushRunnerId: number | null;
  pushWaitSec: number;
  pushLaunched: boolean;
}

export type TacticsState = Record<TeamId, TeamPlan>;

export function createTacticsState(): TacticsState {
  return {
    alpha: { siegeStationId: null, timer: SIEGE_PAUSE_SEC, pushRunnerId: null, pushWaitSec: 0, pushLaunched: false },
    bravo: { siegeStationId: null, timer: SIEGE_PAUSE_SEC, pushRunnerId: null, pushWaitSec: 0, pushLaunched: false },
  };
}

const isArmed = (st: StationSnapshot): boolean => (st.turretLevel ?? 0) > 0;
const isHostile = (st: StationSnapshot, team: TeamId): boolean => st.owner !== 'neutral' && st.owner !== team;

/**
 * Bots that should drop what they are doing because a flag is moving: the nearest teammates
 * shield a carrier, and only the nearest few defenders chase so the rest keep playing the map.
 */
export function planFlagDuties(
  rivals: AiRivalState[],
  units: CombatUnit[] | undefined,
  ctf: CtfSnapshot | undefined,
  escortIds: ReadonlySet<number>,
): { shields: Map<number, number>; interceptors: Set<number> } {
  const shields = new Map<number, number>();
  const interceptors = new Set<number>();
  if (!units || !ctf) return { shields, interceptors };

  for (const flag of [ctf.alphaFieldFlag, ctf.bravoFieldFlag]) {
    if (flag.state !== 'carried' || flag.carrierId === null) continue;
    const carrier = units[flag.carrierId];
    if (!carrier?.alive) continue;
    const byDistance = rivals
      .filter((r) => r.id !== flag.carrierId && !escortIds.has(r.id) && units[r.id]?.alive)
      .map((r) => ({
        r,
        d: Math.hypot(r.vehicle.posX - carrier.vehicle.posX, r.vehicle.posZ - carrier.vehicle.posZ),
      }))
      .sort((a, b) => a.d - b.d);
    byDistance
      .filter(({ r, d }) => r.team === carrier.profile.team && d < ESCORT_SEARCH_RANGE)
      .slice(0, CARRIER_ESCORTS)
      .forEach(({ r }, slot) => shields.set(r.id, slot));
    byDistance
      .filter(({ r }) => r.team !== carrier.profile.team)
      .slice(0, MAX_INTERCEPTORS)
      .forEach(({ r }) => interceptors.add(r.id));
  }
  return { shields, interceptors };
}

/** Repair pad this team can use within reach of (x, z). */
export function findRepairPad(
  team: TeamId,
  x: number,
  z: number,
  maxDist: number,
  stations: StationSnapshot[] | undefined,
): StationSnapshot | null {
  let best: StationSnapshot | null = null;
  let bestDist = maxDist;
  for (const st of stations ?? []) {
    if (st.type !== 'heal' || isHostile(st, team)) continue;
    const d = Math.hypot(st.x - x, st.z - z);
    if (d < bestDist) {
      bestDist = d;
      best = st;
    }
  }
  return best;
}

/** Nearest free roamer to the runner, who joins the cover bot so flag runs are made by three. */
export function pickFlagWingman(
  runner: AiRivalState,
  rivals: AiRivalState[],
  units: CombatUnit[] | undefined,
  busyIds: ReadonlySet<number>,
): number | null {
  let best: number | null = null;
  let bestDist = ESCORT_SEARCH_RANGE;
  for (const r of rivals) {
    if (r.team !== runner.team || r.role !== 'roam' || busyIds.has(r.id)) continue;
    const u = units?.[r.id];
    if (!u?.alive || u.hp < u.maxHp * 0.4) continue;
    const d = Math.hypot(r.vehicle.posX - runner.vehicle.posX, r.vehicle.posZ - runner.vehicle.posZ);
    if (d < bestDist) {
      bestDist = d;
      best = r.id;
    }
  }
  return best;
}

/**
 * Runners first stop at the repair pad near the enemy flag, heal up and wait briefly for their
 * group. Returns the pad to hold at, or null when it is time to go for the flag.
 */
export function getPushRally(
  state: TacticsState,
  runner: AiRivalState,
  rivals: AiRivalState[],
  units: CombatUnit[] | undefined,
  stations: StationSnapshot[] | undefined,
  flagX: number,
  flagZ: number,
  dt: number,
): StationSnapshot | null {
  const plan = state[runner.team];
  if (plan.pushRunnerId !== runner.id) {
    plan.pushRunnerId = runner.id;
    plan.pushWaitSec = 0;
    plan.pushLaunched = false;
  }
  const pad = findRepairPad(runner.team, flagX, flagZ, 220, stations);
  if (plan.pushLaunched || !pad) return null;
  const v = runner.vehicle;
  if (Math.hypot(pad.x - v.posX, pad.z - v.posZ) > pad.radius * 1.2) return pad;

  plan.pushWaitSec += dt;
  const friends = rivals.filter(
    (r) =>
      r !== runner &&
      r.team === runner.team &&
      units?.[r.id]?.alive !== false &&
      Math.hypot(r.vehicle.posX - v.posX, r.vehicle.posZ - v.posZ) < PUSH_GROUP_RANGE,
  ).length;
  const u = units?.[runner.id];
  const healthy = !u || u.hp >= u.maxHp * 0.85;
  if ((friends >= 2 && healthy) || plan.pushWaitSec >= PUSH_RALLY_SEC) {
    plan.pushLaunched = true;
    return null;
  }
  return pad;
}

/** Call when a runner dies or a flag run ends, so the next one regroups again. */
export function resetPush(state: TacticsState, team: TeamId): void {
  state[team].pushRunnerId = null;
}

/** A spot between the carrier and whoever threatens it, or beside it when nobody does. */
export function getShieldPosition(
  carrier: CombatUnit,
  team: TeamId,
  units: CombatUnit[],
  slot: number,
): { x: number; z: number } {
  const c = carrier.vehicle;
  const side = slot % 2 === 0 ? 1 : -1;
  let threat: CombatUnit | null = null;
  let best = 130;
  for (const u of units) {
    if (!u.alive || u.profile.team === team) continue;
    const d = Math.hypot(u.vehicle.posX - c.posX, u.vehicle.posZ - c.posZ);
    if (d < best) {
      best = d;
      threat = u;
    }
  }
  const leadX = c.posX + c.velX * 0.4;
  const leadZ = c.posZ + c.velZ * 0.4;
  const ang = threat
    ? Math.atan2(threat.vehicle.posX - c.posX, threat.vehicle.posZ - c.posZ) + side * 0.35
    : c.yaw + side * 1.9;
  return { x: leadX + Math.sin(ang) * 13, z: leadZ + Math.cos(ang) * 13 };
}

/** Prefers close, weakly armed and already damaged enemy stations. */
export function chooseSiegeStation(
  team: TeamId,
  x: number,
  z: number,
  stations: StationSnapshot[],
): StationSnapshot | null {
  let best: StationSnapshot | null = null;
  let bestScore = -Infinity;
  for (const st of stations) {
    if (!isHostile(st, team) || !isArmed(st)) continue;
    const dist = Math.hypot(st.x - x, st.z - z);
    if (dist > SIEGE_SEARCH_RANGE) continue;
    const hpFrac = (st.structureHp ?? 1) / Math.max(1, st.maxStructureHp ?? 1);
    const score = -dist * 0.4 - (st.turretLevel ?? 1) * 14 + (1 - hpFrac) * 60;
    if (score > bestScore) {
      bestScore = score;
      best = st;
    }
  }
  return best;
}

/**
 * Gives free roamers a joint job. Stations shrug off lone attackers, so sieges are only
 * ordered for two or more healthy bots, and one bot answers when a friendly station is hit.
 */
export function planStationOrders(
  state: TacticsState,
  rivals: AiRivalState[],
  units: CombatUnit[] | undefined,
  stations: StationSnapshot[] | undefined,
  ctf: CtfSnapshot | undefined,
  busyIds: ReadonlySet<number>,
  dt: number,
): Map<number, StationOrder> {
  const orders = new Map<number, StationOrder>();
  if (!units || !stations) return orders;

  for (const team of ['alpha', 'bravo'] as const) {
    const plan = state[team];
    plan.timer -= dt;
    const ownFlag = team === 'alpha' ? ctf?.alphaFieldFlag : ctf?.bravoFieldFlag;
    const free = rivals.filter((r) => {
      const u = units[r.id];
      return (
        r.team === team &&
        r.role === 'roam' &&
        !busyIds.has(r.id) &&
        u?.alive &&
        u.hp > u.maxHp * (plan.siegeStationId === null ? 0.6 : 0.4)
      );
    });
    // Getting the flag back always comes first
    if (ownFlag?.state === 'carried') {
      plan.siegeStationId = null;
      continue;
    }

    const underAttack = stations.find(
      (st) =>
        st.owner === team &&
        isArmed(st) &&
        (st.siegeAllies ?? 0) > 0 &&
        (st.structureHp ?? 0) < (st.maxStructureHp ?? 0) * 0.85,
    );
    if (underAttack && free.length > 0) {
      const dist = (r: AiRivalState) =>
        Math.hypot(r.vehicle.posX - underAttack.x, r.vehicle.posZ - underAttack.z);
      const defender = free.reduce((a, b) => (dist(b) < dist(a) ? b : a));
      if (dist(defender) < DEFEND_SEARCH_RANGE) {
        orders.set(defender.id, { kind: 'defend', stationId: underAttack.id, slot: 0, squadSize: 1 });
        free.splice(free.indexOf(defender), 1);
      }
    }

    let target = stations.find((st) => st.id === plan.siegeStationId);
    if (!target || !isHostile(target, team) || plan.timer <= 0 || free.length < 2) {
      if (plan.siegeStationId !== null) {
        plan.siegeStationId = null;
        plan.timer = SIEGE_PAUSE_SEC;
      }
      target = undefined;
    }
    if (!target && plan.timer <= 0 && free.length >= 2) {
      const cx = free.reduce((sum, r) => sum + r.vehicle.posX, 0) / free.length;
      const cz = free.reduce((sum, r) => sum + r.vehicle.posZ, 0) / free.length;
      target = chooseSiegeStation(team, cx, cz, stations) ?? undefined;
      plan.siegeStationId = target?.id ?? null;
      plan.timer = target ? SIEGE_ORDER_SEC : 3;
    }
    if (!target) continue;

    // Spare roamers keep powering up and hunting
    const squad = free.slice(0, 3);
    squad.forEach((r, slot) =>
      orders.set(r.id, { kind: 'siege', stationId: target.id, slot, squadSize: squad.length }),
    );
  }
  return orders;
}

/**
 * Where a bot should drive for a siege: gather outside gun range first, then go in together
 * from different sides at the distance that suits the station's weapon.
 */
export function getSiegePosition(
  station: StationSnapshot,
  order: StationOrder,
  x: number,
  z: number,
  squadReady: boolean,
): { x: number; z: number; rallying: boolean } {
  const level = station.turretLevel ?? 1;
  const range = getStationWeaponRange(station.type, level);
  const bearing = Math.atan2(x - station.x, z - station.z);
  if (!squadReady) {
    const r = range + RALLY_MARGIN;
    return { x: station.x + Math.sin(bearing) * r, z: station.z + Math.cos(bearing) * r, rallying: true };
  }
  const r = getSiegeStandoff(station.type, level);
  // Keep moving around the station; neighbours circle in opposite directions
  const ang = bearing + (order.slot % 2 === 0 ? 0.55 : -0.55);
  return { x: station.x + Math.sin(ang) * r, z: station.z + Math.cos(ang) * r, rallying: false };
}

export function isSquadReady(
  station: StationSnapshot,
  orders: ReadonlyMap<number, StationOrder>,
  rivals: AiRivalState[],
): boolean {
  const reach = getStationWeaponRange(station.type, station.turretLevel ?? 1) + RALLY_MARGIN * 2;
  let near = 0;
  for (const r of rivals) {
    const o = orders.get(r.id);
    if (o?.kind !== 'siege' || o.stationId !== station.id) continue;
    if (Math.hypot(r.vehicle.posX - station.x, r.vehicle.posZ - station.z) <= reach) near++;
  }
  return near >= 2;
}

/** Bends a route around enemy guns the bot has no business fighting. */
export function steerAroundStations(
  team: TeamId,
  x: number,
  z: number,
  aimX: number,
  aimZ: number,
  stations: StationSnapshot[],
  ignoreStationId: number | null,
): { x: number; z: number } {
  const dist = Math.hypot(aimX - x, aimZ - z);
  if (dist < 45) return { x: aimX, z: aimZ };
  const dirX = (aimX - x) / dist;
  const dirZ = (aimZ - z) / dist;
  let hx = dirX;
  let hz = dirZ;
  for (const st of stations) {
    if (st.id === ignoreStationId || !isHostile(st, team) || !isArmed(st)) continue;
    if ((st.decodedCooldownSec ?? 0) > 0) continue;
    const dx = st.x - x;
    const dz = st.z - z;
    const d = Math.hypot(dx, dz) || 1;
    const danger = getStationWeaponRange(st.type, st.turretLevel ?? 1) + 12;
    const ahead = dx * dirX + dz * dirZ;
    if (d > danger || ahead < 0) continue;
    // Sidestep rather than push straight back, so bots never stall in front of a gun
    const side = dx * dirZ - dz * dirX > 0 ? -1 : 1;
    const push = 0.9 * (1 - d / danger);
    hx += dirZ * side * push;
    hz += -dirX * side * push;
  }
  const len = Math.hypot(hx, hz) || 1;
  return { x: x + (hx / len) * dist, z: z + (hz / len) * dist };
}
