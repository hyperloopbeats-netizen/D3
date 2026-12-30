import {
  COMBAT_PROFILES,
  FLAG_CAPTURE_POINTS,
  KILL_POINTS,
  computeEffectiveAimAccuracy,
  configureRoster,
  getRosterTeamSize,
  getSpawnSlotForUnit,
  type CombatProfile,
  type CombatUnit,
} from './combat';
import {
  createVehicleState,
  flipVehicleRight,
  stepVehiclePhysics,
  type VehicleState,
} from './physics';
import { getBattleSpawnPoints, sampleTerrain, type TerrainData } from './terrain';
import { getGarageRampPoints } from './garageZone';
import {
  createTacticsState,
  getSiegePosition,
  isSquadReady,
  planStationOrders,
  getTeamPosture,
  steerAroundStations,
  type MatchSituation,
  type TacticsState,
  type TeamPosture,
} from './tactics';
import type {
  AiRivalSnapshot,
  CombatAiMode,
  CtfSnapshot,
  InputState,
  PowerWeaponType,
  StationSnapshot,
  SupportOrder,
  TeamId,
  TeamRole,
  WeatherState,
  HealingGarageInfo,
} from './types';

export type AiStrategy = 'charge' | 'attack' | 'long_route' | 'direct';

export interface SupportDirective {
  order: SupportOrder;
  targetX: number;
  targetZ: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  playerSpeed?: number;
  escortIds?: number[];
}

export interface AiRivalState {
  id: number;
  team: TeamId;
  name: string;
  colorHex: string;
  hexNum: number;
  secondaryHex: number;
  accentHex: number;
  camoPattern: number;
  tracerHex: string;
  tracerNum: number;
  weapon: PowerWeaponType;
  vehicle: VehicleState;
  waypointIdx: number;
  laneOffset: number;
  stuckTimer: number;
  flipTimer: number;
  targetSpeed: number;
  braking: boolean;
  aiMode: CombatAiMode;
  role: TeamRole;
  roleTimer: number;
  strategy: AiStrategy;
  routeSide: number;
  flankDir: number;
  flankTimer: number;
  /** Bot has decided to visit the central garage (repairs and parking-spot upgrades) */
  garageIntent?: boolean;
  garageSpot?: number | null;
  garageIntentTimer?: number;
}

// 6v6 roster: Alpha teammates (ids 1..5) + Bravo opponents (ids 6..11)
const RIVAL_SPECS = [
  ...Array.from({ length: 5 }, (_, k) => ({
    id: k + 1,
    targetSpeed: 29.5 + (k % 4) * 1.15,
    laneOffset: ((k % 5) - 2) * 2.4,
    initialRole: (k === 0 ? 'runner' : k === 1 ? 'cover' : 'roam') as TeamRole,
  })),
  ...Array.from({ length: 6 }, (_, k) => ({
    id: k + 6,
    targetSpeed: 30 + (k % 4) * 1.1,
    laneOffset: ((k % 5) - 2) * 2.4,
    initialRole: (k === 0 ? 'runner' : k === 1 ? 'cover' : 'roam') as TeamRole,
  })),
];

export function createSupportRival(
  terrain: TerrainData,
  profile: CombatProfile,
  spawnX: number,
  spawnZ: number,
  yaw: number,
): AiRivalState {
  const vehicle = createVehicleState(terrain);
  const s = sampleTerrain(terrain, spawnX, spawnZ);
  vehicle.posX = spawnX;
  vehicle.posZ = spawnZ;
  vehicle.posY = s.height + 1.3;
  vehicle.yaw = yaw;
  return {
    id: profile.id,
    team: 'alpha',
    name: profile.name,
    colorHex: profile.colorHex,
    hexNum: profile.liveryNum,
    secondaryHex: profile.secondaryHex,
    accentHex: profile.accentHex,
    camoPattern: profile.camoPattern,
    tracerHex: profile.tracerHex,
    tracerNum: profile.tracerNum,
    weapon: profile.weapon,
    vehicle,
    waypointIdx: profile.id,
    laneOffset: ((profile.id % 5) - 2) * 2.0,
    stuckTimer: 0,
    flipTimer: 0,
    targetSpeed: 31.5 + (profile.id % 4) * 0.8,
    braking: false,
    aiMode: 'escort',
    role: 'roam',
    roleTimer: 14,
    strategy: 'attack',
    routeSide: profile.id % 2 === 0 ? 1 : -1,
    flankDir: profile.id % 2 === 0 ? 1 : -1,
    flankTimer: 3.5,
  };
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/** Largest team size the roster supports (the original 6v6 battle). */
export const MAX_TEAM_SIZE = 6;

export function createAiRivals(
  terrain: TerrainData,
  teamSize: number = MAX_TEAM_SIZE,
  bravoSize: number = teamSize,
): AiRivalState[] {
  const spawns = getBattleSpawnPoints(terrain);
  configureRoster(teamSize, bravoSize);
  const n = getRosterTeamSize();
  const nb = Math.max(0, Math.min(MAX_TEAM_SIZE, Math.round(bravoSize)));
  // Allies use the first n-1 ally specs, enemies the first nb enemy specs (RIVAL_SPECS: 5 allies then 6 enemies)
  const specs = [...RIVAL_SPECS.slice(0, n - 1), ...RIVAL_SPECS.slice(5, 5 + nb)];
  return specs.map((spec, idx) => {
    const profile = COMBAT_PROFILES[idx + 1];
    const spawn = spawns[getSpawnSlotForUnit(profile.id)] ?? { x: (idx - 1) * 45, z: 50, yaw: Math.PI };
    const vehicle = createVehicleState(terrain);
    const s = sampleTerrain(terrain, spawn.x, spawn.z);
    vehicle.posX = spawn.x;
    vehicle.posZ = spawn.z;
    vehicle.posY = s.height + 1.25;
    vehicle.yaw = spawn.yaw;
    return {
      id: profile.id,
      team: profile.team,
      name: profile.name,
      colorHex: profile.colorHex,
      hexNum: profile.liveryNum,
      secondaryHex: profile.secondaryHex,
      accentHex: profile.accentHex,
      camoPattern: profile.camoPattern,
      tracerHex: profile.tracerHex,
      tracerNum: profile.tracerNum,
      weapon: profile.weapon,
      vehicle,
      waypointIdx: idx,
      laneOffset: spec.laneOffset,
      stuckTimer: 0,
      flipTimer: 0,
      targetSpeed: spec.targetSpeed,
      braking: false,
      aiMode: spec.initialRole === 'runner' ? 'fetch_flag' : spec.initialRole === 'cover' ? 'escort' : 'attack',
      role: spec.initialRole,
      roleTimer: 12 + idx * 2.5,
      strategy: spec.initialRole === 'runner' ? 'long_route' : idx % 2 === 0 ? 'charge' : 'attack',
      routeSide: idx % 2 === 0 ? 1 : -1,
      flankDir: idx % 2 === 0 ? 1 : -1,
      flankTimer: 3 + idx * 1.4,
    };
  });
}

export function placeVehicleAtSpawn(
  vehicle: VehicleState,
  terrain: TerrainData,
  spawnIndex: number,
): void {
  const spawns = getBattleSpawnPoints(terrain);
  const sp = spawns[getSpawnSlotForUnit(spawnIndex) % spawns.length];
  const s = sampleTerrain(terrain, sp.x, sp.z);
  vehicle.posX = sp.x;
  vehicle.posZ = sp.z;
  vehicle.posY = s.height + 1.3;
  vehicle.velX = 0;
  vehicle.velY = 0;
  vehicle.velZ = 0;
  vehicle.yaw = sp.yaw;
  vehicle.yawVel = 0;
  vehicle.pitch = 0;
  vehicle.pitchVel = 0;
  vehicle.roll = 0;
  vehicle.rollVel = 0;
  vehicle.inverted = false;
  vehicle.rollDeg = 0;
  vehicle.cageScrape = 0;
  vehicle.rockHit = 0;
  vehicle.airHeight = 0;
  vehicle.airborne = false;
  vehicle.wasAirborne = false;
  vehicle.landingImpact = 0;
}

/**
 * Coordinates dynamic team roles for both Alpha & Bravo every tick:
 * - Always 1 runner pursuing/carrying the enemy flag
 * - Always 1 cover escorting the active runner
 * - Remaining teammates (2 on Bravo, 1-2 on Alpha alongside player) roam/interchange
 * Roles dynamically rotate when timers expire, runners die, or HP drops critically low.
 */
export function assignTeamRoles(
  rivals: AiRivalState[],
  combatUnits?: CombatUnit[],
  ctf?: CtfSnapshot,
  dt = 0,
): void {
  for (const r of rivals) {
    r.roleTimer -= dt;
  }

  const teams: TeamId[] = ['alpha', 'bravo'];
  for (const team of teams) {
    const members = rivals.filter((r) => {
      if (r.team !== team) return false;
      const u = combatUnits?.[r.id];
      return !u || u.alive;
    });
    if (members.length === 0) continue;

    const enemyFlag = team === 'alpha' ? ctf?.bravoFieldFlag : ctf?.alphaFieldFlag;
    const playerIsCarrier =
      team === 'alpha' && enemyFlag?.state === 'carried' && enemyFlag.carrierId === 0;
    const carrierBot =
      enemyFlag?.state === 'carried' && enemyFlag.carrierTeam === team && enemyFlag.carrierId !== 0
        ? members.find((m) => m.id === enemyFlag.carrierId) ?? null
        : null;

    let runnerBot: AiRivalState | null = null;
    if (!playerIsCarrier) {
      if (carrierBot) {
        runnerBot = carrierBot;
      } else {
        const currentRunner = members.find((m) => m.role === 'runner');
        const currentUnit = currentRunner && combatUnits ? combatUnits[currentRunner.id] : undefined;
        const currentLowHp = currentUnit ? currentUnit.hp < currentUnit.maxHp * 0.25 : false;
        if (currentRunner && currentRunner.roleTimer > 0 && !currentLowHp) {
          runnerBot = currentRunner;
        } else {
          // Rotate runner role to next healthy bot so roles constantly interchange
          const pool = members.filter((m) => m !== currentRunner);
          const candidates = pool.length > 0 ? pool : members;
          candidates.sort((a, b) => {
            const ha = combatUnits?.[a.id]?.hp ?? 400;
            const hb = combatUnits?.[b.id]?.hp ?? 400;
            return hb - ha;
          });
          runnerBot = candidates[0];
          runnerBot.roleTimer = 14 + Math.random() * 8;
          runnerBot.routeSide = Math.random() < 0.5 ? -1 : 1;
          runnerBot.strategy = Math.random() < 0.5 ? 'long_route' : 'charge';
        }
      }
    }

    // Choose cover escort closest to the active runner (either player carrying flag or runnerBot)
    const runnerX = playerIsCarrier
      ? combatUnits?.[0]?.vehicle.posX ?? 0
      : runnerBot?.vehicle.posX ?? 0;
    const runnerZ = playerIsCarrier
      ? combatUnits?.[0]?.vehicle.posZ ?? 0
      : runnerBot?.vehicle.posZ ?? 0;

    const remaining = members.filter((m) => m !== runnerBot);
    let coverBot: AiRivalState | null = null;
    if (remaining.length > 0) {
      const existingCover = remaining.find((m) => m.role === 'cover' && m.roleTimer > 0);
      if (existingCover && !playerIsCarrier && !carrierBot) {
        coverBot = existingCover;
      } else {
        remaining.sort((a, b) => {
          const da = Math.hypot(a.vehicle.posX - runnerX, a.vehicle.posZ - runnerZ);
          const db = Math.hypot(b.vehicle.posX - runnerX, b.vehicle.posZ - runnerZ);
          return da - db;
        });
        coverBot = remaining[0];
        if (coverBot.roleTimer <= 0) {
          coverBot.roleTimer = 12 + Math.random() * 8;
        }
      }
    }

    for (const m of members) {
      if (m === runnerBot) {
        m.role = 'runner';
      } else if (m === coverBot) {
        m.role = 'cover';
      } else {
        m.role = 'roam';
        if (m.roleTimer <= 0) {
          m.roleTimer = 10 + Math.random() * 8;
          m.routeSide = -m.routeSide;
          const roll = Math.random();
          m.strategy = roll < 0.34 ? 'charge' : roll < 0.68 ? 'attack' : 'long_route';
        }
      }
      const u = combatUnits?.[m.id];
      if (u) u.role = m.role;
    }

    if (team === 'alpha' && combatUnits?.[0]) {
      combatUnits[0].role = playerIsCarrier ? 'runner' : 'roam';
    }
  }
}

let aiGarage: HealingGarageInfo | null = null;

/** The central garage the bots may visit (set by the engine whenever the world is built). */
let aiDriveMode = false;
/** Free-drive mode: bots ignore flags, stations and the garage and drive with the player. */
export function setAiDriveMode(on: boolean): void {
  aiDriveMode = on;
}

export function setAiGarage(g: HealingGarageInfo | null): void {
  aiGarage = g;
}

/**
 * Decides whether a bot is on a garage visit and where it should drive next. Bots go when
 * badly hurt, or now and then for upgrades while their garage cooldown is over and a parking
 * spot is free. They leave once the visit's levels are done and they are repaired.
 */
function planGarageVisit(
  r: AiRivalState,
  unit: CombatUnit,
  g: HealingGarageInfo,
  units: CombatUnit[] | undefined,
  rivals: AiRivalState[],
  hpFrac: number,
  dt: number,
): { x: number; z: number; speed: number; stop: boolean; yaw: number } | null {
  const spots = g.parkingSpots ?? [];
  if (spots.length === 0) return null;
  const v = r.vehicle;
  const ramp = getGarageRampPoints(g, r.team);
  const onDeck = unit.inSafeZone && Math.abs(v.posY - g.deckY) < 4;
  const onRamp = unit.inSafeZone && !onDeck;

  r.garageIntentTimer = (r.garageIntentTimer ?? 8 + r.id * 3) - dt;
  if (!r.garageIntent) {
    const distFoot = Math.hypot(ramp.footX - v.posX, ramp.footZ - v.posZ);
    const hurt = hpFrac < 0.4 && distFoot < 320;
    let upgrade = false;
    // At most two teammates on a garage visit at once (three if someone is badly hurt)
    const visiting = rivals.filter((o) => o !== r && o.team === r.team && o.garageIntent).length;
    if (r.garageIntentTimer <= 0) {
      r.garageIntentTimer = 22 + Math.random() * 16;
      upgrade = unit.garageCooldown <= 0 && r.role === 'roam' && distFoot < 360 && visiting < 2 && Math.random() < 0.25;
    }
    if ((hurt && visiting < 3) || upgrade) {
      r.garageIntent = true;
      r.garageSpot = null;
    }
  }
  if (r.garageIntent) {
    // Pick or keep a free spot no other bot is heading for
    const holders = units ? spots.map((_, i) => units.find((u) => u.alive && u.garageSpot === i && u !== unit)) : [];
    const claimed = new Set(rivals.filter((o) => o !== r && o.garageIntent).map((o) => o.garageSpot));
    if (r.garageSpot == null || holders[r.garageSpot] || claimed.has(r.garageSpot)) {
      r.garageSpot = null;
      let best = Infinity;
      spots.forEach((sp, i) => {
        if (holders[i] || claimed.has(i)) return;
        const d = Math.hypot(sp.x - ramp.footX, sp.z - ramp.topZ);
        if (d < best) {
          best = d;
          r.garageSpot = i;
        }
      });
    }
    const done =
      (unit.garageLevelsThisVisit >= 3 || (unit.garageCooldown > 0 && unit.garageSpot === null)) && hpFrac > 0.9;
    if (r.garageSpot == null || done) {
      r.garageIntent = false;
      r.garageSpot = null;
    }
  }

  if (r.garageIntent && r.garageSpot != null) {
    const sp = spots[r.garageSpot];
    if (onDeck) {
      const d = Math.hypot(sp.x - v.posX, sp.z - v.posZ);
      if (d < 2.4) return { x: sp.x, z: sp.z, speed: 0, stop: true, yaw: sp.yaw };
      return { x: sp.x, z: sp.z, speed: Math.min(9, 2 + d * 0.5), stop: false, yaw: 0 };
    }
    if (onRamp) return { x: ramp.footX, z: ramp.topZ, speed: 13, stop: false, yaw: 0 };
    const dFoot = Math.hypot(ramp.footX - v.posX, ramp.footZ - v.posZ);
    if (dFoot < 10) return { x: ramp.footX, z: ramp.topZ, speed: 12, stop: false, yaw: 0 };
    return { x: ramp.footX, z: ramp.footZ, speed: r.targetSpeed * (dFoot < 40 ? 0.6 : 1.1), stop: false, yaw: 0 };
  }
  // Visit over: line up in front of our ramp on the deck, then drive straight down it
  if (onDeck) {
    const dz = ramp.topZ - ramp.footZ > 0 ? 10 : -10; // deck side of the ramp top
    const lineX = ramp.footX;
    const lineZ = ramp.topZ + dz;
    const offLine = Math.abs(v.posX - lineX) > 3.5;
    const nearTop = Math.hypot(v.posX - lineX, v.posZ - lineZ) < 6 || (!offLine && Math.abs(v.posZ - ramp.topZ) < 14);
    if (!nearTop) return { x: lineX, z: lineZ, speed: 8, stop: false, yaw: 0 };
    return { x: ramp.footX, z: ramp.footZ, speed: 10, stop: false, yaw: 0 };
  }
  if (onRamp) return { x: ramp.footX, z: ramp.footZ, speed: 12, stop: false, yaw: 0 };
  return null;
}

// Plans belong to a match, so a new roster array starts with a fresh plan
const tacticsByRoster = new WeakMap<AiRivalState[], TacticsState>();

/** Current posture of each team's director, for the HUD. */
export function getTeamPostures(rivals: AiRivalState[]): Record<TeamId, TeamPosture> {
  const t = tacticsByRoster.get(rivals);
  return { alpha: getTeamPosture(t, 'alpha'), bravo: getTeamPosture(t, 'bravo') };
}

export function stepAiRivals(
  rivals: AiRivalState[],
  terrain: TerrainData,
  weather: WeatherState,
  dt: number,
  combatUnits?: CombatUnit[],
  stations?: StationSnapshot[],
  ctf?: CtfSnapshot,
  support?: SupportDirective,
  match?: MatchSituation,
): void {
  const arenaLimit = Math.min(terrain.playableRadius * 0.88, terrain.halfSize * 0.82);

  // Dynamically assign 1 runner, 1 cover, and roamers for both Alpha and Bravo
  assignTeamRoles(rivals, combatUnits, ctf, dt);

  // Quick lookup of team runners for cover escorts
  const runnerByTeam: Record<TeamId, { x: number; z: number; vx: number; vz: number } | null> = {
    alpha: null,
    bravo: null,
  };
  if (ctf?.bravoFieldFlag.state === 'carried' && ctf.bravoFieldFlag.carrierId === 0 && combatUnits?.[0]) {
    const p = combatUnits[0].vehicle;
    runnerByTeam.alpha = { x: p.posX, z: p.posZ, vx: p.velX, vz: p.velZ };
  }
  for (const r of rivals) {
    if (r.role === 'runner') {
      const u = combatUnits?.[r.id];
      if (!u || u.alive) {
        runnerByTeam[r.team] = { x: r.vehicle.posX, z: r.vehicle.posZ, vx: r.vehicle.velX, vz: r.vehicle.velZ };
      }
    }
  }

  // Pre-index alive called Alpha escort teammates (travel together & obey squad orders)
  const escortSet = new Set<number>(support?.escortIds ?? []);
  const alphaEscorts = rivals.filter(
    (rr) => rr.team === 'alpha' && escortSet.has(rr.id) && (!combatUnits?.[rr.id] || combatUnits[rr.id].alive),
  );
  const alphaSlotMap = new Map<number, { idx: number; count: number }>();
  for (let k = 0; k < alphaEscorts.length; k++) {
    alphaSlotMap.set(alphaEscorts[k].id, { idx: k, count: alphaEscorts.length });
  }

  let tactics = tacticsByRoster.get(rivals);
  if (!tactics) {
    tactics = createTacticsState();
    tacticsByRoster.set(rivals, tactics);
  }
  const stationOrders = planStationOrders(tactics, rivals, combatUnits, stations, ctf, escortSet, dt, match);

  for (let i = 0; i < rivals.length; i++) {
    const r = rivals[i];
    const v = r.vehicle;
    const unit = combatUnits ? combatUnits[r.id] : undefined;

    const order = stationOrders.get(r.id);
    const orderStation = order ? stations?.find((st) => st.id === order.stationId) : undefined;
    if (unit) unit.siegeStationId = order?.kind === 'siege' ? order.stationId : null;

    // Skip physics for wrecked buggies awaiting respawn
    if (unit && !unit.alive) continue;

    // During a super-hit rollover recovery period, let the buggy tumble & coast without throttle
    if (unit && unit.rolloverRecoveryTimer > 0) {
      r.braking = true;
      stepVehiclePhysics(
        v,
        terrain,
        weather,
        { gas: 0, brake: 0.25, left: 0, right: 0, handbrake: 0 },
        dt,
      );
      continue;
    }

    // If driver is temporarily ejected running back, coast to a stop and wait for crew!
    if (unit && unit.crew[0].state !== 'inside') {
      r.aiMode = 'wait_crew';
      r.braking = true;
      stepVehiclePhysics(
        v,
        terrain,
        weather,
        { gas: 0, brake: 0.65, left: 0, right: 0, handbrake: 0.5 },
        dt,
      );
      continue;
    }

    // Teammate lockdown: brace in place, turret keeps firing at 3x power
    if (unit && unit.lockdownTimer > 0 && !v.inverted) {
      r.aiMode = 'lockdown';
      r.braking = true;
      stepVehiclePhysics(
        v,
        terrain,
        weather,
        { gas: 0, brake: 0.9, left: 0, right: 0, handbrake: 0.85 },
        dt,
      );
      continue;
    }

    // Flip recovery if upside-down > 2.2s
    if (v.inverted) {
      r.flipTimer += dt;
      if (r.flipTimer > 2.2) {
        flipVehicleRight(v, terrain);
        r.flipTimer = 0;
      }
    } else {
      r.flipTimer = 0;
    }

    // Anti-stuck lunge recovery
    if (v.speedAbs < 1.2) {
      r.stuckTimer += dt;
      if (r.stuckTimer > 2.6) {
        const toCenterYaw = Math.atan2(-v.posX, -v.posZ);
        v.yaw = toCenterYaw + (Math.random() - 0.5) * 0.9;
        v.velX = Math.sin(v.yaw) * 8;
        v.velZ = Math.cos(v.yaw) * 8;
        flipVehicleRight(v, terrain);
        r.stuckTimer = 0;
      }
    } else {
      r.stuckTimer = Math.max(0, r.stuckTimer - dt * 0.5);
    }

    r.flankTimer -= dt;
    if (r.flankTimer <= 0) {
      r.flankDir = -r.flankDir;
      r.flankTimer = 3.2 + Math.random() * 3.8;
    }

    // Pick best ENEMY target (prioritize enemy FLAG CARRIER first, otherwise nearest enemy!)
    let targetUnit: CombatUnit | null = null;
    let nearbyEnemyCount = 0;
    if (combatUnits) {
      let bestScore = Infinity;
      for (const other of combatUnits) {
        if (other.profile.id === r.id || !other.alive) continue;
        if (other.profile.team === r.team) continue;
        const d = Math.hypot(other.vehicle.posX - v.posX, other.vehicle.posZ - v.posZ);
        if (d < 95) nearbyEnemyCount++;
        const carrierBonus = ctf?.carrierId === other.profile.id ? -120 : 0;
        const score = d + carrierBonus;
        if (score < bestScore) {
          bestScore = score;
          targetUnit = other;
        }
      }
    }

    // Compute smart 4v4 Capture the Flag tactical steering point
    let aimX = 0;
    let aimZ = 0;
    let desiredSpeed = r.targetSpeed;
    let wantsPower = false;

    const myBase = r.team === 'alpha' ? ctf?.alphaBase : ctf?.bravoBase;
    const attackFlag = r.team === 'alpha' ? ctf?.bravoFieldFlag : ctf?.alphaFieldFlag;
    const defendFlag = r.team === 'alpha' ? ctf?.alphaFieldFlag : ctf?.bravoFieldFlag;

    const isCarrier =
      (ctf?.alphaFieldFlag.state === 'carried' && ctf.alphaFieldFlag.carrierId === r.id) ||
      (ctf?.bravoFieldFlag.state === 'carried' && ctf.bravoFieldFlag.carrierId === r.id);
    const enemyHasFlag =
      defendFlag?.state === 'carried' && defendFlag.carrierTeam !== null && defendFlag.carrierTeam !== r.team;
    const myHp = unit ? unit.hp : 400;
    const maxHp = unit ? unit.maxHp : 400;
    const hpFrac = myHp / Math.max(1, maxHp);
    const myTier = unit ? unit.weaponTier : 1;
    const lowBoosts = unit ? (unit.gunnerBoostPct < 15 || unit.rocketBoostPct < 15 || unit.speedBoostPct < 15) : false;

    // Helper for wide curved outer flank route to avoid central gunfire / damage
    const flankLaneX = r.routeSide * Math.min(265, terrain.playableRadius * 0.56);
    const pickLongRoutePoint = (destX: number, destZ: number): [number, number] => {
      // Join the outer lane, follow it until level with the goal, then turn in. Deciding by
      // distance along the lane keeps bots from being pulled back to it after they turn in.
      const alongLane = destZ - v.posZ;
      if (Math.abs(alongLane) < 130) return [destX, destZ];
      const inLane = Math.abs(v.posX - flankLaneX) < 62;
      return [flankLaneX, inLane ? destZ : v.posZ + alongLane * 0.4];
    };

    let forcedStopHold = false;
    let forcedAimYaw: number | null = null;
    const garageNav = !aiDriveMode && !isCarrier && unit && aiGarage ? planGarageVisit(r, unit, aiGarage, combatUnits, rivals, hpFrac, dt) : null;
    const isCalledEscort =
      Boolean(support) && r.team === 'alpha' && escortSet.has(r.id) && !isCarrier;

    if (aiDriveMode && support) {
      // Free drive: ride in a loose convoy with the player; wander nearby when they stop
      r.aiMode = 'cruise';
      const slotIdx = i % 3;
      const sideOff = slotIdx === 0 ? -11 : slotIdx === 1 ? 11 : 0;
      const backOff = slotIdx === 2 ? 24 : 15;
      const py = support.playerYaw;
      const fx = Math.sin(py);
      const fz = Math.cos(py);
      const slotX = support.playerX - fx * backOff + fz * sideOff;
      const slotZ = support.playerZ - fz * backOff - fx * sideOff;
      const toPlayer = Math.hypot(support.playerX - v.posX, support.playerZ - v.posZ);
      const pSpeed = support.playerSpeed ?? 0;
      if (pSpeed > 3 || toPlayer > 70) {
        // Lead a little ahead of the slot so we don't trail behind the player's line
        aimX = slotX + fx * Math.min(18, pSpeed * 0.9);
        aimZ = slotZ + fz * Math.min(18, pSpeed * 0.9);
        const slotDist = Math.hypot(slotX - v.posX, slotZ - v.posZ);
        desiredSpeed = Math.max(6, Math.min(r.targetSpeed * 1.35, pSpeed + slotDist * 0.35));
      } else {
        // Player is parked: take a slow lap around them
        const ang = r.flankDir * 0.35 * (performance.now() / 1000) + (i * Math.PI * 2) / 3;
        aimX = support.playerX + Math.sin(ang) * 32;
        aimZ = support.playerZ + Math.cos(ang) * 32;
        desiredSpeed = 9;
      }
    } else if (isCalledEscort && support) {
      const slot = alphaSlotMap.get(r.id) ?? { idx: 0, count: 1 };
      if (support.order === 'circle') {
        // Tight circular locked formation around the player — max aim & defense systems activated
        r.aiMode = 'circle_lock';
        const radius = slot.count <= 4 ? 9.5 : 10.8;
        const ang = support.playerYaw + (slot.idx / Math.max(1, slot.count)) * Math.PI * 2;
        aimX = support.playerX + Math.sin(ang) * radius;
        aimZ = support.playerZ + Math.cos(ang) * radius;
        const distSlot = Math.hypot(aimX - v.posX, aimZ - v.posZ);
        if (distSlot < 3.4) {
          forcedStopHold = true;
          forcedAimYaw = ang;
          desiredSpeed = 0;
        } else {
          desiredSpeed = Math.min(r.targetSpeed * 1.42, 12 + distSlot * 1.6);
        }
        wantsPower = Boolean(targetUnit);
      } else if (support.order === 'cover') {
        // Hold defensive perimeter around the designated cover point
        r.aiMode = 'cover_pos';
        const radius = 14 + (slot.idx % 2) * 5;
        const ang = (slot.idx / Math.max(1, slot.count)) * Math.PI * 2;
        aimX = support.targetX + Math.sin(ang) * radius;
        aimZ = support.targetZ + Math.cos(ang) * radius;
        const distSlot = Math.hypot(aimX - v.posX, aimZ - v.posZ);
        if (distSlot < 4.2) {
          forcedStopHold = true;
          forcedAimYaw = targetUnit
            ? Math.atan2(targetUnit.vehicle.posX - v.posX, targetUnit.vehicle.posZ - v.posZ)
            : ang;
          desiredSpeed = 0;
        } else {
          desiredSpeed = Math.min(r.targetSpeed * 1.32, 10 + distSlot * 1.3);
        }
        wantsPower = Boolean(targetUnit);
      } else if (support.order === 'attack') {
        // Attack designated target position & aggressively engage nearby enemies
        r.aiMode = 'attack_pos';
        const enemyNearTarget =
          targetUnit &&
          Math.hypot(
            targetUnit.vehicle.posX - support.targetX,
            targetUnit.vehicle.posZ - support.targetZ,
          ) < 120;
        if (enemyNearTarget && targetUnit) {
          aimX = targetUnit.vehicle.posX + targetUnit.vehicle.velX * 0.35;
          aimZ = targetUnit.vehicle.posZ + targetUnit.vehicle.velZ * 0.35;
        } else {
          const spreadAng = (slot.idx / Math.max(1, slot.count)) * Math.PI * 2;
          aimX = support.targetX + Math.sin(spreadAng) * 16;
          aimZ = support.targetZ + Math.cos(spreadAng) * 16;
        }
        desiredSpeed = r.targetSpeed * 1.36;
        wantsPower = Boolean(targetUnit);
      } else {
        // Travel together with player in dynamic flanking V-wedge convoy!
        r.aiMode = 'escort';
        const side = slot.idx % 2 === 0 ? -1 : 1;
        const rank = Math.floor(slot.idx / 2) + 1;
        const latOff = side * (7.5 + rank * 4.5);
        const backOff = -rank * 6.8;
        const sinY = Math.sin(support.playerYaw);
        const cosY = Math.cos(support.playerYaw);
        aimX = support.playerX + cosY * latOff + sinY * backOff;
        aimZ = support.playerZ - sinY * latOff + cosY * backOff;
        const distSlot = Math.hypot(aimX - v.posX, aimZ - v.posZ);
        const pSpd = support.playerSpeed ?? 0;
        if (distSlot < 3.6 && pSpd < 2.2) {
          forcedStopHold = true;
          forcedAimYaw = support.playerYaw;
          desiredSpeed = 0;
        } else {
          desiredSpeed = Math.min(r.targetSpeed * 1.4, Math.max(pSpd + distSlot * 0.85, 6 + distSlot * 1.1));
        }
        wantsPower = Boolean(targetUnit);
      }
    } else if (isCarrier && myBase) {
      // Sprint home — take a safe wide flank route when damaged or facing multiple pursuers!
      if ((hpFrac < 0.65 || nearbyEnemyCount >= 2) && Math.hypot(myBase.flagX - v.posX, myBase.flagZ - v.posZ) > 120) {
        r.aiMode = 'long_route';
        const [rx, rz] = pickLongRoutePoint(myBase.flagX, myBase.flagZ);
        aimX = rx;
        aimZ = rz;
      } else {
        r.aiMode = 'return_flag';
        const weave = Math.sin(v.elapsed * 2.2 + r.id) * 6.5;
        aimX = myBase.flagX + weave * Math.min(1, Math.abs(v.posZ - myBase.flagZ) / 30);
        aimZ = myBase.flagZ;
      }
      desiredSpeed = r.targetSpeed * 1.28;
      wantsPower = true;
    } else if (enemyHasFlag && defendFlag && defendFlag.carrierId !== null && (r.role !== 'runner' || Math.hypot(defendFlag.x - v.posX, defendFlag.z - v.posZ) < 150)) {
      // Intercept enemy flag carrier!
      const carrierUnit = combatUnits?.[defendFlag.carrierId];
      r.aiMode = 'intercept';
      aimX = carrierUnit ? carrierUnit.vehicle.posX + carrierUnit.vehicle.velX * 0.5 : defendFlag.x;
      aimZ = carrierUnit ? carrierUnit.vehicle.posZ + carrierUnit.vehicle.velZ * 0.5 : defendFlag.z;
      desiredSpeed = r.targetSpeed * 1.28;
      wantsPower = true;
    } else if (garageNav) {
      // Garage visit: drive to our ramp foot, up the ramp, then into a free parking spot.
      // Nobody can shoot in there, so bots use it to repair and pick up skill levels.
      r.aiMode = 'garage';
      aimX = garageNav.x;
      aimZ = garageNav.z;
      desiredSpeed = garageNav.speed;
      if (garageNav.stop) {
        forcedStopHold = true;
        forcedAimYaw = garageNav.yaw;
        desiredSpeed = 0;
      }
      wantsPower = false;
    } else if (r.role === 'runner' && attackFlag) {
      // Dedicated runner always pushes for the enemy flag (uses long_route when damaged/outnumbered)
      const destX = attackFlag.state === 'home' ? attackFlag.padX : attackFlag.x;
      const destZ = attackFlag.state === 'home' ? attackFlag.padZ : attackFlag.z;
      if ((hpFrac < 0.62 || r.strategy === 'long_route') && Math.hypot(destX - v.posX, destZ - v.posZ) > 130) {
        r.aiMode = 'long_route';
        const [rx, rz] = pickLongRoutePoint(destX, destZ);
        aimX = rx;
        aimZ = rz;
      } else {
        r.aiMode = 'fetch_flag';
        aimX = destX;
        aimZ = destZ;
      }
      desiredSpeed = r.targetSpeed * 1.24;
      wantsPower = !!targetUnit;
    } else if (r.role === 'cover') {
      // Dedicated cover escorts the team's runner and clears nearby attackers!
      const runnerPos = runnerByTeam[r.team];
      if (runnerPos) {
        r.aiMode = 'escort';
        const sideOffset = (r.id % 2 === 0 ? 1 : -1) * 14;
        const backOffset = r.team === 'alpha' ? -12 : 12;
        aimX = runnerPos.x + sideOffset + runnerPos.vx * 0.25;
        aimZ = runnerPos.z + backOffset + runnerPos.vz * 0.25;
        desiredSpeed = r.targetSpeed * 1.18;
        wantsPower = !!targetUnit;
      } else if (attackFlag) {
        r.aiMode = 'fetch_flag';
        aimX = attackFlag.padX;
        aimZ = attackFlag.padZ;
        desiredSpeed = r.targetSpeed * 1.15;
      }
    } else if (order?.kind === 'siege' && orderStation) {
      r.aiMode = 'siege';
      const ready = isSquadReady(orderStation, stationOrders, rivals);
      const pos = getSiegePosition(orderStation, order, v.posX, v.posZ, ready);
      aimX = pos.x;
      aimZ = pos.z;
      const distPos = Math.hypot(pos.x - v.posX, pos.z - v.posZ);
      desiredSpeed = pos.rallying ? Math.min(r.targetSpeed * 1.2, 2 + distPos) : r.targetSpeed * 0.8;
      wantsPower = !pos.rallying;
    } else if (order?.kind === 'defend' && orderStation) {
      // Fight beside the friendly guns, facing whoever is attacking them
      r.aiMode = 'defend';
      const threat =
        targetUnit &&
        Math.hypot(targetUnit.vehicle.posX - orderStation.x, targetUnit.vehicle.posZ - orderStation.z) < 130
          ? targetUnit
          : null;
      aimX = threat ? (orderStation.x + threat.vehicle.posX) / 2 : orderStation.x;
      aimZ = threat ? (orderStation.z + threat.vehicle.posZ) / 2 : orderStation.z;
      desiredSpeed = r.targetSpeed * 1.15;
      wantsPower = Boolean(threat);
    } else if ((order?.kind === 'capture' || order?.kind === 'decode') && orderStation) {
      // Drive onto the pad and hold there: one bot captures a neutral pad, two bots decode an
      // enemy station's guns. A decode pair waits just outside gun range until both are close.
      const isDecode = order.kind === 'decode';
      r.aiMode = isDecode ? 'decode' : 'capture';
      const distSt = Math.hypot(orderStation.x - v.posX, orderStation.z - v.posZ);
      const partner = isDecode
        ? rivals.find((o) => o !== r && stationOrders.get(o.id)?.kind === 'decode' && stationOrders.get(o.id)?.stationId === orderStation.id)
        : undefined;
      const partnerDist = partner
        ? Math.hypot(orderStation.x - partner.vehicle.posX, orderStation.z - partner.vehicle.posZ)
        : 0;
      const armed = (orderStation.turretLevel ?? 0) > 0 && (orderStation.decodedCooldownSec ?? 0) <= 0;
      const wait = isDecode && armed && partner && partnerDist > distSt + 40 && distSt < 150;
      const ring = orderStation.radius * 0.45;
      const ang = (order.slot / Math.max(1, order.squadSize)) * Math.PI * 2 + v.elapsed * 0.25;
      aimX = wait ? v.posX : orderStation.x + Math.sin(ang) * ring;
      aimZ = wait ? v.posZ : orderStation.z + Math.cos(ang) * ring;
      desiredSpeed = wait ? 0 : distSt < orderStation.radius * 0.8 ? 2.2 : r.targetSpeed * 1.16;
      const tu: CombatUnit | null = targetUnit;
      wantsPower = tu !== null && Math.hypot(tu.vehicle.posX - v.posX, tu.vehicle.posZ - v.posZ) < 90;
    } else if (order?.kind === 'guard_flag' && defendFlag) {
      // Orbit the home flag hill and meet anyone who comes for it
      r.aiMode = 'guard';
      const threat =
        targetUnit &&
        Math.hypot(targetUnit.vehicle.posX - defendFlag.padX, targetUnit.vehicle.posZ - defendFlag.padZ) < 120
          ? targetUnit
          : null;
      if (threat) {
        aimX = threat.vehicle.posX + threat.vehicle.velX * 0.4;
        aimZ = threat.vehicle.posZ + threat.vehicle.velZ * 0.4;
        desiredSpeed = r.targetSpeed * 1.2;
      } else {
        const ang = v.elapsed * 0.18 + order.slot * Math.PI;
        aimX = defendFlag.padX + Math.sin(ang) * 26;
        aimZ = defendFlag.padZ + Math.cos(ang) * 26;
        desiredSpeed = r.targetSpeed * 0.55;
      }
      wantsPower = Boolean(threat);
    } else if (order?.kind === 'escort_runner' && runnerByTeam[r.team]) {
      // Flag rush: ride beside the runner in a wide wedge and clear the path
      const runnerPos = runnerByTeam[r.team]!;
      r.aiMode = 'escort';
      const side = order.slot % 2 === 0 ? 1 : -1;
      const rank = Math.floor(order.slot / 2) + 1;
      aimX = runnerPos.x + side * (12 + rank * 6) + runnerPos.vx * 0.5;
      aimZ = runnerPos.z + runnerPos.vz * 0.5 + (r.team === 'alpha' ? 8 : -8) * rank;
      desiredSpeed = r.targetSpeed * 1.22;
      wantsPower = Boolean(targetUnit);
    } else {
      // Roamers interchange: heal/repair at base or heal station when hurt, grab power-ups/upgrades, charge, attack, or take long routes!
      const partsDamaged = unit
        ? unit.parts.engine < 50 || unit.parts.turret < 50 || unit.parts.wheels < 50
        : false;
      const distMyBase = myBase ? Math.hypot(myBase.x - v.posX, myBase.z - v.posZ) : Infinity;
      const needsBaseRepair =
        Boolean(myBase) &&
        ((hpFrac < 0.44 || partsDamaged) || (unit?.baseHealing && hpFrac < 0.92));

      let targetStation: StationSnapshot | null = null;
      let bestStationScore = -Infinity;
      if (stations && stations.length > 0) {
        for (const st of stations) {
          const sd = Math.hypot(st.x - v.posX, st.z - v.posZ);
          let score = -Infinity;
          if (st.type === 'heal' && (hpFrac < 0.55 || partsDamaged) && st.ready && sd < 240) {
            score = 220 - sd * 0.7;
          } else if (st.type.startsWith('power_') && st.ready && lowBoosts && sd < 210) {
            score = 155 - sd * 0.65;
          } else if (st.type === 'upgrade' && st.owner !== r.team && myTier < 3 && sd < 150) {
            score = 130 - sd * 0.7;
          }
          if (score > bestStationScore) {
            bestStationScore = score;
            targetStation = st;
          }
        }
      }

      const preferBaseHeal =
        needsBaseRepair &&
        myBase &&
        (!targetStation || targetStation.type !== 'heal' || distMyBase < Math.hypot(targetStation.x - v.posX, targetStation.z - v.posZ));

      if (preferBaseHeal && myBase) {
        r.aiMode = 'defend';
        aimX = myBase.x;
        aimZ = myBase.z;
        desiredSpeed = distMyBase < 16 ? 1.5 : r.targetSpeed * 1.2;
        wantsPower = Boolean(targetUnit) && distMyBase > 24;
      } else if (targetStation) {
        r.aiMode = targetStation.type.startsWith('power_')
          ? 'power_up'
          : targetStation.owner === r.team
            ? 'defend'
            : 'capture';
        aimX = targetStation.x;
        aimZ = targetStation.z;
        const distSt = Math.hypot(targetStation.x - v.posX, targetStation.z - v.posZ);
        // Slow down on power-up station pad so the bot stays inside long enough to charge 5–35%!
        desiredSpeed = targetStation.type.startsWith('power_') && distSt < targetStation.radius * 0.85
          ? 2.0
          : r.targetSpeed * 1.14;
        wantsPower = !!targetUnit && Math.hypot(targetUnit.vehicle.posX - v.posX, targetUnit.vehicle.posZ - v.posZ) < 88;
      } else if (targetUnit) {
        const tx = targetUnit.vehicle.posX;
        const tz = targetUnit.vehicle.posZ;
        const dx = tx - v.posX;
        const dz = tz - v.posZ;
        const dist = Math.hypot(dx, dz) || 1;
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const perpX = -dirZ * r.flankDir;
        const perpZ = dirX * r.flankDir;

        if (hpFrac < 0.34 && dist < 78) {
          r.aiMode = 'long_route';
          aimX = v.posX - dirX * 42 + perpX * 48;
          aimZ = v.posZ - dirZ * 42 + perpZ * 48;
          desiredSpeed = r.targetSpeed * 1.2;
          wantsPower = dist > 18 && dist < 80;
        } else if (r.strategy === 'charge' && dist > 16) {
          r.aiMode = 'charge';
          aimX = tx + targetUnit.vehicle.velX * 0.4;
          aimZ = tz + targetUnit.vehicle.velZ * 0.4;
          desiredSpeed = r.targetSpeed * 1.24;
          wantsPower = dist < 96;
        } else if (dist < 46) {
          r.aiMode = 'attack';
          const radialPush = dist < 20 ? -16 : dist > 34 ? 14 : 0;
          aimX = v.posX + perpX * 28 + dirX * radialPush;
          aimZ = v.posZ + perpZ * 28 + dirZ * radialPush;
          desiredSpeed = r.targetSpeed * 0.94;
          wantsPower = dist > 14;
        } else if (r.strategy === 'long_route') {
          r.aiMode = 'long_route';
          const [rx, rz] = pickLongRoutePoint(tx, tz);
          aimX = rx;
          aimZ = rz;
          desiredSpeed = r.targetSpeed * 1.15;
          wantsPower = dist < 100;
        } else {
          r.aiMode = 'flank';
          // Swing in behind the target, where its armor is weakest
          const targetYaw = targetUnit.vehicle.yaw;
          aimX = tx - Math.sin(targetYaw) * 20 + perpX * 12 + targetUnit.vehicle.velX * 0.45;
          aimZ = tz - Math.cos(targetYaw) * 20 + perpZ * 12 + targetUnit.vehicle.velZ * 0.45;
          desiredSpeed = r.targetSpeed * 1.12;
          wantsPower = dist < 90;
        }
      } else if (attackFlag) {
        r.aiMode = 'fetch_flag';
        aimX = attackFlag.padX;
        aimZ = attackFlag.padZ;
      }
    }

    if (unit && wantsPower && unit.powerCooldown <= 0) {
      unit.wantFirePower = true;
    }

    if (stations && !isCalledEscort && !garageNav && !aiDriveMode) {
      const route = steerAroundStations(r.team, v.posX, v.posZ, aimX, aimZ, stations, order?.stationId ?? null);
      aimX = route.x;
      aimZ = route.z;
    }

    // Keep fight inside the huge open canyon arena perimeter
    const fromCenter = Math.hypot(v.posX, v.posZ);
    if (fromCenter > arenaLimit) {
      aimX *= 0.25;
      aimZ *= 0.25;
    }

    const desiredYaw = forcedStopHold && forcedAimYaw !== null
      ? forcedAimYaw
      : Math.atan2(aimX - v.posX, aimZ - v.posZ);
    const angleErr = wrapAngle(desiredYaw - v.yaw);

    // Rock obstacle avoidance steering (skipped when tightly parked in formation)
    const lookX = v.posX + Math.sin(v.yaw) * 8.0;
    const lookZ = v.posZ + Math.cos(v.yaw) * 8.0;
    let dodge = 0;
    if (!forcedStopHold) {
      for (let k = 0; k < terrain.rocks.length; k++) {
        const rock = terrain.rocks[k];
        if (rock.scale < 1.1) continue;
        const rx = rock.x - lookX;
        const rz = rock.z - lookZ;
        if (rx * rx + rz * rz < (rock.scale + 2.4) * (rock.scale + 2.4)) {
          const rightX = Math.cos(v.yaw);
          const rightZ = -Math.sin(v.yaw);
          const side = rx * rightX + rz * rightZ;
          dodge = side > 0 ? -0.82 : 0.82;
          break;
        }
      }

      // Separation repulsion from sibling AI buggies so they spread cleanly
      const sepDist = r.aiMode === 'circle_lock' ? 5.2 : 9.5;
      for (let j = 0; j < rivals.length; j++) {
        if (i === j) continue;
        const ox = v.posX - rivals[j].vehicle.posX;
        const oz = v.posZ - rivals[j].vehicle.posZ;
        const d = Math.hypot(ox, oz);
        if (d > 0.1 && d < sepDist) {
          const rightX = Math.cos(v.yaw);
          const rightZ = -Math.sin(v.yaw);
          const side = ox * rightX + oz * rightZ;
          dodge += (side > 0 ? 0.38 : -0.38) * (1 - d / sepDist);
        }
      }
    }

    // Engine damage slightly reduces AI top speed
    const enginePerf = unit ? 0.65 + (unit.parts.engine / 100) * 0.35 : 1;
    const effSpeed = forcedStopHold
      ? 0
      : desiredSpeed * enginePerf * (Math.abs(angleErr) > 0.85 ? 0.68 : 1.0);
    const steerCmd = Math.max(-1, Math.min(1, angleErr * 2.25 + dodge));
    const wantsGas = forcedStopHold
      ? 0
      : desiredSpeed < 3.5 && v.speedAbs < 3.0
        ? 0
        : v.speedFwd < effSpeed
          ? Math.min(1, 0.62 + (effSpeed - v.speedFwd) * 0.08)
          : 0.2;
    const wantsBrake = forcedStopHold
      ? 0.9
      : v.speedFwd > effSpeed + 7 || (desiredSpeed < 3.5 && v.speedAbs > 2.2)
        ? 0.65
        : 0;

    if (forcedStopHold && v.speedAbs < 1.8) {
      v.yaw = wrapAngle(v.yaw + Math.max(-2.6 * dt, Math.min(2.6 * dt, angleErr)));
    }

    const input: InputState = {
      gas: v.inverted ? 0 : wantsGas,
      brake: wantsBrake,
      left: steerCmd > 0.06 ? Math.min(1, steerCmd) : 0,
      right: steerCmd < -0.06 ? Math.min(1, -steerCmd) : 0,
      handbrake: forcedStopHold ? 0.85 : Math.abs(angleErr) > 1.2 && v.speedAbs > 11 ? 0.72 : 0,
    };
    r.braking = input.brake > 0.1 || input.handbrake > 0.1;

    stepVehiclePhysics(v, terrain, weather, input, dt);
  }
}

function collidePair(a: VehicleState, b: VehicleState): number {
  const minDist = 2.9;
  const dx = b.posX - a.posX;
  const dy = b.posY - a.posY;
  const dz = b.posZ - a.posZ;
  if (Math.abs(dy) > 2.4) return 0;

  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist || distSq < 0.0001) return 0;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = (minDist - dist) * 0.52;

  a.posX -= nx * overlap;
  a.posZ -= nz * overlap;
  b.posX += nx * overlap;
  b.posZ += nz * overlap;

  const rvx = b.velX - a.velX;
  const rvz = b.velZ - a.velZ;
  const relNormal = rvx * nx + rvz * nz;
  if (relNormal > 0) return 0;

  const impulse = -relNormal * 0.92 + 1.8;
  a.velX -= nx * impulse;
  a.velZ -= nz * impulse;
  b.velX += nx * impulse;
  b.velZ += nz * impulse;

  const hitStrength = Math.min(1, impulse / 13.5);
  a.velY += hitStrength * 2.0;
  b.velY += hitStrength * 2.0;
  a.rollVel += (nx * Math.cos(a.yaw) - nz * Math.sin(a.yaw)) * hitStrength * 2.2;
  b.rollVel -= (nx * Math.cos(b.yaw) - nz * Math.sin(b.yaw)) * hitStrength * 2.2;
  a.landingImpact = Math.max(a.landingImpact, hitStrength * 0.85);
  b.landingImpact = Math.max(b.landingImpact, hitStrength * 0.85);
  return hitStrength;
}

/**
 * Resolves elastic + rollover-torque collisions between live buggies.
 */
export function resolveBuggyCollisions(
  player: VehicleState,
  rivals: AiRivalState[],
  combatUnits?: CombatUnit[],
): number {
  let maxPlayerImpact = 0;
  const playerAlive = !combatUnits || combatUnits[0]?.alive !== false;
  for (let i = 0; i < rivals.length; i++) {
    const rAlive = !combatUnits || combatUnits[rivals[i].id]?.alive !== false;
    if (playerAlive && rAlive) {
      const hit = collidePair(player, rivals[i].vehicle);
      if (hit > maxPlayerImpact) maxPlayerImpact = hit;
    }
    if (!rAlive) continue;
    for (let j = i + 1; j < rivals.length; j++) {
      const jAlive = !combatUnits || combatUnits[rivals[j].id]?.alive !== false;
      if (!jAlive) continue;
      collidePair(rivals[i].vehicle, rivals[j].vehicle);
    }
  }
  return maxPlayerImpact;
}

export function snapshotRivals(
  rivals: AiRivalState[],
  combatUnits?: CombatUnit[],
): AiRivalSnapshot[] {
  return rivals.map((r) => {
    const u = combatUnits ? combatUnits[r.id] : undefined;
    const aim = u
      ? computeEffectiveAimAccuracy(u)
      : { accuracyPct: 100 };
    const kills = u?.kills ?? 0;
    const deaths = u?.deaths ?? 0;
    const captures = u?.captures ?? 0;
    return {
      id: r.id,
      name: r.name,
      team: r.team,
      colorHex: r.colorHex,
      tracerHex: r.tracerHex,
      weapon: r.weapon,
      x: r.vehicle.posX,
      z: r.vehicle.posZ,
      yaw: r.vehicle.yaw,
      hp: Math.round(u?.hp ?? 400),
      maxHp: u?.maxHp ?? 400,
      alive: u?.alive ?? true,
      aiMode: r.aiMode,
      role: r.role,
      ejected: u ? u.crew[0].state !== 'inside' || u.crew[1].state !== 'inside' : false,
      weaponTier: u?.weaponTier ?? 1,
      kills,
      deaths,
      captures,
      points: kills * KILL_POINTS + captures * FLAG_CAPTURE_POINTS,
      aimPct: aim.accuracyPct,
      aimPenaltyPct: Math.round(u?.aimPenaltyPct ?? 0),
      upgradeLevel: u?.upgradeLevel ?? 0,
    };
  });
}
