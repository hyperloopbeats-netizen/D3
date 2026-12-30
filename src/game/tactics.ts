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
  kind: 'siege' | 'defend' | 'capture' | 'decode' | 'guard_flag' | 'escort_runner';
  stationId: number;
  slot: number;
  squadSize: number;
}

/**
 * Team director. Each team runs a posture for a while, measures how well it went (points,
 * stations held and momentum compared with the other team) and reinforces postures that paid
 * off, so each side develops its own strategy as the match goes on.
 */
export type TeamPosture = 'balanced' | 'aggressive' | 'defensive' | 'expand' | 'flag_rush';
export const TEAM_POSTURES: TeamPosture[] = ['balanced', 'aggressive', 'defensive', 'expand', 'flag_rush'];
const POSTURE_SEC = 24;

export interface MatchSituation {
  scores: Record<TeamId, number>;
  momentum: Record<TeamId, number>;
}

interface TeamPlan {
  siegeStationId: number | null;
  timer: number;
  posture: TeamPosture;
  postureTimer: number;
  postureStartValue: number;
  weights: Record<TeamPosture, number>;
  decodeStationId: number | null;
  captureStationIds: number[];
  lastGain: number;
}

export type TacticsState = Record<TeamId, TeamPlan>;

function freshPlan(offset: number): TeamPlan {
  return {
    siegeStationId: null,
    timer: SIEGE_PAUSE_SEC,
    posture: 'expand',
    postureTimer: POSTURE_SEC * 0.6 + offset,
    postureStartValue: 0,
    weights: { balanced: 1, aggressive: 1, defensive: 1, expand: 1.2, flag_rush: 1 },
    decodeStationId: null,
    captureStationIds: [],
    lastGain: 0,
  };
}

export function createTacticsState(): TacticsState {
  return { alpha: freshPlan(0), bravo: freshPlan(4) };
}

/** How well a team is doing right now, relative to the other team. */
export function teamStandingValue(
  team: TeamId,
  stations: StationSnapshot[] | undefined,
  situation: MatchSituation | undefined,
): number {
  const other: TeamId = team === 'alpha' ? 'bravo' : 'alpha';
  let mine = 0;
  let theirs = 0;
  for (const st of stations ?? []) {
    if (st.owner === team) mine++;
    else if (st.owner === other) theirs++;
  }
  const pts = situation ? situation.scores[team] - situation.scores[other] : 0;
  const mom = situation ? situation.momentum[team] - situation.momentum[other] : 0;
  return pts * 1.0 + (mine - theirs) * 3 + mom * 0.08;
}

/** Situational bias times learned weight, then a weighted pick. */
export function chooseTeamPosture(
  plan: TeamPlan,
  team: TeamId,
  stations: StationSnapshot[] | undefined,
  ctf: CtfSnapshot | undefined,
  situation: MatchSituation | undefined,
  rand: () => number = Math.random,
): TeamPosture {
  const other: TeamId = team === 'alpha' ? 'bravo' : 'alpha';
  const scoreDiff = situation ? situation.scores[team] - situation.scores[other] : 0;
  let mine = 0;
  let theirs = 0;
  let neutral = 0;
  for (const st of stations ?? []) {
    if (st.owner === team) mine++;
    else if (st.owner === other) theirs++;
    else neutral++;
  }
  const enemyFlag = team === 'alpha' ? ctf?.bravoFieldFlag : ctf?.alphaFieldFlag;
  const bias: Record<TeamPosture, number> = { balanced: 1, aggressive: 1, defensive: 1, expand: 1, flag_rush: 1 };
  if (scoreDiff <= -12) {
    bias.flag_rush *= 2.1;
    bias.aggressive *= 1.5;
    bias.defensive *= 0.5;
  } else if (scoreDiff >= 12) {
    bias.defensive *= 1.9;
    bias.flag_rush *= 0.7;
  }
  if (neutral >= 3) bias.expand *= 1.8;
  if (theirs > mine + 2) {
    bias.expand *= 1.5;
    bias.aggressive *= 1.4;
  }
  if (mine > theirs + 3) bias.defensive *= 1.3;
  if (enemyFlag?.state === 'home') bias.flag_rush *= 1.2;
  // Avoid repeating a posture that just lost ground
  if (plan.lastGain < -2) bias[plan.posture] *= 0.5;

  let total = 0;
  const scores = TEAM_POSTURES.map((p) => {
    const v = bias[p] * plan.weights[p];
    total += v;
    return v;
  });
  let roll = rand() * total;
  for (let i = 0; i < TEAM_POSTURES.length; i++) {
    roll -= scores[i];
    if (roll <= 0) return TEAM_POSTURES[i];
  }
  return 'balanced';
}

/** Updates the posture clock, learns from the last posture and picks the next one. */
export function updateTeamDirector(
  plan: TeamPlan,
  team: TeamId,
  stations: StationSnapshot[] | undefined,
  ctf: CtfSnapshot | undefined,
  situation: MatchSituation | undefined,
  dt: number,
): void {
  plan.postureTimer -= dt;
  if (plan.postureTimer > 0) return;
  const now = teamStandingValue(team, stations, situation);
  const gain = now - plan.postureStartValue;
  plan.lastGain = gain;
  plan.weights[plan.posture] = Math.max(0.25, Math.min(5, plan.weights[plan.posture] * Math.exp(0.05 * gain)));
  plan.posture = chooseTeamPosture(plan, team, stations, ctf, situation);
  plan.postureStartValue = now;
  plan.postureTimer = POSTURE_SEC + Math.random() * 8;
}

export function getTeamPosture(state: TacticsState | undefined, team: TeamId): TeamPosture {
  return state?.[team].posture ?? 'balanced';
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
  situation?: MatchSituation,
): Map<number, StationOrder> {
  const orders = new Map<number, StationOrder>();
  if (!units || !stations) return orders;

  for (const team of ['alpha', 'bravo'] as const) {
    const plan = state[team];
    plan.timer -= dt;
    updateTeamDirector(plan, team, stations, ctf, situation, dt);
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
    if (target) {
      const squadMax = plan.posture === 'aggressive' ? 4 : 3;
      const squad = free.slice(0, squadMax);
      squad.forEach((r, slot) =>
        orders.set(r.id, { kind: 'siege', stationId: target.id, slot, squadSize: squad.length }),
      );
      free.splice(0, squad.length);
    }
    assignPostureOrders(plan, team, free, stations, ctf, orders);
  }
  return orders;
}

const isPowerStation = (st: StationSnapshot): boolean => st.type.startsWith('power_') || st.type === 'upgrade';

/**
 * Hands the roamers left after sieges and defence a job that fits the team posture:
 * capturing neutral stations, decoding lightly defended enemy stations in pairs, guarding the
 * home flag hill, or riding with the flag runner. Anyone left over keeps powering up and hunting.
 */
function assignPostureOrders(
  plan: TeamPlan,
  team: TeamId,
  free: AiRivalState[],
  stations: StationSnapshot[],
  ctf: CtfSnapshot | undefined,
  orders: Map<number, StationOrder>,
): void {
  if (free.length === 0) return;
  const posture = plan.posture;
  const pool = free.slice();
  const take = (n: number, x: number, z: number): AiRivalState[] => {
    pool.sort(
      (a, b) =>
        Math.hypot(a.vehicle.posX - x, a.vehicle.posZ - z) - Math.hypot(b.vehicle.posX - x, b.vehicle.posZ - z),
    );
    return pool.splice(0, Math.min(n, pool.length));
  };
  const cx = pool.reduce((sum, r) => sum + r.vehicle.posX, 0) / pool.length;
  const cz = pool.reduce((sum, r) => sum + r.vehicle.posZ, 0) / pool.length;

  // Decode: two bots on an enemy station with nobody defending it switch its guns off for 30 s
  const wantDecode = posture === 'aggressive' || posture === 'expand' || posture === 'balanced';
  if (wantDecode && pool.length >= 2) {
    let best: StationSnapshot | null = null;
    let bestScore = -Infinity;
    for (const st of stations) {
      if (!isHostile(st, team) || (st.decodedCooldownSec ?? 0) > 0 || !isPowerStation(st)) continue;
      const d = Math.hypot(st.x - cx, st.z - cz);
      if (d > 360) continue;
      const hpFrac = (st.structureHp ?? 1) / Math.max(1, st.maxStructureHp ?? 1);
      const score = -d * 0.35 - (st.turretLevel ?? 0) * 9 + (1 - hpFrac) * 40 + (st.type.startsWith('power_super_') ? 30 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = st;
      }
    }
    if (best && (plan.decodeStationId === best.id || bestScore > -150)) {
      plan.decodeStationId = best.id;
      const pair = take(2, best.x, best.z);
      pair.forEach((r, slot) => orders.set(r.id, { kind: 'decode', stationId: best.id, slot, squadSize: pair.length }));
    } else {
      plan.decodeStationId = null;
    }
  }

  // Capture: neutral stations, nearest and most valuable first
  const captureCount =
    posture === 'expand' ? Math.ceil(pool.length * 0.75) : posture === 'balanced' ? Math.min(1, pool.length) : posture === 'defensive' ? Math.min(1, pool.length) : 0;
  if (captureCount > 0) {
    const targets = stations
      .filter((st) => st.owner === 'neutral' && (st.decodedCooldownSec ?? 0) <= 0 && !st.contested)
      .map((st) => ({
        st,
        score: -Math.hypot(st.x - cx, st.z - cz) * 0.4 + (st.type.startsWith('power_super_') ? 40 : st.type === 'upgrade' ? 25 : 0),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, captureCount);
    plan.captureStationIds = targets.map((t) => t.st.id);
    for (const t of targets) {
      const one = take(1, t.st.x, t.st.z);
      if (one.length) orders.set(one[0].id, { kind: 'capture', stationId: t.st.id, slot: 0, squadSize: 1 });
    }
  }

  // Guard the home flag hill
  const ownFlag = team === 'alpha' ? ctf?.alphaFieldFlag : ctf?.bravoFieldFlag;
  const guardCount = posture === 'defensive' ? Math.min(2, pool.length) : posture === 'balanced' && pool.length >= 3 ? 1 : 0;
  if (ownFlag && guardCount > 0) {
    const guards = take(guardCount, ownFlag.padX, ownFlag.padZ);
    guards.forEach((r, slot) => orders.set(r.id, { kind: 'guard_flag', stationId: -1, slot, squadSize: guards.length }));
  }

  // Flag rush: everyone left rides with the runner
  if (posture === 'flag_rush' && pool.length > 0) {
    const riders = pool.splice(0, pool.length);
    riders.forEach((r, slot) => orders.set(r.id, { kind: 'escort_runner', stationId: -1, slot, squadSize: riders.length }));
  }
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
