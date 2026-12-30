import type { AiRivalState } from './ai';
import type { CombatUnit } from './combat';
import { getSiegeStandoff, getStationWeaponRange } from './stationWeapons';
import type { CtfSnapshot, StationSnapshot, TeamId } from './types';

const SIEGE_SEARCH_RANGE = 330;
const DEFEND_SEARCH_RANGE = 260;
const SIEGE_ORDER_SEC = 70;
const SIEGE_PAUSE_SEC = 12;
const RALLY_MARGIN = 16;

export interface StationOrder {
  kind: 'siege' | 'defend';
  stationId: number;
  slot: number;
  squadSize: number;
}

interface TeamPlan {
  siegeStationId: number | null;
  timer: number;
}

export type TacticsState = Record<TeamId, TeamPlan>;

export function createTacticsState(): TacticsState {
  return {
    alpha: { siegeStationId: null, timer: SIEGE_PAUSE_SEC },
    bravo: { siegeStationId: null, timer: SIEGE_PAUSE_SEC },
  };
}

const isArmed = (st: StationSnapshot): boolean => (st.turretLevel ?? 0) > 0;
const isHostile = (st: StationSnapshot, team: TeamId): boolean => st.owner !== 'neutral' && st.owner !== team;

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
  escortIds: ReadonlySet<number>,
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
        !escortIds.has(r.id) &&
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
