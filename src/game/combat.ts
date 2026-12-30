import {
  ENGAGEMENT_RADIUS,
  LOCKDOWN_COMBO_RADIUS,
  LOCKDOWN_COOLDOWN,
  LOCKDOWN_DURATION,
  LOCKDOWN_POWER_MULT,
  LOCKDOWN_RADIUS,
  MOMENTUM_DECAY_PER_SEC,
  MOMENTUM_GAIN,
  MOMENTUM_MAX,
  computePowerBreakdown,
  groupMomentumMultiplier,
  lockdownComboMultiplier,
  teamMomentumBonus,
  type PowerInputs,
} from './battleMath';
import * as THREE from 'three';
import { applyBuggyPowerVisuals, applyBuggyUpgradeVisuals, type BuggyRig } from './buggyModel';
import { emitCustomParticle, type DaemonSystemState } from './daemons';
import { flipVehicleRight, type VehicleState } from './physics';
import {
  deformTerrainCrater,
  sampleTerrain,
  sampleTerrainHeight,
  type CraterBounds,
  type TerrainData,
} from './terrain';
import {
  CAR_PART_KEYS,
  SURFACE_PROPS,
  type CarPartKey,
  type CtfFlagState,
  type CtfSnapshot,
  type KillAssetKind,
  type KillFeedItem,
  type ModuleLevels,
  type NukeState,
  type PartDamageState,
  type PowerUpEvent,
  type PowerWeaponType,
  type ScoreboardEntry,
  type StationLevels,
  type StationSnapshot,
  type StationType,
  type TeamId,
  type TeamRole,
  type TurretThreatColor,
  type WheelActionMode,
  type GunnerStationStats,
  type HealingGarageInfo,
} from './types';
import type { ArenaStationVisual, CtfWorldVisuals } from './worldBuilder';
import {
  STATION_OVERHEAT_SEC,
  STATION_REPAIR_RADIUS,
  getStationHeatPerVolley,
  getStationPowerScale,
  getStationTargetCount,
  getStationTurretSlew,
  getStationWeapon,
  getStationWeaponClass,
  getStationWeaponRange,
} from './stationWeapons';
import {
  computeStationArmorMult,
  computeStationMaxHp,
  computeSuperstructureSiegeDamage,
  computeWeaponsMagnifier,
  type WeaponsMagnifierSnapshot,
} from './weaponsMagnifier';

export const SUPER_ROCKET_COOLDOWN = 30.0;
export const TEAM_TARGET_SCORE = 100; // First team to 100 points wins (1 pt/kill, 10 pts/flag capture)!
export const KILL_POINTS = 1;
export const FLAG_CAPTURE_POINTS = 10;
export const LOCK_ON_DURATION = 2.0; // Steady buggy locks target in 2.0 seconds
export const STEADY_LOCK_BONUS = 1.5; // Steady buggy locks 50% faster & stronger than moving
export const ROCKET_DIRECT_DAMAGE = 180; // 2 front/rear hits or 4 side hits destroy a 400 HP buggy
export const SUPER_ROCKET_DIRECT_DAMAGE = 300; // front/rear hit destroys a 400 HP buggy; sides and roof survive one
const TRACER_SUBSTEP_M = 2; // shorter than a buggy, so fast bolts can't skip through one
const FULL_STOP_POWER_MULT = 2;
const RETARGET_SEC = 0.25;
const STATION_SIEGE_FIRE_RANGE = 130;
const STATION_REPAIR_DELAY_SEC = 5;
export const CHARGE_BASE_SECONDS = 0.8;
export const MAX_STATION_LEVEL = 10;

/** What charging at each station gives a buggy, for the gunner station readout. */
const STATION_BONUS_SUMMARY: Partial<Record<StationType, string>> = {
  heal: 'Repairs hull and parts',
  upgrade: 'Armory: weapon tier and armour modules',
  power_proximity: 'Proximity mines and rail lock',
  power_rocket: 'Rocket damage and reload',
  power_speed: 'Top speed boost',
  power_guns: 'Gun damage and fire rate',
  power_wheels: 'Tyre grip and wheel armour',
  power_multishot: 'Extra bullets per burst',
  power_jump: 'Jump thrusters',
  power_shield: 'Shield cuts incoming damage',
  power_reload: 'Faster power-weapon cooldown',
  power_magnet: 'Bullet magnet and lock speed',
  power_regen: 'Nano repair over time',
  power_emp: 'EMP hits slow enemies and break locks',
  power_crit: 'Critical hits on weak zones',
  power_blast: 'Bigger explosion radius',
  power_super_titan: 'Super: Titan armour',
  power_super_hyper: 'Super: Hyper drive speed',
  power_super_rail: 'Super: Rail cannon range',
  power_super_nova: 'Super: Nova blast power',
};

export const GARAGE_SECONDS_PER_LEVEL = 4;
export const GARAGE_LEVELS_PER_VISIT = 3;
export const GARAGE_COOLDOWN_SEC = 75;

/** Skills a garage parking spot can raise (every power-station skill except the four supers). */
export const GARAGE_SKILLS: StationType[] = [
  'power_guns',
  'power_shield',
  'power_speed',
  'power_rocket',
  'power_regen',
  'power_wheels',
  'power_multishot',
  'power_jump',
  'power_reload',
  'power_magnet',
  'power_emp',
  'power_crit',
  'power_blast',
  'power_proximity',
];

/**
 * The skill a parking spot upgrades next: the chosen one if it isn't maxed, otherwise a random
 * pick among the weakest skills (lowest level first).
 */
export function chooseGarageSkill(
  levels: Record<string, number>,
  pick: StationType | 'auto',
  rand: () => number = Math.random,
): StationType | null {
  if (pick !== 'auto' && (levels[pick] ?? 0) < MAX_STATION_LEVEL) return pick;
  let min = Infinity;
  for (const k of GARAGE_SKILLS) min = Math.min(min, levels[k] ?? 0);
  if (min >= MAX_STATION_LEVEL) return null;
  const weakest = GARAGE_SKILLS.filter((k) => (levels[k] ?? 0) === min);
  return weakest[Math.floor(rand() * weakest.length) % weakest.length];
}

export function getStationLevelChargeDuration(nextLevel: number): number {
  return CHARGE_BASE_SECONDS * Math.pow(2, Math.max(0, nextLevel - 1));
}

export const DECODE_BASE_SECONDS = 4.0;
export const DOUBLE_DECODE_SECONDS = 3.0;
export const DECODED_NEUTRAL_LOCK_SECONDS = 30.0;
export const NUKE_LOCK_DURATION = 10.0;
export const NUKE_RANGE_FRACTION = 0.25; // 1/4 of total map size
export const NUKE_BLAST_RADIUS = 58;
export function getStationDecodeDuration(level: number): number {
  return DECODE_BASE_SECONDS * Math.pow(2, Math.max(0, level - 1));
}

export function createInitialModuleLevels(): ModuleLevels {
  return { sides: 0, front: 0, back: 0, top: 0, gunner: 0 };
}

export function createInitialStationLevels(): StationLevels {
  return {
    upgrade: 0,
    power_proximity: 0,
    power_rocket: 0,
    power_speed: 0,
    power_guns: 0,
    power_wheels: 0,
    power_multishot: 0,
    power_jump: 0,
    power_shield: 0,
    power_reload: 0,
    power_magnet: 0,
    power_regen: 0,
    power_emp: 0,
    power_crit: 0,
    power_blast: 0,
    power_super_titan: 0,
    power_super_hyper: 0,
    power_super_rail: 0,
    power_super_nova: 0,
  };
}

export type ArmorHitZone = 'front' | 'rear' | 'side' | 'roof';

export function computeDirectionalArmorMultiplier(
  localFwd: number,
  localRight: number,
  isHighHit = false,
): { mult: number; zone: ArmorHitZone } {
  if (isHighHit) {
    return { mult: 1.0, zone: 'roof' };
  }
  if (localFwd > 0.62 && Math.abs(localFwd) >= Math.abs(localRight)) {
    return { mult: 1.35, zone: 'front' }; // Front takes 35% more damage
  }
  if (localFwd < -0.62 && Math.abs(localFwd) >= Math.abs(localRight)) {
    return { mult: 1.4, zone: 'rear' }; // Rear engine bay takes 40% more damage
  }
  if (Math.abs(localRight) > 0.22) {
    return { mult: 0.65, zone: 'side' }; // Side armor skirts take 35% less damage
  }
  return { mult: 1.0, zone: 'front' };
}

export function computeLockRate(stationary: boolean): number {
  const steadyRate = 1 / LOCK_ON_DURATION;
  return stationary ? steadyRate : steadyRate / STEADY_LOCK_BONUS;
}

/**
 * Computes lock precision (66% moving -> 99% stopped) smoothly as vehicle slows down.
 */
export function computeLockPrecisionPct(speedAbs: number): number {
  const stopT = Math.max(0, Math.min(1, 1 - speedAbs / 24));
  return Math.round(66 + stopT * stopT * 33);
}

/**
 * Iterative lead-intercept point solver for ultra-precise guided rocket flight paths.
 */
export function computeLeadInterceptPoint(
  sx: number,
  sy: number,
  sz: number,
  projSpeed: number,
  tx: number,
  ty: number,
  tz: number,
  tvx: number,
  tvy: number,
  tvz: number,
  iterations = 2,
): { x: number; y: number; z: number; t: number } {
  let ix = tx;
  let iy = ty;
  let iz = tz;
  let tFlight = 0;
  const spd = Math.max(12, projSpeed);
  for (let i = 0; i < iterations; i++) {
    tFlight = Math.min(2.6, Math.hypot(ix - sx, iy - sy, iz - sz) / spd);
    ix = tx + tvx * tFlight;
    iy = ty + tvy * tFlight;
    iz = tz + tvz * tFlight;
  }
  return { x: ix, y: iy, z: iz, t: tFlight };
}

export interface CombatProfile {
  id: number; // 0 = player, 1..7 = AI rigs
  team: TeamId;
  name: string;
  colorHex: string;
  liveryNum: number;
  secondaryHex: number;
  accentHex: number;
  camoPattern: number;
  tracerHex: string;
  tracerNum: number;
  weapon: PowerWeaponType;
  weaponName: string;
  blastColor: number;
  blastSecondary: number;
  scorchHex: number;
  comicWord: string;
  powerCooldown: number;
}

const ALPHA_ROSTER_SEED: Array<{
  name: string;
  livery: number;
  secondary: number;
  accent: number;
  tracer: number;
  weapon: PowerWeaponType;
  weaponName: string;
  blast: number;
  blastSec: number;
  word: string;
}> = [
  { name: 'YOU', livery: 0x101318, secondary: 0xff7a18, accent: 0xff8c1a, tracer: 0xff9224, weapon: 'napalm', weaponName: 'Solar Nova', blast: 0xff7a18, blastSec: 0xffe0b2, word: 'KABOOM!' },
  { name: 'Viper', livery: 0x161920, secondary: 0xf97316, accent: 0xffa033, tracer: 0xff851b, weapon: 'emp', weaponName: 'Amber EMP', blast: 0xff8c1a, blastSec: 0xfff0d4, word: 'ZAP-BOOM!' },
  { name: 'Kodiak', livery: 0x1b1d22, secondary: 0xea580c, accent: 0xff7020, tracer: 0xff7a2e, weapon: 'acid', weaponName: 'Cinder Mortar', blast: 0xf97316, blastSec: 0xffedd5, word: 'BOOM!' },
  { name: 'Atlas', livery: 0x0d0f14, secondary: 0xff6b00, accent: 0xffb347, tracer: 0xff9f2e, weapon: 'nova', weaponName: 'Blaze Nova', blast: 0xff6b00, blastSec: 0xffffff, word: 'NOVA!' },
  { name: 'Triton', livery: 0x202229, secondary: 0xfb923c, accent: 0xff7b1a, tracer: 0xff9e3d, weapon: 'napalm', weaponName: 'Flare Pod', blast: 0xea580c, blastSec: 0xffe6cc, word: 'SURGE!' },
  { name: 'Cobalt', livery: 0x14171d, secondary: 0xd97706, accent: 0xff9429, tracer: 0xff801a, weapon: 'emp', weaponName: 'Onyx Lance', blast: 0xff7a18, blastSec: 0xfff3d6, word: 'ZAP!' },
];

const BRAVO_ROSTER_SEED: Array<{
  name: string;
  livery: number;
  secondary: number;
  accent: number;
  tracer: number;
  weapon: PowerWeaponType;
  weaponName: string;
  blast: number;
  blastSec: number;
  word: string;
}> = [
  { name: 'Apex', livery: 0xdc2626, secondary: 0xd8dee6, accent: 0xf1f5f9, tracer: 0xff3b47, weapon: 'acid', weaponName: 'Crimson Mortar', blast: 0xe11d48, blastSec: 0xe2e8f0, word: 'BLAST!' },
  { name: 'Fury', livery: 0xb91c1c, secondary: 0xcbd5e1, accent: 0xff4d5e, tracer: 0xff2b3d, weapon: 'nova', weaponName: 'Scarlet Nova', blast: 0xdc2626, blastSec: 0xf8fafc, word: 'NOVA!' },
  { name: 'Valkyrie', livery: 0xe11d48, secondary: 0xe2e8f0, accent: 0xff6b7a, tracer: 0xff4252, weapon: 'napalm', weaponName: 'Ruby Pod', blast: 0xf43f5e, blastSec: 0xf1f5f9, word: 'KABOOM!' },
  { name: 'Jackal', livery: 0x991b1b, secondary: 0xd1d5db, accent: 0xfca5a5, tracer: 0xff3347, weapon: 'emp', weaponName: 'Silver Pulse', blast: 0xef4444, blastSec: 0xe5e7eb, word: 'ZAP!' },
  { name: 'Scorch', livery: 0xc81e1e, secondary: 0xdde3ea, accent: 0xf87171, tracer: 0xff5252, weapon: 'napalm', weaponName: 'Fame Pod', blast: 0xdc2626, blastSec: 0xf1f5f9, word: 'BURN!' },
  { name: 'Reaper', livery: 0xbe123c, secondary: 0xcad2dc, accent: 0xfda4af, tracer: 0xff2e54, weapon: 'nova', weaponName: 'Blood Nova', blast: 0xe11d48, blastSec: 0xe2e8f0, word: 'DOOM!' },
];

export function classifyKillAsset(weaponLabel: string): KillAssetKind {
  const w = weaponLabel.toUpperCase();
  if (w.includes('HEADSHOT')) return 'headshot';
  if (w.includes('INTERCEPT')) return 'intercept';
  if (w.includes('MG') || w.includes('CANNON') || w.includes('RIFLE') || w.includes('RAIL') || w.includes('FLAK')) return 'mg';
  if (w.includes('NAPALM')) return 'napalm';
  if (w.includes('EMP')) return 'emp';
  if (w.includes('ACID')) return 'acid';
  if (w.includes('NOVA')) return 'nova';
  if (w.includes('ROCKET') || w.includes('SUPER')) return 'rocket';
  return 'other';
}

export function getTeamDisplayName(team: TeamId): string {
  return team === 'alpha' ? 'AIM' : 'FAME';
}

const toHexCss = (num: number): string => `#${num.toString(16).padStart(6, '0')}`;

const FULL_COMBAT_PROFILES: CombatProfile[] = [
  ...ALPHA_ROSTER_SEED.map((s, idx) => ({
    id: idx,
    team: 'alpha' as TeamId,
    name: s.name,
    colorHex: toHexCss(s.livery),
    liveryNum: s.livery,
    secondaryHex: s.secondary,
    accentHex: s.accent,
    camoPattern: idx % 4,
    tracerHex: toHexCss(s.tracer),
    tracerNum: s.tracer,
    weapon: s.weapon,
    weaponName: s.weaponName,
    blastColor: s.blast,
    blastSecondary: s.blastSec,
    scorchHex: 0x0e1824,
    comicWord: s.word,
    powerCooldown: idx === 0 ? 4.8 : 6.4 + (idx % 4) * 0.25,
  })),
  ...BRAVO_ROSTER_SEED.map((s, idx) => ({
    id: ALPHA_ROSTER_SEED.length + idx,
    team: 'bravo' as TeamId,
    name: s.name,
    colorHex: toHexCss(s.livery),
    liveryNum: s.livery,
    secondaryHex: s.secondary,
    accentHex: s.accent,
    camoPattern: idx % 4,
    tracerHex: toHexCss(s.tracer),
    tracerNum: s.tracer,
    weapon: s.weapon,
    weaponName: s.weaponName,
    blastColor: s.blast,
    blastSecondary: s.blastSec,
    scorchHex: 0x1f1210,
    comicWord: s.word,
    powerCooldown: 6.6 + (idx % 4) * 0.25,
  })),
];

/**
 * Live roster for the current match. Unit ids double as array indices across the combat and AI
 * code, so smaller matches renumber the kept profiles contiguously: the player is 0, allies are
 * 1..n-1 and enemies are n..2n-1.
 */
export const COMBAT_PROFILES: CombatProfile[] = FULL_COMBAT_PROFILES.map((p) => ({ ...p }));
let rosterTeamSize = ALPHA_ROSTER_SEED.length;

export function configureRoster(teamSize: number, bravoSize: number = teamSize): void {
  const n = Math.max(1, Math.min(ALPHA_ROSTER_SEED.length, Math.round(teamSize)));
  const nb = Math.max(0, Math.min(ALPHA_ROSTER_SEED.length, Math.round(bravoSize)));
  rosterTeamSize = n;
  const alpha = FULL_COMBAT_PROFILES.filter((p) => p.team === 'alpha').slice(0, n);
  const bravo = FULL_COMBAT_PROFILES.filter((p) => p.team === 'bravo').slice(0, nb);
  COMBAT_PROFILES.length = 0;
  [...alpha, ...bravo].forEach((p, idx) => COMBAT_PROFILES.push({ ...p, id: idx }));
}

export function getRosterTeamSize(): number {
  return rosterTeamSize;
}

/** Spawn slot for a unit id: alpha slots 0..5, bravo slots 6..11 regardless of team size. */
export function getSpawnSlotForUnit(unitId: number): number {
  const n = rosterTeamSize;
  if (unitId < n) return unitId;
  if (unitId < n + ALPHA_ROSTER_SEED.length) return ALPHA_ROSTER_SEED.length + (unitId - n);
  return unitId;
}

export function createSupportProfile(nextId: number): CombatProfile {
  const seedIdx = 1 + ((nextId - 1) % (ALPHA_ROSTER_SEED.length - 1));
  const base = ALPHA_ROSTER_SEED[seedIdx];
  const squadNum = nextId - 15;
  return {
    id: nextId,
    team: 'alpha',
    name: `Ally-${squadNum > 0 ? squadNum : nextId}`,
    colorHex: toHexCss(base.livery),
    liveryNum: base.livery,
    secondaryHex: base.secondary,
    accentHex: base.accent,
    camoPattern: nextId % 4,
    tracerHex: toHexCss(base.tracer),
    tracerNum: base.tracer,
    weapon: base.weapon,
    weaponName: base.weaponName,
    blastColor: base.blast,
    blastSecondary: base.blastSec,
    scorchHex: 0x0e1824,
    comicWord: base.word,
    powerCooldown: 6.2,
  };
}

export interface CrewMember {
  role: 'driver' | 'gunner';
  mesh: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  state: 'inside' | 'airborne' | 'recovering' | 'running';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  rotX: number;
  rotZ: number;
  rotVelX: number;
  rotVelZ: number;
  timer: number;
  runPhase: number;
}

export interface CombatUnit {
  profile: CombatProfile;
  vehicle: VehicleState;
  rig: BuggyRig;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  parts: PartDamageState;
  fireCooldown: number;
  powerCooldown: number;
  superRocketCooldown: number;
  nukeUsed: boolean;
  muzzleFlashTimer: number;
  barrelRecoil: number;
  turretYaw: number; // local yaw relative to chassis
  turretPitch: number;
  targetId: number | null;
  lastAttackerId: number | null;
  lastHitTimer: number;
  smokeTimer: number;
  damageFlash: number;
  ejectCooldown: number; // keeps ejection rare (90% reduced!)
  crew: [CrewMember, CrewMember]; // [driver, gunner]
  kills: number;
  deaths: number;
  captures: number;
  aimPenaltyPct: number; // 0..85, +1% per MG bullet hit
  aimRecoveryDelay: number;
  role: TeamRole;
  wantFirePower: boolean;
  wantFireSuper: boolean;
  weaponTier: number; // 1..3
  upgradeLevel: number; // 0..6 progressive smooth white futuristic armor kit (6 = full gunner dome)
  moduleLevels: ModuleLevels; // 0..10 visual detail tier per white module
  stationLevels: StationLevels; // 0..10 exponential charge level per upgrade station
  domeSnapAnim: number; // 1 -> 0 overshoot snap-in timer for 6th gunner dome
  tireSlowTimer: number;
  rolloverRecoveryTimer: number;
  gunnerBoostPct: number;
  rocketBoostPct: number;
  speedBoostPct: number;
  gunsLevel: number;
  wheelsLevel: number;
  multishotLevel: number;
  jumpLevel: number;
  shieldLevel: number;
  reloadLevel: number;
  magnetLevel: number;
  regenLevel: number;
  empLevel: number;
  critLevel: number;
  blastLevel: number;
  superTitanLevel: number;
  superHyperLevel: number;
  superRailLevel: number;
  superNovaLevel: number;
  empSlowTimer: number;
  baseHealing: boolean;
  baseHealParticleTimer: number;
  chargingStationType: StationType | null;
  chargingStationName: string | null;
  chargingStationId: number | null;
  chargingPct: number;
  chargingTargetLevel: number;
  chargingDurationSec: number;
  chargingProgressSec: number;
  lockTargetId: number | null;
  lockProgress: number; // 0..1
  lockStationary: boolean;
  lockQueuedWeapon: 'power' | 'super' | null;
  lastHitZone: ArmorHitZone | null;
  lastHitZoneTimer: number;
  wreckVelX: number;
  wreckVelY: number;
  wreckVelZ: number;
  wreckRotVelX: number;
  wreckRotVelY: number;
  wreckRotVelZ: number;
  wreckSmokeTimer: number;
  /** Battle momentum (battleMath.ts) and teammate lockdown state */
  powerRating: number;
  momentumMult: number;
  groupAllies: number;
  groupEnemies: number;
  groupAllyPower: number;
  groupEnemyPower: number;
  lockdownTimer: number;
  lockdownCombo: number;
  /** Enemy station this AI has been ordered to attack. */
  siegeStationId?: number | null;
  /** On the garage deck or ramps: cannot shoot or be shot */
  inSafeZone: boolean;
  /** Garage parking: spot in use, progress to the next level, levels this visit, cooldown */
  garageSpot: number | null;
  garageProgress: number;
  garageLevelsThisVisit: number;
  garageCooldown: number;
}

export interface ArenaStationRuntime {
  id: number;
  name: string;
  type: StationType;
  x: number;
  y: number;
  z: number;
  radius: number;
  cooldown: number;
  maxCooldown: number;
  owner: TeamId | 'neutral';
  captureProgress: number; // -1 (bravo) .. 0 .. +1 (alpha)
  contested: boolean;
  visual: ArenaStationVisual | null;
  turretLevel: number; // 0..10 active turrets installed as players level up here
  turretFireCooldown: number;
  structureHp: number;
  maxStructureHp: number;
  siegeAllies: number;
  siegeFlash: number;
  shotsFired: number;
  hitsLanded: number;
  damageDealt: number;
  damageTaken: number;
  kills: number;
  activeLocks: number;
  lastTargetName: string | null;
  lastRangeBand: 'CLOSE' | 'MID' | 'LONG' | 'IDLE';
  threatLevel: TurretThreatColor;
  decodedDisableTimer: number;
  weaponHeat: number; // 0..1, overheats at 1
  overheatTimer: number;
  trackTargetId: number | null;
  trackSec: number;
  repairDelay: number; // self-repair pauses for a while after taking damage
  aiDecodeSec: number; // bot squad double-decode progress
  /** Recent damage dealt to this station by each attacker, decays over time (retaliation targeting) */
  attackerHeat: Map<number, number>;
  aiDecodeTeam: TeamId | null;
}

interface TracerBolt {
  active: boolean;
  ownerId: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  damage: number;
  colorNum: number;
  mesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
}

interface RocketMissile {
  active: boolean;
  ownerId: number;
  weapon: PowerWeaponType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  smokeTimer: number;
  blastColor: number;
  blastSecondary: number;
  scorchHex: number;
  comicWord: string;
  mesh: THREE.Group;
  shadowMesh: THREE.Mesh;
  flameMesh: THREE.Mesh;
  targetId: number | null;
  isSuper: boolean;
  isNuke?: boolean;
  nukeTargetStationId?: number | null;
  nukeTargetX?: number;
  nukeTargetY?: number;
  nukeTargetZ?: number;
  nukeOriginX?: number;
  nukeOriginY?: number;
  nukeOriginZ?: number;
  nukeFlightTime?: number;
  nukeFlightDuration?: number;
  powerMult?: number;
  homingBonus?: number;
  precisePath?: boolean;
}

interface RealExplosion {
  active: boolean;
  weapon: PowerWeaponType;
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
  scaleMax: number;
  group: THREE.Group;
  coreBall: THREE.Mesh;
  fireBall: THREE.Mesh;
  shockDome: THREE.Mesh;
  groundRing: THREE.Mesh;
  flashLight: THREE.PointLight | null;
  emberGroup: THREE.Group;
}

interface DebrisFragment {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
  maxLife: number;
  bounces: number;
  mesh: THREE.Mesh;
}

export interface CombatCallbacks {
  onCrater: (bounds: CraterBounds, scorchHex: number) => void;
  onExplosion: (x: number, y: number, z: number, strength: number, weapon: PowerWeaponType) => void;
  onGunshot: (isPlayer: boolean, distance: number, tier: number, x: number, z: number) => void;
  onRocketLaunch: (isPlayer: boolean, distance: number, x: number, z: number) => void;
  onArmorHit: (isPlayer: boolean, strength: number) => void;
  onPartBreak: (isPlayer: boolean) => void;
  onKill: (killerName: string, victimName: string) => void;
  onHeal?: (isPlayer: boolean) => void;
  onUpgrade?: (isPlayer: boolean, newTier: number) => void;
  onCapture?: (owner: TeamId, stationName: string) => void;
  onSuperRocket?: (isPlayer: boolean, distance: number, x: number, z: number) => void;
  /** a power-station gun fired (weapon family name) */
  onStationShot?: (x: number, z: number, weaponClass: string) => void;
  /** an enemy round passed close to the player; closeness 0..1, side = world position of the pass */
  onBulletFlyby?: (closeness: number, x: number, z: number) => void;
  /** a round struck rock or metal near the player */
  onRicochet?: (x: number, z: number) => void;
  onFlagPickup?: (isFriendly: boolean) => void;
  onFlagScore?: (isFriendly: boolean) => void;
  onFlagReset?: () => void;
  onHitConfirm?: (isPlayer: boolean, isCrit: boolean) => void;
  onNukeLockTick?: (progress: number) => void;
  onNukeArmed?: () => void;
  onNukeLaunch?: () => void;
  onNukeDetonation?: (x: number, z: number) => void;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quatA = new THREE.Quaternion();
const _tmpCol = new THREE.Color();

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Builds an articulated 3D crew figure (driver or gunner) capable of tumbling out of a buggy
 * and autonomously sprinting back to climb in!
 */
function buildCrewMesh(liveryNum: number, tracerNum: number, role: 'driver' | 'gunner', enableShadows: boolean): CrewMember {
  const group = new THREE.Group();
  const matSuit = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.72, metalness: 0.12 });
  const matLivery = new THREE.MeshStandardMaterial({ color: liveryNum, roughness: 0.36, metalness: 0.45 });
  const matVisor = new THREE.MeshBasicMaterial({ color: tracerNum });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.5, 0.22), matLivery);
  torso.position.set(0, 0.92, 0);
  torso.castShadow = enableShadows;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), role === 'driver' ? matLivery : matSuit);
  head.position.set(0, 1.35, 0);
  head.castShadow = enableShadows;
  group.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.08), matVisor);
  visor.position.set(0, 1.36, 0.14);
  group.add(visor);

  const legGeo = new THREE.BoxGeometry(0.13, 0.56, 0.14);
  legGeo.translate(0, -0.28, 0);
  const leftLeg = new THREE.Mesh(legGeo, matSuit);
  leftLeg.position.set(-0.1, 0.66, 0);
  leftLeg.castShadow = enableShadows;
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, matSuit);
  rightLeg.position.set(0.1, 0.66, 0);
  rightLeg.castShadow = enableShadows;
  group.add(rightLeg);

  const armGeo = new THREE.BoxGeometry(0.1, 0.48, 0.1);
  armGeo.translate(0, -0.22, 0);
  const leftArm = new THREE.Mesh(armGeo, matSuit);
  leftArm.position.set(-0.24, 1.12, 0);
  group.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, matSuit);
  rightArm.position.set(0.24, 1.12, 0);
  group.add(rightArm);

  group.visible = false;

  return {
    role,
    mesh: group,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    state: 'inside',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    rotX: 0,
    rotZ: 0,
    rotVelX: 0,
    rotVelZ: 0,
    timer: 0,
    runPhase: 0,
  };
}

export function createInitialParts(): PartDamageState {
  const detailed = {} as Record<CarPartKey, number>;
  for (const k of CAR_PART_KEYS) detailed[k] = 100;
  return {
    hull: 100,
    hood: 100,
    turret: 100,
    engine: 100,
    leftSide: 100,
    rightSide: 100,
    wheels: 100,
    spareTire: true,
    flagAttached: true,
    detailed,
  };
}

export interface AimAccuracyStats {
  accuracyPct: number;
  stationary: boolean;
  speedPenaltyPct: number;
  airPenaltyPct: number;
  damagePenaltyPct: number;
  hitPenaltyPct: number;
  boostPct: number;
}

/**
 * Computes effective gunner aim accuracy:
 * - Stationary buggies (< 1.5 m/s grounded) have the best aim (100% base).
 * - Driving buggies lose accuracy smoothly with speed.
 * - Each incoming MG bullet hit lowers aim by 1% (up to -85%).
 */
export function computeEffectiveAimAccuracy(unit: {
  vehicle: Pick<VehicleState, 'speedAbs' | 'airborne'>;
  parts: Pick<PartDamageState, 'turret'>;
  aimPenaltyPct: number;
  gunnerBoostPct: number;
}): AimAccuracyStats {
  const stationary = !unit.vehicle.airborne && unit.vehicle.speedAbs < 1.5;
  const speedPenaltyPct = stationary
    ? 0
    : Math.min(38, Math.round(Math.max(0, unit.vehicle.speedAbs - 1.5) * 1.15));
  const airPenaltyPct = unit.vehicle.airborne ? 18 : 0;
  const damagePenaltyPct = Math.round(Math.max(0, 100 - unit.parts.turret) * 0.25);
  const hitPenaltyPct = Math.max(0, Math.min(85, Math.round(unit.aimPenaltyPct)));
  const boostPct = Math.round(Math.max(0, unit.gunnerBoostPct) * 0.45);
  const raw = 100 - speedPenaltyPct - airPenaltyPct - damagePenaltyPct - hitPenaltyPct + boostPct;
  return {
    accuracyPct: Math.max(10, Math.min(100, raw)),
    stationary,
    speedPenaltyPct,
    airPenaltyPct,
    damagePenaltyPct,
    hitPenaltyPct,
    boostPct,
  };
}

const _laserUp = new THREE.Vector3(0, 1, 0);
const _laserTarget = new THREE.Vector3();
const _laserDir = new THREE.Vector3();
const _laserQuat = new THREE.Quaternion();
const _laserLocalCar = new THREE.Vector3();

export class CombatSystem {
  private scene: THREE.Scene;
  private enableShadows: boolean;
  private group = new THREE.Group();
  private units: CombatUnit[] = [];
  private stations: ArenaStationRuntime[] = [];
  private tracers: TracerBolt[] = [];
  private rockets: RocketMissile[] = [];
  private explosions: RealExplosion[] = [];
  private debris: DebrisFragment[] = [];
  private killFeed: KillFeedItem[] = [];
  private killSeq = 1;
  public lastPlayerKilledBy: string | null = null;
  public lastPlayerKillAssetKind: KillAssetKind | null = null;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;
  private powerUpSeq = 1;
  private lastPlayerPowerUp: PowerUpEvent | null = null;
  private playerWheelMode: WheelActionMode = 'skills';
  private decodeStationId: number | null = null;
  private decodeTargetStationId: number | null = null;
  private decodeProgressSec = 0;
  private decodeDurationSec = 0;
  private decodePct = 0;
  private decodeActive = false;
  private decodeDouble = false;
  private decodeTargetName: string | null = null;
  private decodeTargetOwner: TeamId | 'neutral' | null = null;
  private decodeTargetLevel = 0;
  // Once-per-vehicle-lifetime Tactical Nuclear Warhead (manual lock 10s, manual fire, 1/4 map range)
  private nukePhase: NukeState = 'ready';
  private nukeTargetStationId: number | null = null;
  private nukeLockSec = 0;
  private nukeTickAccum = 0;
  private nukeFlashTimer = 0;
  private nukeLockLine!: THREE.Line;
  private nukeLockLineGeo!: THREE.BufferGeometry;
  private nukeLockLineMat!: THREE.LineBasicMaterial;
  private nukeTargetRing!: THREE.Mesh;
  private nukeTargetRingInner!: THREE.Mesh;
  private nukeTargetRingMat!: THREE.MeshBasicMaterial;
  private nukeCloudGroup!: THREE.Group;
  private nukeCloudActive = false;
  private nukeCloudAge = 0;
  private nukeCloudDuration = 5.4;
  private nukeCloudFlash!: THREE.Mesh;
  private nukeCloudStem!: THREE.Mesh;
  private nukeCloudCap!: THREE.Mesh;
  private nukeCloudCapTop!: THREE.Mesh;
  private nukeCloudRing!: THREE.Mesh;
  private nukeCloudRing2!: THREE.Mesh;
  private manualGunner = false;
  private manualWorldYaw = 0;
  private manualPitch = 0;
  private manualTrackLock = false;
  private manualTrackTargetId: number | null = null;
  public cratersCount = 0;
  public teamScores = { alpha: 0, bravo: 0 };
  public winnerTeam: TeamId | null = null;
  private ctfVisuals: CtfWorldVisuals | null = null;
  public flagStates: Record<TeamId, CtfFlagState> = { alpha: 'home', bravo: 'home' };
  public flagCarriers: Record<TeamId, number | null> = { alpha: null, bravo: null };
  private flagPickupCooldowns: Record<TeamId, number> = { alpha: 0, bravo: 0 };
  private frustum = new THREE.Frustum();
  private projScreenMatrix = new THREE.Matrix4();
  private cullSphere = new THREE.Sphere();
  private hasFrustum = false;
  private circleLockActive = false;
  private targetCache = new Map<number, { targetId: number | null; until: number }>();
  private magnifierCache = new Map<number, { snapshot: WeaponsMagnifierSnapshot; until: number }>();

  public setCircleLockActive(active: boolean): void {
    this.circleLockActive = active;
  }

  public isCircleLockActive(): boolean {
    return this.circleLockActive;
  }

  public setBanner(text: string, duration = 2.6): void {
    this.statusBanner = text;
    this.statusBannerTimer = duration;
  }

  public getLastPlayerPowerUp(): PowerUpEvent | null {
    return this.lastPlayerPowerUp;
  }

  public getEnemyUnitsForPlayer(): CombatUnit[] {
    const p = this.units[0];
    if (!p) return [];
    return this.units.filter((u) => u.alive && u.profile.id !== 0 && u.profile.team !== p.profile.team);
  }

  public getPlayerBulletSpeed(): number {
    const p = this.units[0];
    if (!p) return 222;
    return (185 + (p.weaponTier - 1) * 18 + p.gunsLevel * 5 + p.critLevel * 10 + p.superRailLevel * 22) * 1.2;
  }

  public hasLineOfSightPublic(
    terrain: TerrainData,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ): boolean {
    return this.hasLineOfSight(terrain, x0, y0, z0, x1, y1, z1);
  }

  public setPlayerManualGunner(enabled: boolean, worldYaw: number, pitch: number, trackLock: boolean): void {
    const wasManual = this.manualGunner;
    this.manualGunner = enabled;
    this.manualWorldYaw = wrapAngle(worldYaw);
    this.manualPitch = Math.max(-0.22, Math.min(0.66, pitch));
    if (!enabled) {
      this.manualTrackLock = false;
      this.manualTrackTargetId = null;
    } else {
      if (!wasManual) {
        this.manualTrackTargetId = null;
      }
      if (trackLock !== this.manualTrackLock) {
        this.manualTrackLock = trackLock;
        if (!trackLock) this.manualTrackTargetId = null;
      }
    }
  }

  public getManualGunnerAngles(): { worldYaw: number; pitch: number; trackTargetId: number | null; trackLock: boolean } {
    return {
      worldYaw: this.manualWorldYaw,
      pitch: this.manualPitch,
      trackTargetId: this.manualTrackTargetId,
      trackLock: this.manualTrackLock,
    };
  }

  public setCameraFrustum(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);
    this.hasFrustum = true;
    this.camX = camera.position.x;
    this.camY = camera.position.y;
    this.camZ = camera.position.z;
  }

  private camX = 0;
  private camY = 0;
  private camZ = 0;

  /** Distance from the render camera, used to level-of-detail explosion shells and lights. */
  private camDist(x: number, y: number, z: number): number {
    return this.hasFrustum ? Math.hypot(x - this.camX, y - this.camY, z - this.camZ) : 0;
  }

  public isPointVisible(x: number, y: number, z: number, radius = 8): boolean {
    if (!this.hasFrustum) return true;
    this.cullSphere.center.set(x, y, z);
    this.cullSphere.radius = radius;
    return this.frustum.intersectsSphere(this.cullSphere);
  }
  private flagWaveTime = 0;

  // Shared geometries for realistic tracers, shockwaves & metal shrapnel
  private tracerGeo: THREE.CylinderGeometry;
  private tracerTipGeo: THREE.SphereGeometry;
  private tracerShadowGeo: THREE.PlaneGeometry;
  private shadowMat: THREE.MeshBasicMaterial;
  private ringGeo: THREE.RingGeometry;
  private sphereGeo: THREE.SphereGeometry;
  private debrisPlateGeo: THREE.BoxGeometry;
  private debrisTubeGeo: THREE.CylinderGeometry;

  constructor(scene: THREE.Scene, enableShadows: boolean) {
    this.scene = scene;
    this.enableShadows = enableShadows;
    this.scene.add(this.group);

    // High-energy elongated laser-tracer bolt (bright white-hot core + glowing outer halo tip)
    this.tracerGeo = new THREE.CylinderGeometry(0.032, 0.056, 5.4, 8);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.tracerTipGeo = new THREE.SphereGeometry(0.095, 8, 6);

    this.tracerShadowGeo = new THREE.PlaneGeometry(0.22, 4.8);
    this.tracerShadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x0b0806,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    this.ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.sphereGeo = new THREE.SphereGeometry(1.0, 18, 12);
    this.debrisPlateGeo = new THREE.BoxGeometry(0.72, 0.08, 0.58);
    this.debrisTubeGeo = new THREE.CylinderGeometry(0.048, 0.048, 1.05, 6);

    // Pre-allocate sleek high-contrast ballistic tracer pool (144 bolts with ground shadows)
    for (let i = 0; i < 144; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffaa33,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.tracerGeo, mat);
      const tipMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tip = new THREE.Mesh(this.tracerTipGeo, tipMat);
      tip.position.z = 2.65;
      mesh.add(tip);
      mesh.castShadow = false;
      mesh.visible = false;
      this.group.add(mesh);

      const shadowMesh = new THREE.Mesh(this.tracerShadowGeo, this.shadowMat);
      shadowMesh.visible = false;
      shadowMesh.renderOrder = 1;
      this.group.add(shadowMesh);

      this.tracers.push({
        active: false,
        ownerId: 0,
        x: 0, y: -999, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0,
        damage: 7,
        colorNum: 0xffaa33,
        mesh,
        shadowMesh,
      });
    }

    // Pre-allocate rocket pool (16 composite missiles with warhead, fins, exhaust glow & shadow)
    const finGeo = new THREE.BoxGeometry(0.54, 0.04, 0.36);
    const bodyGeo = new THREE.CylinderGeometry(0.13, 0.14, 1.05, 8);
    bodyGeo.rotateX(Math.PI / 2);
    const noseGeo = new THREE.ConeGeometry(0.14, 0.42, 8);
    noseGeo.rotateX(Math.PI / 2);
    const flameGeo = new THREE.ConeGeometry(0.19, 0.9, 7);
    flameGeo.rotateX(-Math.PI / 2);
    const finMat = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.4, metalness: 0.8 });

    for (let i = 0; i < 36; i++) {
      const rg = new THREE.Group();
      const bMat = new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.35, metalness: 0.8 });
      const body = new THREE.Mesh(bodyGeo, bMat);
      body.castShadow = enableShadows;
      rg.add(body);
      const nose = new THREE.Mesh(noseGeo, finMat);
      nose.position.z = 0.72;
      rg.add(nose);
      const f1 = new THREE.Mesh(finGeo, finMat);
      f1.position.z = -0.36;
      rg.add(f1);
      const f2 = f1.clone();
      f2.rotation.z = Math.PI / 2;
      rg.add(f2);
      const flameMat = new THREE.MeshBasicMaterial({
        color: 0xffa62e,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flameMesh = new THREE.Mesh(flameGeo, flameMat);
      flameMesh.position.z = -0.88;
      rg.add(flameMesh);
      rg.visible = false;
      this.group.add(rg);

      const shadowMesh = new THREE.Mesh(this.tracerShadowGeo, this.shadowMat);
      shadowMesh.scale.set(2.2, 1, 1.3);
      shadowMesh.visible = false;
      this.group.add(shadowMesh);

      this.rockets.push({
        active: false,
        ownerId: 0,
        weapon: 'napalm',
        x: 0, y: -999, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0,
        smokeTimer: 0,
        blastColor: 0xff6a1a,
        blastSecondary: 0xffe033,
        scorchHex: 0x1a130e,
        comicWord: 'KABOOM!',
        mesh: rg,
        shadowMesh,
        flameMesh,
        targetId: null,
        isSuper: false,
      });
    }

    // Pre-allocate realistic movie explosion pool (18 layered detonations for 16v16 action)
    for (let i = 0; i < 18; i++) {
      const eg = new THREE.Group();

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfff8dc,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const coreBall = new THREE.Mesh(this.sphereGeo, coreMat);
      eg.add(coreBall);

      // Rich layered outer rolling fireball shell for bigger, brighter rocket & buggy detonations
      const fireMat = new THREE.MeshBasicMaterial({
        color: 0xff5a18,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const fireBall = new THREE.Mesh(this.sphereGeo, fireMat);
      eg.add(fireBall);

      const shockMat = new THREE.MeshBasicMaterial({
        color: 0xf0dec0,
        transparent: true,
        opacity: 0.35,
        side: THREE.FrontSide,
        depthWrite: false,
      });
      const shockDome = new THREE.Mesh(this.sphereGeo, shockMat);
      eg.add(shockDome);

      const rMat = new THREE.MeshBasicMaterial({
        color: 0xffb366,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const groundRing = new THREE.Mesh(this.ringGeo, rMat);
      groundRing.position.y = 0.25;
      eg.add(groundRing);

      const emberGroup = new THREE.Group();
      for (let b = 0; b < 6; b++) {
        const arc = new THREE.Mesh(
          this.debrisTubeGeo,
          new THREE.MeshBasicMaterial({
            color: 0x62f7ff,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        const a = (b / 6) * Math.PI * 2;
        arc.position.set(Math.cos(a) * 1.1, 0.4 + (b % 2) * 0.5, Math.sin(a) * 1.1);
        arc.rotation.set((b % 2 === 0 ? 1 : -1) * 0.8, a, 0.35);
        arc.scale.set(0.7, 2.2, 0.7);
        emberGroup.add(arc);
      }
      emberGroup.visible = false;
      eg.add(emberGroup);

      // Dynamic flash PointLight capped at 1 active on GPU devices to reduce PBR shader overhead
      let flashLight: THREE.PointLight | null = null;
      if (enableShadows && i < 1) {
        flashLight = new THREE.PointLight(0xffaa54, 0, 58, 1.5);
        flashLight.position.set(0, 2.8, 0);
        eg.add(flashLight);
      }

      eg.visible = false;
      this.group.add(eg);

      this.explosions.push({
        active: false,
        weapon: 'napalm',
        x: 0, y: 0, z: 0,
        age: 0,
        duration: 1.45,
        scaleMax: 7.0,
        group: eg,
        coreBall,
        fireBall,
        shockDome,
        groundRing,
        flashLight,
        emberGroup,
      });
    }

    // Pre-allocate flying 3D debris fragment pool (110 spinning metal plates, tubes, shards)
    for (let i = 0; i < 110; i++) {
      const isTube = i % 3 === 0;
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe6642a,
        roughness: 0.48,
        metalness: 0.65,
      });
      const mesh = new THREE.Mesh(isTube ? this.debrisTubeGeo : this.debrisPlateGeo, mat);
      mesh.castShadow = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.debris.push({
        active: false,
        x: 0, y: -999, z: 0,
        vx: 0, vy: 0, vz: 0,
        rx: 0, ry: 0, rz: 0,
        vrx: 0, vry: 0, vrz: 0,
        life: 0,
        maxLife: 1,
        bounces: 0,
        mesh,
      });
    }

    // Tactical Nuclear Warhead lock-on laser beam & pulsing radioactive target reticle
    this.nukeLockLineGeo = new THREE.BufferGeometry();
    this.nukeLockLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(6), 3),
    );
    this.nukeLockLineMat = new THREE.LineBasicMaterial({
      color: 0xa3ff33,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.nukeLockLine = new THREE.Line(this.nukeLockLineGeo, this.nukeLockLineMat);
    this.nukeLockLine.frustumCulled = false;
    this.nukeLockLine.visible = false;
    this.group.add(this.nukeLockLine);

    this.nukeTargetRingMat = new THREE.MeshBasicMaterial({
      color: 0xb4ff22,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.nukeTargetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 1.0, 40),
      this.nukeTargetRingMat,
    );
    this.nukeTargetRing.rotation.x = -Math.PI / 2;
    this.nukeTargetRing.visible = false;
    this.group.add(this.nukeTargetRing);

    this.nukeTargetRingInner = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.42, 24),
      this.nukeTargetRingMat,
    );
    this.nukeTargetRingInner.rotation.x = -Math.PI / 2;
    this.nukeTargetRingInner.visible = false;
    this.group.add(this.nukeTargetRingInner);

    // Reusable towering Nuclear Mushroom Cloud visual group
    this.nukeCloudGroup = new THREE.Group();
    this.nukeCloudFlash = new THREE.Mesh(
      this.sphereGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfffce0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.nukeCloudGroup.add(this.nukeCloudFlash);

    this.nukeCloudStem = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 6.4, 34, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff8a2a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.nukeCloudStem.position.y = 17;
    this.nukeCloudGroup.add(this.nukeCloudStem);

    this.nukeCloudCap = new THREE.Mesh(
      new THREE.TorusGeometry(13.5, 6.8, 14, 28),
      new THREE.MeshBasicMaterial({
        color: 0xff5a12,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.nukeCloudCap.rotation.x = Math.PI / 2;
    this.nukeCloudCap.position.y = 32;
    this.nukeCloudGroup.add(this.nukeCloudCap);

    this.nukeCloudCapTop = new THREE.Mesh(
      this.sphereGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffe49e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.nukeCloudCapTop.position.y = 36;
    this.nukeCloudGroup.add(this.nukeCloudCapTop);

    this.nukeCloudRing = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0xffe8a8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.nukeCloudRing.rotation.x = -Math.PI / 2;
    this.nukeCloudRing.position.y = 0.8;
    this.nukeCloudGroup.add(this.nukeCloudRing);

    this.nukeCloudRing2 = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0xa6ff33,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.nukeCloudRing2.rotation.x = -Math.PI / 2;
    this.nukeCloudRing2.position.y = 1.6;
    this.nukeCloudGroup.add(this.nukeCloudRing2);

    this.nukeCloudGroup.visible = false;
    this.group.add(this.nukeCloudGroup);
  }

  public registerUnits(
    playerVehicle: VehicleState,
    playerRig: BuggyRig,
    rivals: { vehicle: VehicleState; rig: BuggyRig; profileId?: number }[],
  ): void {
    // Clear old crew meshes if regenerating terrain
    for (const u of this.units) {
      this.group.remove(u.crew[0].mesh);
      this.group.remove(u.crew[1].mesh);
    }
    this.units = [];
    this.killFeed = [];
    this.cratersCount = 0;
    this.teamScores = { alpha: 0, bravo: 0 };
    this.teamMomentum = { alpha: 0, bravo: 0 };
    this.lockdownCooldown = 0;
    this.winnerTeam = null;
    this.linkedEscortIds.clear();
    this.clearProjectiles();
    this.resetNukeState();
    this.resetDecodeProgress();

    // Reset all active pools
    for (const e of this.explosions) { e.active = false; e.group.visible = false; }
    for (const d of this.debris) { d.active = false; d.mesh.visible = false; }

    const entries = [
      { profile: COMBAT_PROFILES[0], vehicle: playerVehicle, rig: playerRig },
      ...rivals.map((rv, i) => ({
        profile:
          (rv.profileId !== undefined ? COMBAT_PROFILES.find((p) => p.id === rv.profileId) : undefined) ??
          COMBAT_PROFILES[i + 1] ??
          COMBAT_PROFILES[1],
        vehicle: rv.vehicle,
        rig: rv.rig,
      })),
    ];

    for (const entry of entries) {
      const driver = buildCrewMesh(entry.profile.liveryNum, entry.profile.tracerNum, 'driver', this.enableShadows);
      const gunner = buildCrewMesh(entry.profile.liveryNum, entry.profile.tracerNum, 'gunner', this.enableShadows);
      this.group.add(driver.mesh);
      this.group.add(gunner.mesh);

      this.units.push({
        profile: entry.profile,
        vehicle: entry.vehicle,
        rig: entry.rig,
        hp: 400,
        maxHp: 400,
        alive: true,
        respawnTimer: 0,
        parts: createInitialParts(),
        fireCooldown: 0.2,
        powerCooldown: entry.profile.id === 0 ? 0 : 2.5 + entry.profile.id * 0.9,
        superRocketCooldown: entry.profile.id === 0 ? 0 : 4.0 + entry.profile.id * 1.5,
        nukeUsed: false,
        muzzleFlashTimer: 0,
        barrelRecoil: 0,
        turretYaw: 0,
        turretPitch: 0,
        targetId: null,
        lastAttackerId: null,
        lastHitTimer: 0,
        smokeTimer: 0,
        damageFlash: 0,
        ejectCooldown: 0,
        crew: [driver, gunner],
        kills: 0,
        deaths: 0,
        captures: 0,
        aimPenaltyPct: 0,
        aimRecoveryDelay: 0,
        role: entry.profile.id === 0 ? 'roam' : entry.profile.id % 4 === 1 ? 'runner' : entry.profile.id % 4 === 2 ? 'cover' : 'roam',
        wantFirePower: false,
        wantFireSuper: false,
        weaponTier: 1,
        upgradeLevel: 0,
        moduleLevels: createInitialModuleLevels(),
        stationLevels: createInitialStationLevels(),
        domeSnapAnim: 0,
        tireSlowTimer: 0,
        rolloverRecoveryTimer: 0,
        gunnerBoostPct: 0,
        rocketBoostPct: 0,
        speedBoostPct: 0,
        gunsLevel: 0,
        wheelsLevel: 0,
        multishotLevel: 0,
        jumpLevel: 0,
        shieldLevel: 0,
        reloadLevel: 0,
        magnetLevel: 0,
        regenLevel: 0,
        empLevel: 0,
        critLevel: 0,
        blastLevel: 0,
        superTitanLevel: 0,
        superHyperLevel: 0,
        superRailLevel: 0,
        superNovaLevel: 0,
        empSlowTimer: 0,
        baseHealing: false,
        baseHealParticleTimer: 0,
        chargingStationType: null,
        chargingStationName: null,
        chargingStationId: null,
        chargingPct: 0,
        chargingTargetLevel: 0,
        chargingDurationSec: 0,
        chargingProgressSec: 0,
        lockTargetId: null,
        lockProgress: 0,
        lockStationary: false,
        lockQueuedWeapon: null,
        lastHitZone: null,
        lastHitZoneTimer: 0,
        wreckVelX: 0,
        wreckVelY: 0,
        wreckVelZ: 0,
        wreckRotVelX: 0,
        wreckRotVelY: 0,
        wreckRotVelZ: 0,
        wreckSmokeTimer: 0,
        powerRating: 100,
        momentumMult: 1,
        groupAllies: 0,
        groupEnemies: 0,
        groupAllyPower: 0,
        groupEnemyPower: 0,
        lockdownTimer: 0,
        lockdownCombo: 0,
        inSafeZone: false,
        garageSpot: null,
        garageProgress: 0,
        garageLevelsThisVisit: 0,
        garageCooldown: 0,
      });
    }
  }

  public addSupportUnit(
    profile: CombatProfile,
    vehicle: VehicleState,
    rig: BuggyRig,
  ): CombatUnit {
    const driver = buildCrewMesh(profile.liveryNum, profile.tracerNum, 'driver', this.enableShadows);
    const gunner = buildCrewMesh(profile.liveryNum, profile.tracerNum, 'gunner', this.enableShadows);
    this.group.add(driver.mesh);
    this.group.add(gunner.mesh);
    const unit: CombatUnit = {
      profile,
      vehicle,
      rig,
      hp: 400,
      maxHp: 400,
      alive: true,
      respawnTimer: 0,
      parts: createInitialParts(),
      fireCooldown: 0.2,
      powerCooldown: 1.5,
      superRocketCooldown: 6.0,
      nukeUsed: false,
      muzzleFlashTimer: 0,
      barrelRecoil: 0,
      turretYaw: 0,
      turretPitch: 0,
      targetId: null,
      lastAttackerId: null,
      lastHitTimer: 0,
      smokeTimer: 0,
      damageFlash: 0,
      ejectCooldown: 4.0,
      crew: [driver, gunner],
      kills: 0,
      deaths: 0,
      captures: 0,
      aimPenaltyPct: 0,
      aimRecoveryDelay: 0,
      role: 'cover',
      wantFirePower: false,
      wantFireSuper: false,
      weaponTier: 1,
      upgradeLevel: 0,
      moduleLevels: createInitialModuleLevels(),
      stationLevels: createInitialStationLevels(),
      domeSnapAnim: 0,
      tireSlowTimer: 0,
      rolloverRecoveryTimer: 0,
      gunnerBoostPct: 0,
      rocketBoostPct: 0,
      speedBoostPct: 0,
      gunsLevel: 0,
      wheelsLevel: 0,
      multishotLevel: 0,
      jumpLevel: 0,
      shieldLevel: 0,
      reloadLevel: 0,
      magnetLevel: 0,
      regenLevel: 0,
      empLevel: 0,
      critLevel: 0,
      blastLevel: 0,
      superTitanLevel: 0,
      superHyperLevel: 0,
      superRailLevel: 0,
      superNovaLevel: 0,
      empSlowTimer: 0,
      baseHealing: false,
      baseHealParticleTimer: 0,
      chargingStationType: null,
      chargingStationName: null,
      chargingStationId: null,
      chargingPct: 0,
      chargingTargetLevel: 0,
      chargingDurationSec: 0,
      chargingProgressSec: 0,
      lockTargetId: null,
      lockProgress: 0,
      lockStationary: false,
      lockQueuedWeapon: null,
      lastHitZone: null,
      lastHitZoneTimer: 0,
      wreckVelX: 0,
      wreckVelY: 0,
      wreckVelZ: 0,
      wreckRotVelX: 0,
      wreckRotVelY: 0,
      wreckRotVelZ: 0,
      wreckSmokeTimer: 0,
      powerRating: 100,
      momentumMult: 1,
      groupAllies: 0,
      groupEnemies: 0,
      groupAllyPower: 0,
      groupEnemyPower: 0,
      lockdownTimer: 0,
      lockdownCombo: 0,
      inSafeZone: false,
      garageSpot: null,
      garageProgress: 0,
      garageLevelsThisVisit: 0,
      garageCooldown: 0,
    };
    this.units.push(unit);
    return unit;
  }

  public registerStations(visuals: ArenaStationVisual[]): void {
    this.stations = visuals.map((v) => ({
      id: v.id,
      name: v.name,
      type: v.type,
      x: v.x,
      y: v.y,
      z: v.z,
      radius: v.radius,
      cooldown: 0,
      maxCooldown:
        v.type === 'heal'
          ? 14
          : v.type.startsWith('power_')
            ? 16
            : 18,
      owner: 'neutral',
      captureProgress: 0,
      contested: false,
      visual: v,
      turretLevel: v.type.startsWith('power_') || v.type === 'upgrade' ? 1 : 0,
      turretFireCooldown: 0.4 + Math.random() * 0.6,
      structureHp: computeStationMaxHp(v.type.startsWith('power_') || v.type === 'upgrade' ? 1 : 0),
      maxStructureHp: computeStationMaxHp(v.type.startsWith('power_') || v.type === 'upgrade' ? 1 : 0),
      siegeAllies: 0,
      siegeFlash: 0,
      shotsFired: 0,
      hitsLanded: 0,
      damageDealt: 0,
      damageTaken: 0,
      kills: 0,
      activeLocks: 0,
      lastTargetName: null,
      lastRangeBand: 'IDLE',
      threatLevel: 'green',
      decodedDisableTimer: 0,
      weaponHeat: 0,
      overheatTimer: 0,
      trackTargetId: null,
      trackSec: 0,
      repairDelay: 0,
      aiDecodeSec: 0,
      attackerHeat: new Map<number, number>(),
      aiDecodeTeam: null,
    }));
  }

  public registerCtfVisuals(visuals: CtfWorldVisuals): void {
    this.ctfVisuals = visuals;
    this.flagStates = { alpha: 'home', bravo: 'home' };
    this.flagCarriers = { alpha: null, bravo: null };
    this.flagPickupCooldowns = { alpha: 0, bravo: 0 };
  }

  private isUnitCarryingFlag(unitId: number): TeamId | null {
    if (this.flagStates.alpha === 'carried' && this.flagCarriers.alpha === unitId) return 'alpha';
    if (this.flagStates.bravo === 'carried' && this.flagCarriers.bravo === unitId) return 'bravo';
    return null;
  }

  private hasLineOfSight(
    terrain: TerrainData,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ): boolean {
    const steps = 10;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = x0 + (x1 - x0) * t;
      const sy = y0 + (y1 - y0) * t;
      const sz = z0 + (z1 - z0) * t;
      const ground = sampleTerrainHeight(terrain, sx, sz);
      if (sy < ground + 0.35) return false;
    }
    return true;
  }

  public getCtfSnapshot(terrain: TerrainData): CtfSnapshot {
    const buildField = (side: TeamId) => {
      const pad = side === 'alpha' ? terrain.ctfArena.alphaFieldFlag : terrain.ctfArena.bravoFieldFlag;
      const cId = this.flagStates[side] === 'carried' ? this.flagCarriers[side] : null;
      const carrier = cId !== null ? this.units[cId] : null;
      const aliveCarrier = carrier && carrier.alive ? carrier : null;
      return {
        side,
        state: aliveCarrier ? 'carried' as const : 'home' as const,
        carrierId: aliveCarrier ? aliveCarrier.profile.id : null,
        carrierName: aliveCarrier ? aliveCarrier.profile.name : null,
        carrierTeam: aliveCarrier ? aliveCarrier.profile.team : null,
        padX: pad.x,
        padY: pad.y,
        padZ: pad.z,
        x: aliveCarrier ? aliveCarrier.vehicle.posX : pad.x,
        z: aliveCarrier ? aliveCarrier.vehicle.posZ : pad.z,
      };
    };

    const alphaFieldFlag = buildField('alpha');
    const bravoFieldFlag = buildField('bravo');
    const primary =
      bravoFieldFlag.state === 'carried'
        ? bravoFieldFlag
        : alphaFieldFlag.state === 'carried'
          ? alphaFieldFlag
          : bravoFieldFlag;

    return {
      flagState: alphaFieldFlag.state === 'carried' || bravoFieldFlag.state === 'carried' ? 'carried' : 'center',
      carrierId: primary.carrierId,
      carrierName: primary.carrierName,
      carrierTeam: primary.carrierTeam,
      flagX: primary.x,
      flagZ: primary.z,
      alphaFieldFlag,
      bravoFieldFlag,
      alphaBase: {
        x: terrain.ctfArena.alphaBar.x,
        y: terrain.ctfArena.alphaBar.y,
        z: terrain.ctfArena.alphaBar.z,
        width: terrain.ctfArena.alphaBar.width,
        depth: terrain.ctfArena.alphaBar.depth,
        flagX: terrain.ctfArena.alphaBar.flagX,
        flagZ: terrain.ctfArena.alphaBar.flagZ,
        radius: terrain.ctfArena.alphaBar.radius,
      },
      bravoBase: {
        x: terrain.ctfArena.bravoBar.x,
        y: terrain.ctfArena.bravoBar.y,
        z: terrain.ctfArena.bravoBar.z,
        width: terrain.ctfArena.bravoBar.width,
        depth: terrain.ctfArena.bravoBar.depth,
        flagX: terrain.ctfArena.bravoBar.flagX,
        flagZ: terrain.ctfArena.bravoBar.flagZ,
        radius: terrain.ctfArena.bravoBar.radius,
      },
      centerX: terrain.ctfArena.centerPedestal.x,
      centerZ: terrain.ctfArena.centerPedestal.z,
    };
  }

  /** Removes every shot in flight. `isNuke` must be cleared or a pooled rocket would detonate as a nuke later. */
  private clearProjectiles(): void {
    for (const t of this.tracers) {
      t.active = false;
      t.mesh.visible = false;
      t.shadowMesh.visible = false;
    }
    for (const r of this.rockets) {
      r.active = false;
      r.isNuke = false;
      r.mesh.visible = false;
      r.mesh.scale.setScalar(1);
      r.shadowMesh.visible = false;
    }
    this.targetCache.clear();
    this.magnifierCache.clear();
  }

  private resetNukeState(): void {
    this.nukePhase = 'ready';
    this.nukeTargetStationId = null;
    this.nukeLockSec = 0;
    this.nukeTickAccum = 0;
    this.nukeFlashTimer = 0;
    this.nukeLockLine.visible = false;
    this.nukeTargetRing.visible = false;
    this.nukeTargetRingInner.visible = false;
    this.nukeCloudActive = false;
    this.nukeCloudGroup.visible = false;
  }

  /** Adds team points and ends the match at the target score, whatever the points were for. */
  private awardPoints(team: TeamId, points: number): void {
    if (this.winnerTeam) return;
    const gain =
      points >= FLAG_CAPTURE_POINTS ? MOMENTUM_GAIN.flag : points >= 2 ? MOMENTUM_GAIN.station : MOMENTUM_GAIN.kill;
    this.addMomentum(team, gain);
    this.teamScores[team] = Math.min(TEAM_TARGET_SCORE, this.teamScores[team] + points);
    if (this.teamScores[team] >= TEAM_TARGET_SCORE) {
      this.winnerTeam = team;
      this.statusBanner = team === 'alpha' ? 'TEAM AIM WINS (100 PTS)!' : 'TEAM FAME WINS (100 PTS)!';
      this.statusBannerTimer = 9.0;
    }
  }

  private stationShotRotor = 0;
  private safeZoneTest: ((x: number, y: number, z: number) => boolean) | null = null;
  private garageInfo: HealingGarageInfo | null = null;
  /** Skill the player wants from garage parking spots: a station type, or auto (weakest first) */
  public playerGaragePick: StationType | 'auto' = 'auto';
  /** Simple drive mode: no guns, rockets or station turrets */
  public weaponsDisabled = false;
  /** Free-drive mode: no weapons, turrets, stations, flags or garage upgrades. */
  public driveMode = false;

  public setDriveMode(on: boolean): void {
    this.driveMode = on;
    this.weaponsDisabled = on;
    for (const u of this.units) u.rig.turretYawPivot.visible = !on;
    const cv = this.ctfVisuals;
    if (cv) {
      for (const g of [cv.alphaBarGroup, cv.bravoBarGroup, cv.alphaFieldPad, cv.bravoFieldPad]) g.visible = !on;
      for (const f of [cv.alphaFlag, cv.bravoFlag, cv.alphaFieldFlag, cv.bravoFieldFlag]) f.group.visible = !on;
      cv.alphaFieldHalo.visible = !on;
      cv.bravoFieldHalo.visible = !on;
    }
  }

  public setSafeZoneTest(fn: ((x: number, y: number, z: number) => boolean) | null): void {
    this.safeZoneTest = fn;
  }

  public setGarageInfo(g: HealingGarageInfo | null): void {
    this.garageInfo = g;
    for (const u of this.units) {
      u.garageSpot = null;
      u.garageProgress = 0;
      u.garageLevelsThisVisit = 0;
    }
  }

  public getGarageSpotCount(): number {
    return this.garageInfo?.parkingSpots?.length ?? 0;
  }

  /** Who holds each parking spot (unit id or null), for the AI and the HUD. */
  public getGarageSpotHolders(): Array<number | null> {
    const spots = this.garageInfo?.parkingSpots ?? [];
    return spots.map((_, i) => this.units.find((u) => u.alive && u.garageSpot === i)?.profile.id ?? null);
  }

  /**
   * Garage parking spots. A buggy that stops in a free spot on the deck gets one skill level
   * every few seconds, up to GARAGE_LEVELS_PER_VISIT, then that buggy rests for a cooldown
   * before spots will upgrade it again. The skill is the player's pick, or for "auto" (and for
   * every bot) a random choice among the weakest skills. Anyone on the deck is also repaired.
   */
  private stepGarageParking(dt: number): void {
    const g = this.garageInfo;
    const spots = g?.parkingSpots ?? [];
    for (const u of this.units) {
      if (u.garageCooldown > 0) u.garageCooldown = Math.max(0, u.garageCooldown - dt);
      if (!u.alive || !g) {
        u.garageSpot = null;
        continue;
      }
      const onDeck = u.inSafeZone && Math.abs(u.vehicle.posY - g.deckY) < 4 && u.vehicle.posZ >= g.bayStartZ && u.vehicle.posZ <= g.terraceEndZ;
      if (onDeck && u.profile.id !== 0) {
        // The engine repairs the player on the deck; bots are repaired here
        if (u.hp < u.maxHp) {
          u.hp = Math.min(u.maxHp, u.hp + 60 * dt);
          u.parts.hull = Math.round((u.hp / u.maxHp) * 100);
        }
        for (const k of ['engine', 'turret', 'hood', 'wheels', 'leftSide', 'rightSide'] as const) {
          u.parts[k] = Math.min(100, u.parts[k] + 40 * dt);
        }
      }
      if (!onDeck) {
        if (u.garageSpot !== null) {
          // Leaving ends the visit
          u.garageSpot = null;
          if (u.garageLevelsThisVisit > 0) u.garageCooldown = GARAGE_COOLDOWN_SEC;
          u.garageLevelsThisVisit = 0;
        }
        u.garageProgress = 0;
        continue;
      }
      let spotIdx: number | null = null;
      for (let i = 0; i < spots.length; i++) {
        if (Math.hypot(u.vehicle.posX - spots[i].x, u.vehicle.posZ - spots[i].z) < 3.4) {
          spotIdx = i;
          break;
        }
      }
      const taken = spotIdx !== null && this.units.some((o) => o !== u && o.alive && o.garageSpot === spotIdx);
      if (spotIdx === null || taken || u.vehicle.speedAbs > 2.6) {
        if (u.garageSpot !== null && u.garageSpot !== spotIdx) u.garageProgress = 0;
        u.garageSpot = spotIdx !== null && !taken ? spotIdx : null;
        continue;
      }
      u.garageSpot = spotIdx;
      if (u.garageCooldown > 0 || u.garageLevelsThisVisit >= GARAGE_LEVELS_PER_VISIT) continue;
      u.garageProgress += dt;
      if (u.garageProgress < GARAGE_SECONDS_PER_LEVEL) continue;
      u.garageProgress = 0;
      const pick = u.profile.id === 0 ? this.playerGaragePick : 'auto';
      const key = chooseGarageSkill(u.stationLevels as unknown as Record<string, number>, pick);
      if (!key) {
        u.garageLevelsThisVisit = GARAGE_LEVELS_PER_VISIT;
        continue;
      }
      const lvKey = key as keyof typeof u.stationLevels;
      const next = Math.min(MAX_STATION_LEVEL, (u.stationLevels[lvKey] ?? 0) + 1);
      u.stationLevels[lvKey] = next;
      const res = this.applyStationUpgradeLevel(u, lvKey, next);
      u.garageLevelsThisVisit++;
      if (u.garageLevelsThisVisit >= GARAGE_LEVELS_PER_VISIT) u.garageCooldown = GARAGE_COOLDOWN_SEC;
      if (u.profile.id === 0) {
        this.statusBanner = `GARAGE SPOT ${spotIdx + 1} · ${res.label}`;
        this.statusBannerTimer = 2.4;
      }
    }
  }

  public getPlayerGarageState(): {
    inSafeZone: boolean;
    onDeck: boolean;
    spot: number | null;
    progressPct: number;
    levelsThisVisit: number;
    maxPerVisit: number;
    cooldownSec: number;
    pick: StationType | 'auto';
    nextSkill: StationType | null;
    spotsFree: number;
    spotsTotal: number;
  } {
    const u = this.units[0];
    const holders = this.getGarageSpotHolders();
    return {
      inSafeZone: Boolean(u?.inSafeZone),
      onDeck: Boolean(u?.inSafeZone && this.garageInfo && Math.abs(u.vehicle.posY - this.garageInfo.deckY) < 4),
      spot: u?.garageSpot ?? null,
      progressPct: Math.round(((u?.garageProgress ?? 0) / GARAGE_SECONDS_PER_LEVEL) * 100),
      levelsThisVisit: u?.garageLevelsThisVisit ?? 0,
      maxPerVisit: GARAGE_LEVELS_PER_VISIT,
      cooldownSec: Math.ceil(u?.garageCooldown ?? 0),
      pick: this.playerGaragePick,
      nextSkill: u ? chooseGarageSkill(u.stationLevels as unknown as Record<string, number>, this.playerGaragePick, () => 0) : null,
      spotsFree: holders.filter((h) => h === null).length,
      spotsTotal: holders.length,
    };
  }
  public teamMomentum: Record<TeamId, number> = { alpha: 0, bravo: 0 };
  private lockdownCooldown = 0;

  private addMomentum(team: TeamId, amount: number): void {
    this.teamMomentum[team] = Math.min(MOMENTUM_MAX, this.teamMomentum[team] + amount);
  }

  /**
   * Teammate lockdown: allied bots near the player stop, brace and fight at 3x damage and 3x
   * systems (incoming damage cut to a third, triple regeneration) for a few seconds. Locked
   * teammates close together stack the group combo, and the player joins the combo while in
   * Full Stop Lock beside them.
   */
  public triggerTeamLockdown(): { locked: number; cooldown: number } {
    const player = this.units[0];
    if (!player || this.lockdownCooldown > 0) return { locked: 0, cooldown: this.lockdownCooldown };
    let locked = 0;
    for (const u of this.units) {
      if (u.profile.id === 0 || !u.alive || u.profile.team !== player.profile.team) continue;
      const d = Math.hypot(u.vehicle.posX - player.vehicle.posX, u.vehicle.posZ - player.vehicle.posZ);
      if (d > LOCKDOWN_RADIUS) continue;
      u.lockdownTimer = LOCKDOWN_DURATION;
      locked++;
    }
    if (locked > 0) {
      this.lockdownCooldown = LOCKDOWN_COOLDOWN;
      this.statusBanner = `SQUAD LOCKDOWN · ${locked} LOCKED · 3x DAMAGE & SYSTEMS`;
      this.statusBannerTimer = 2.8;
    } else {
      this.statusBanner = `LOCKDOWN · NO TEAMMATES WITHIN ${LOCKDOWN_RADIUS} M`;
      this.statusBannerTimer = 2.2;
    }
    return { locked, cooldown: this.lockdownCooldown };
  }

  public getLockdownCooldown(): number {
    return this.lockdownCooldown;
  }

  /** Power ratings, group odds, momentum decay, lockdown timers and combo, once per tick. */
  private updateBattleMomentum(dt: number): void {
    this.teamMomentum.alpha = Math.max(0, this.teamMomentum.alpha - MOMENTUM_DECAY_PER_SEC * dt);
    this.teamMomentum.bravo = Math.max(0, this.teamMomentum.bravo - MOMENTUM_DECAY_PER_SEC * dt);
    this.lockdownCooldown = Math.max(0, this.lockdownCooldown - dt);
    const units = this.units;
    for (const u of units) {
      u.powerRating = u.alive ? computePowerBreakdown(u as unknown as PowerInputs).rating : 0;
      if (u.lockdownTimer > 0) {
        u.lockdownTimer = u.alive ? Math.max(0, u.lockdownTimer - dt) : 0;
      }
    }
    const r2 = ENGAGEMENT_RADIUS * ENGAGEMENT_RADIUS;
    const c2 = LOCKDOWN_COMBO_RADIUS * LOCKDOWN_COMBO_RADIUS;
    const playerLocked = this.playerFullStopLock;
    const isLocked = (o: CombatUnit) => o.lockdownTimer > 0 || (o.profile.id === 0 && playerLocked);
    for (const u of units) {
      if (!u.alive) {
        u.momentumMult = 1;
        u.groupAllies = 0;
        u.groupEnemies = 0;
        u.groupAllyPower = 0;
        u.groupEnemyPower = 0;
        u.lockdownCombo = 0;
        continue;
      }
      let ap = 0;
      let ep = 0;
      let an = 0;
      let en = 0;
      let combo = 0;
      const uLocked = isLocked(u);
      for (const o of units) {
        if (!o.alive) continue;
        const dx = o.vehicle.posX - u.vehicle.posX;
        const dz = o.vehicle.posZ - u.vehicle.posZ;
        const d2 = dx * dx + dz * dz;
        if (o.profile.team === u.profile.team) {
          if (d2 <= r2) {
            ap += o.powerRating;
            an++;
          }
          if (o !== u && uLocked && d2 <= c2 && isLocked(o)) combo++;
        } else if (d2 <= r2) {
          ep += o.powerRating;
          en++;
        }
      }
      u.groupAllies = an;
      u.groupEnemies = en;
      u.groupAllyPower = ap;
      u.groupEnemyPower = ep;
      u.momentumMult = groupMomentumMultiplier(ap, ep);
      u.lockdownCombo = uLocked ? combo : 0;
      // Lockdown triples systems: regeneration runs at three times a strong base rate
      if (u.lockdownTimer > 0 && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + (4 + u.regenLevel * 1.6) * (LOCKDOWN_POWER_MULT - 1) * dt);
        u.parts.hull = Math.round((u.hp / u.maxHp) * 100);
      }
    }
  }

  /** Outgoing damage multiplier from group odds, team momentum and the lockdown combo. */
  public getAttackMultiplier(u: CombatUnit): number {
    const combo = lockdownComboMultiplier(u.lockdownCombo);
    const lock = u.lockdownTimer > 0 ? LOCKDOWN_POWER_MULT * combo : u.lockdownCombo > 0 ? combo : 1;
    return u.momentumMult * teamMomentumBonus(this.teamMomentum[u.profile.team]) * lock;
  }

  public getLockdownCooldownMax(): number {
    return LOCKDOWN_COOLDOWN;
  }


  /** Everything worth knowing about one station, for the gunner sight's station readout. */
  public getStationFullStats(stationId: number, fromX: number, fromZ: number): Omit<GunnerStationStats, 'screenX' | 'screenY'> | null {
    const st = this.stations.find((s) => s.id === stationId);
    if (!st) return null;
    const weapon = getStationWeapon(st.type);
    const lv = Math.max(1, st.turretLevel);
    return {
      id: st.id,
      name: st.name,
      type: st.type,
      owner: st.owner,
      rangeM: Math.round(Math.hypot(st.x - fromX, st.z - fromZ)),
      structureHp: Math.round(st.structureHp),
      maxStructureHp: Math.round(st.maxStructureHp),
      turretLevel: st.turretLevel,
      turretCount: Math.min(st.visual?.defenseTurrets.length ?? 10, st.turretLevel),
      weaponName: weapon.label,
      weaponRangeM: Math.round(getStationWeaponRange(st.type, lv)),
      damagePerShot: Math.round(weapon.damage * getStationPowerScale(lv)),
      shotsPerVolley: weapon.projectiles * getStationTargetCount(lv),
      heatPct: Math.round(st.weaponHeat * 100),
      overheated: st.overheatTimer > 0,
      threat: st.threatLevel,
      shotsFired: st.shotsFired,
      hitsLanded: st.hitsLanded,
      accuracyPct: st.shotsFired > 0 ? Math.round((st.hitsLanded / st.shotsFired) * 100) : 0,
      damageDealt: Math.round(st.damageDealt),
      damageTaken: Math.round(st.damageTaken),
      kills: st.kills,
      activeLocks: st.activeLocks,
      lastTarget: st.lastTargetName,
      captureProgress: Math.round(st.captureProgress * 100),
      contested: st.contested,
      siegeAllies: st.siegeAllies,
      decodeDisabledSec: Math.ceil(st.decodedDisableTimer),
      cooldownPct: st.maxCooldown > 0 ? Math.round((st.cooldown / st.maxCooldown) * 100) : 0,
      shieldedSolo: false,
      bonusSummary: STATION_BONUS_SUMMARY[st.type] ?? '',
    };
  }

  /** Station positions for the gunner sight to test against. */
  public getStationCenters(): Array<{ id: number; x: number; y: number; z: number; radius: number }> {
    return this.stations.map((s) => ({ id: s.id, x: s.x, y: s.y, z: s.z, radius: s.radius }));
  }


  /**
   * Applies one station level to a buggy (the stat, its module art and the readout label).
   * Shared by station charging and the garage's automatic parking-spot upgrades.
   */
  private applyStationUpgradeLevel(
    unit: CombatUnit,
    stKey: StationType,
    nextLevel: number,
  ): { label: string; pR: number; pG: number; pB: number; upgradedPart: string; partTier: number } {
    let label = '';
    let pR = 0.2, pG = 0.85, pB = 1.0;
    let upgradedPart = '';
    let partTier = nextLevel;

            if (stKey === 'power_proximity') {
              unit.gunnerBoostPct = nextLevel * 4;
              unit.moduleLevels.gunner = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.gunner + 1, nextLevel));
              partTier = unit.moduleLevels.gunner;
              upgradedPart = 'GUNNER MODULE';
              label = `PROXIMITY LV ${nextLevel}/10 (+${unit.gunnerBoostPct}%)`;
              pR = 0.15; pG = 0.86; pB = 1.0;
            } else if (stKey === 'power_rocket') {
              unit.rocketBoostPct = nextLevel * 4;
              unit.moduleLevels.front = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.front + 1, nextLevel));
              partTier = unit.moduleLevels.front;
              upgradedPart = 'FRONT NOSE';
              label = `ROCKETS LV ${nextLevel}/10 (+${unit.rocketBoostPct}%)`;
              pR = 1.0; pG = 0.36; pB = 0.14;
            } else if (stKey === 'power_speed') {
              unit.speedBoostPct = nextLevel * 4;
              unit.moduleLevels.sides = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.sides + 1, nextLevel));
              partTier = unit.moduleLevels.sides;
              upgradedPart = 'SIDE PODS';
              label = `SPEED LV ${nextLevel}/10 (+${unit.speedBoostPct}%)`;
              pR = 0.78; pG = 1.0; pB = 0.2;
            } else if (stKey === 'power_guns') {
              unit.gunsLevel = nextLevel;
              unit.moduleLevels.front = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.front + 1, nextLevel));
              partTier = unit.gunsLevel;
              upgradedPart = 'GUN ARRAY';
              label = `GUNS LV ${nextLevel}/10 (+${nextLevel * 14}% CAL)`;
              pR = 1.0; pG = 0.22; pB = 0.44;
            } else if (stKey === 'power_wheels') {
              unit.wheelsLevel = nextLevel;
              unit.moduleLevels.sides = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.sides + 1, nextLevel));
              partTier = unit.wheelsLevel;
              upgradedPart = 'WHEEL SYSTEM';
              label = `WHEELS LV ${nextLevel}/10 (+${Math.round(nextLevel * 7.5)}% GRIP)`;
              pR = 0.08; pG = 0.94; pB = 0.82;
            } else if (stKey === 'power_multishot') {
              unit.multishotLevel = nextLevel;
              unit.moduleLevels.gunner = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.gunner + 1, nextLevel));
              partTier = unit.multishotLevel;
              upgradedPart = 'SALVO SPLITTER';
              const shotCnt = 1 + Math.min(4, Math.floor((nextLevel + 1) / 2));
              label = `MULTISHOT LV ${nextLevel}/10 (×${shotCnt} SHOTS)`;
              pR = 0.85; pG = 0.28; pB = 0.95;
            } else if (stKey === 'power_jump') {
              unit.jumpLevel = nextLevel;
              unit.moduleLevels.back = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.back + 1, nextLevel));
              partTier = unit.jumpLevel;
              upgradedPart = 'JUMP THRUSTERS';
              label = `JUMP LV ${nextLevel}/10 (+${Math.round(nextLevel * 14.5)}% THRUST)`;
              pR = 0.22; pG = 0.78; pB = 1.0;
            } else if (stKey === 'power_shield') {
              unit.shieldLevel = nextLevel;
              unit.moduleLevels.top = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.top + 1, nextLevel));
              partTier = unit.shieldLevel;
              upgradedPart = 'SHIELD ARRAY';
              label = `SHIELD LV ${nextLevel}/10 (-${Math.round(nextLevel * 4.5)}% DMG)`;
              pR = 0.3; pG = 0.62; pB = 1.0;
            } else if (stKey === 'power_reload') {
              unit.reloadLevel = nextLevel;
              unit.moduleLevels.gunner = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.gunner + 1, nextLevel));
              partTier = unit.reloadLevel;
              upgradedPart = 'OVERCLOCK BAY';
              label = `OVERCLOCK LV ${nextLevel}/10 (+${nextLevel * 8}% CD)`;
              pR = 1.0; pG = 0.55; pB = 0.14;
            } else if (stKey === 'power_magnet') {
              unit.magnetLevel = nextLevel;
              unit.moduleLevels.front = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.front + 1, nextLevel));
              partTier = unit.magnetLevel;
              upgradedPart = 'MAGNET CORE';
              label = `MAGNET LV ${nextLevel}/10 (+${nextLevel * 12}% HOMING)`;
              pR = 0.68; pG = 0.35; pB = 1.0;
            } else if (stKey === 'power_regen') {
              unit.regenLevel = nextLevel;
              unit.moduleLevels.back = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.back + 1, nextLevel));
              partTier = unit.regenLevel;
              upgradedPart = 'NANO REPAIR';
              label = `REGEN LV ${nextLevel}/10 (+${(nextLevel * 1.6).toFixed(1)} HP/S)`;
              pR = 0.2; pG = 0.96; pB = 0.52;
            } else if (stKey === 'power_emp') {
              unit.empLevel = nextLevel;
              unit.moduleLevels.gunner = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.gunner + 1, nextLevel));
              partTier = unit.empLevel;
              upgradedPart = 'EMP COIL';
              label = `EMP LV ${nextLevel}/10 (+${nextLevel * 4}% DISRUPT)`;
              pR = 0.5; pG = 0.55; pB = 0.98;
            } else if (stKey === 'power_crit') {
              unit.critLevel = nextLevel;
              unit.moduleLevels.top = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.top + 1, nextLevel));
              partTier = unit.critLevel;
              upgradedPart = 'OPTICS BAY';
              label = `OPTICS LV ${nextLevel}/10 (+${nextLevel * 6}% CRIT)`;
              pR = 1.0; pG = 0.94; pB = 0.52;
            } else if (stKey === 'power_blast') {
              unit.blastLevel = nextLevel;
              unit.moduleLevels.front = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.front + 1, nextLevel));
              partTier = unit.blastLevel;
              upgradedPart = 'BLAST CORE';
              label = `BLAST LV ${nextLevel}/10 (+${nextLevel * 10}% RAD)`;
              pR = 0.98; pG = 0.44; pB = 0.42;
            } else if (stKey === 'power_super_titan') {
              unit.superTitanLevel = nextLevel;
              unit.maxHp = 400 + nextLevel * 45;
              unit.hp = Math.min(unit.maxHp, unit.hp + 45);
              unit.parts.hull = Math.round((unit.hp / unit.maxHp) * 100);
              unit.moduleLevels.top = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.top + 1, nextLevel));
              partTier = nextLevel;
              upgradedPart = 'SUPER TITAN CORE';
              label = `TITAN LV ${nextLevel}/10 (+${nextLevel * 45} HP / -${Math.round(nextLevel * 3.5)}% DMG)`;
              pR = 1.0; pG = 0.92; pB = 0.64;
            } else if (stKey === 'power_super_hyper') {
              unit.superHyperLevel = nextLevel;
              unit.moduleLevels.sides = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.sides + 1, nextLevel));
              unit.moduleLevels.back = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.back + 1, nextLevel));
              partTier = nextLevel;
              upgradedPart = 'SUPER HYPER DRIVE';
              label = `HYPER LV ${nextLevel}/10 (+${nextLevel * 8}% SPD / +${nextLevel * 20}% JMP)`;
              pR = 0.0; pG = 1.0; pB = 0.88;
            } else if (stKey === 'power_super_rail') {
              unit.superRailLevel = nextLevel;
              unit.moduleLevels.gunner = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.gunner + 1, nextLevel));
              partTier = nextLevel;
              upgradedPart = 'SUPER RAIL CANNON';
              label = `RAIL LV ${nextLevel}/10 (+${nextLevel * 18}% DMG)`;
              pR = 1.0; pG = 0.16; pB = 0.83;
            } else if (stKey === 'power_super_nova') {
              unit.superNovaLevel = nextLevel;
              unit.moduleLevels.front = Math.min(MAX_STATION_LEVEL, Math.max(unit.moduleLevels.front + 1, nextLevel));
              partTier = nextLevel;
              upgradedPart = 'SUPER NOVA REACTOR';
              label = `NOVA LV ${nextLevel}/10 (+${nextLevel * 18}% RKT / +${nextLevel * 12}% RAD)`;
              pR = 1.0; pG = 0.68; pB = 0.0;
            } else {
              // Armory advances weapon tier & progressively upgrades Rear Shell & Canopy Top modules (1..10)
              unit.weaponTier = Math.min(3, 1 + Math.floor(nextLevel / 3));
              unit.powerCooldown = 0;
              if (unit.moduleLevels.back <= unit.moduleLevels.top) {
                unit.moduleLevels.back = Math.min(MAX_STATION_LEVEL, unit.moduleLevels.back + 1);
                partTier = unit.moduleLevels.back;
                upgradedPart = 'REAR SHELL';
              } else {
                unit.moduleLevels.top = Math.min(MAX_STATION_LEVEL, unit.moduleLevels.top + 1);
                partTier = unit.moduleLevels.top;
                upgradedPart = 'CANOPY TOP';
              }
              label = `ARMORY LV ${nextLevel}/10 · MK ${unit.weaponTier === 3 ? 'III' : unit.weaponTier === 2 ? 'II' : 'I'}`;
              pR = 1.0; pG = 0.78; pB = 0.2;
            }
    return { label, pR, pG, pB, upgradedPart, partTier };
  }

  /** Shows a banner unless it would hide the match result. */
  private announce(text: string, seconds: number): void {
    if (this.winnerTeam) return;
    this.statusBanner = text;
    this.statusBannerTimer = seconds;
  }

  /** Team behind a projectile; defense stations use owner ids of -100 and below. */
  private getOwnerTeam(ownerId: number): TeamId | null {
    if (ownerId >= 0) return this.units[ownerId]?.profile.team ?? null;
    const owner = this.stations[-100 - ownerId]?.owner;
    return owner && owner !== 'neutral' ? owner : null;
  }

  public resetMatch(respawnAll: (unit: CombatUnit) => void): void {
    this.teamScores = { alpha: 0, bravo: 0 };
    this.teamMomentum = { alpha: 0, bravo: 0 };
    this.lockdownCooldown = 0;
    this.winnerTeam = null;
    this.linkedEscortIds.clear();
    this.clearProjectiles();
    this.resetDecodeProgress();
    this.registerStations(this.stations.flatMap((st) => (st.visual ? [st.visual] : [])));
    this.flagStates = { alpha: 'home', bravo: 'home' };
    this.flagCarriers = { alpha: null, bravo: null };
    this.flagPickupCooldowns = { alpha: 0, bravo: 0 };
    this.statusBanner = 'NEW 6v6 CTF MATCH — FIRST TEAM TO 100 PTS WINS!';
    this.statusBannerTimer = 3.2;
    this.circleLockActive = false;
    for (const u of this.units) {
      u.kills = 0;
      u.deaths = 0;
      u.captures = 0;
      u.aimPenaltyPct = 0;
      u.aimRecoveryDelay = 0;
      u.gunnerBoostPct = 0;
      u.rocketBoostPct = 0;
      u.speedBoostPct = 0;
      u.gunsLevel = 0;
      u.wheelsLevel = 0;
      u.multishotLevel = 0;
      u.jumpLevel = 0;
      u.shieldLevel = 0;
      u.reloadLevel = 0;
      u.magnetLevel = 0;
      u.regenLevel = 0;
      u.empLevel = 0;
      u.critLevel = 0;
      u.blastLevel = 0;
      u.superTitanLevel = 0;
      u.superHyperLevel = 0;
      u.superRailLevel = 0;
      u.superNovaLevel = 0;
      u.maxHp = 400;
      u.empSlowTimer = 0;
      u.baseHealing = false;
      u.baseHealParticleTimer = 0;
      u.siegeStationId = null;
      u.powerCooldown = u.profile.id === 0 ? 0 : 2.5;
      u.superRocketCooldown = u.profile.id === 0 ? 0 : 4.0;
      u.nukeUsed = false;
      if (u.profile.id === 0) {
        this.resetNukeState();
      }
      u.weaponTier = 1;
      u.upgradeLevel = 0;
      u.moduleLevels = createInitialModuleLevels();
      u.stationLevels = createInitialStationLevels();
      u.domeSnapAnim = 0;
      u.chargingStationType = null;
      u.chargingStationName = null;
      u.chargingStationId = null;
      u.chargingPct = 0;
      u.chargingTargetLevel = 0;
      u.chargingDurationSec = 0;
      u.chargingProgressSec = 0;
      if (u.profile.id === 0) this.lastPlayerPowerUp = null;
      this.resetUnitVisuals(u);
      respawnAll(u);
    }
  }

  public getPlayerAimStats(): AimAccuracyStats {
    const p = this.units[0];
    if (!p) {
      return {
        accuracyPct: 100,
        stationary: true,
        speedPenaltyPct: 0,
        airPenaltyPct: 0,
        damagePenaltyPct: 0,
        hitPenaltyPct: 0,
        boostPct: 0,
      };
    }
    return computeEffectiveAimAccuracy(p);
  }

  public isPlayerLockedByEnemy(): boolean {
    for (let i = 1; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive || u.profile.team === 'alpha') continue;
      if (u.lockTargetId === 0 && u.lockProgress > 0.25) return true;
    }
    return false;
  }

  public hasIncomingRocketOnPlayer(): boolean {
    for (let i = 0; i < this.rockets.length; i++) {
      const r = this.rockets[i];
      if (!r.active) continue;
      const owner = this.units[r.ownerId];
      if (!owner || owner.profile.team === 'alpha') continue;
      if (r.targetId === 0) return true;
    }
    return false;
  }

  public getScoreboard(
    aiMeta?: Map<number, { role: TeamRole; aiMode: ScoreboardEntry['aiMode'] }>,
  ): ScoreboardEntry[] {
    return this.units
      .map((u) => {
        const meta = aiMeta?.get(u.profile.id);
        const carryingFlag = this.isUnitCarryingFlag(u.profile.id) !== null;
        const aim = computeEffectiveAimAccuracy(u);
        const role: TeamRole = u.profile.id === 0 ? (carryingFlag ? 'runner' : u.role) : (meta?.role ?? u.role);
        return {
          id: u.profile.id,
          name: u.profile.name,
          team: u.profile.team,
          colorHex: u.profile.colorHex,
          role,
          aiMode: u.profile.id === 0 ? 'player' : (meta?.aiMode ?? 'hunt'),
          kills: u.kills,
          deaths: u.deaths,
          captures: u.captures,
          points: u.kills * KILL_POINTS + u.captures * FLAG_CAPTURE_POINTS,
          aimPct: aim.accuracyPct,
          aimPenaltyPct: Math.round(u.aimPenaltyPct),
          alive: u.alive,
          isPlayer: u.profile.id === 0,
          carryingFlag,
          upgradeLevel: u.upgradeLevel,
        };
      })
      .sort((a, b) => b.points - a.points || b.captures - a.captures || b.kills - a.kills);
  }

  public getStationSnapshots(): StationSnapshot[] {
    return this.stations.map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      x: s.x,
      z: s.z,
      radius: s.radius,
      ready: s.cooldown <= 0,
      cooldownPct: Math.max(0, Math.min(1, s.cooldown / s.maxCooldown)),
      owner: s.owner,
      captureProgress: s.captureProgress,
      contested: s.contested,
      turretLevel: s.turretLevel,
      structureHp: Math.round(s.structureHp),
      maxStructureHp: Math.round(s.maxStructureHp),
      siegeAllies: s.siegeAllies,
      shieldedSolo: s.owner !== 'neutral' && s.siegeAllies < 2,
      threatLevel: s.threatLevel,
      decodedCooldownSec: Math.ceil(s.decodedDisableTimer),
    }));
  }

  public setWheelMode(mode: WheelActionMode): void {
    this.playerWheelMode = mode;
    if (mode !== 'decode') {
      this.resetDecodeProgress();
    }
  }

  public getWheelMode(): WheelActionMode {
    return this.playerWheelMode;
  }

  private resetDecodeProgress(): void {
    this.decodeActive = false;
    this.decodeDouble = false;
    this.decodeStationId = null;
    this.decodeTargetStationId = null;
    this.decodeProgressSec = 0;
    this.decodeDurationSec = 0;
    this.decodePct = 0;
    this.decodeTargetName = null;
    this.decodeTargetOwner = null;
    this.decodeTargetLevel = 0;
  }

  private findNearestDecodableStation(
    fromStation: ArenaStationRuntime,
    team: TeamId,
  ): ArenaStationRuntime | null {
    let best: ArenaStationRuntime | null = null;
    let bestDist = Infinity;
    for (const cand of this.stations) {
      if (cand.id === fromStation.id) continue;
      if (!(cand.type.startsWith('power_') || cand.type === 'upgrade')) continue;
      if (cand.owner === 'neutral' || cand.owner === team) continue;
      if (cand.decodedDisableTimer > 0) continue;
      const d = Math.hypot(cand.x - fromStation.x, cand.z - fromStation.z);
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
    return best;
  }

  public getDecodeState(): {
    wheelMode: WheelActionMode;
    decodingActive: boolean;
    decodingTargetName: string | null;
    decodingTargetOwner: TeamId | 'neutral' | null;
    decodingTargetLevel: number;
    decodingPct: number;
    decodingDurationSec: number;
    decodingHasTarget: boolean;
    decodingDouble: boolean;
  } {
    const player = this.units[0];
    const team = player?.profile.team ?? 'alpha';
    const hasTarget = this.stations.some(
      (s) =>
        (s.type.startsWith('power_') || s.type === 'upgrade') &&
        s.owner !== 'neutral' &&
        s.owner !== team &&
        s.decodedDisableTimer <= 0,
    );
    return {
      wheelMode: this.playerWheelMode,
      decodingActive: this.decodeActive,
      decodingTargetName: this.decodeTargetName,
      decodingTargetOwner: this.decodeTargetOwner,
      decodingTargetLevel: this.decodeTargetLevel,
      decodingPct: Math.round(this.decodePct),
      decodingDurationSec: this.decodeDurationSec,
      decodingHasTarget: hasTarget,
      decodingDouble: this.decodeDouble,
    };
  }

  public getNukeRange(terrain: TerrainData | null): number {
    return (terrain?.worldSize ?? 1320) * NUKE_RANGE_FRACTION;
  }

  private getNukeCandidates(terrain: TerrainData | null): ArenaStationRuntime[] {
    const player = this.units[0];
    if (!player) return [];
    const maxRange = this.getNukeRange(terrain);
    const list: Array<{ st: ArenaStationRuntime; dist: number; priority: number }> = [];
    for (const st of this.stations) {
      if (!(st.type.startsWith('power_') || st.type === 'upgrade')) continue;
      const dist = Math.hypot(st.x - player.vehicle.posX, st.z - player.vehicle.posZ);
      if (dist > maxRange) continue;
      // Prioritize enemy-owned stations first, then friendly, then neutral
      const priority = st.owner !== 'neutral' && st.owner !== player.profile.team ? 0 : st.owner !== 'neutral' ? 1 : 2;
      list.push({ st, dist, priority });
    }
    list.sort((a, b) => a.priority - b.priority || a.dist - b.dist);
    return list.map((x) => x.st);
  }

  public triggerPlayerNukeAction(
    terrain: TerrainData | null,
    daemons: DaemonSystemState,
    callbacks: CombatCallbacks,
    aimYaw?: number,
  ): boolean {
    const player = this.units[0];
    if (!player || !player.alive) return false;
    if (player.inSafeZone || this.weaponsDisabled) {
      this.setBanner(this.weaponsDisabled ? 'WEAPONS OFF IN DRIVE MODE' : 'NO-FIRE ZONE · GARAGE', 1.6);
      return false;
    }
    if (player.nukeUsed || this.nukePhase === 'spent') {
      this.statusBanner = 'NUKE SPENT — 1 PER VEHICLE LIFETIME';
      this.statusBannerTimer = 2.4;
      return false;
    }
    if (this.nukePhase === 'in_flight') {
      this.statusBanner = 'NUCLEAR WARHEAD IN FLIGHT';
      this.statusBannerTimer = 1.8;
      return false;
    }
    const maxRange = this.getNukeRange(terrain);

    if (this.nukePhase === 'armed') {
      const target = this.stations.find((s) => s.id === this.nukeTargetStationId);
      if (!target) {
        this.cancelPlayerNukeLock();
        return false;
      }
      const dist = Math.hypot(target.x - player.vehicle.posX, target.z - player.vehicle.posZ);
      if (dist > maxRange * 1.08) {
        this.cancelPlayerNukeLock();
        this.statusBanner = `OUT OF RANGE (${Math.round(dist)}m / ${Math.round(maxRange)}m)`;
        this.statusBannerTimer = 2.4;
        return false;
      }
      // MANUAL FIRE: Launch the nuclear ICBM!
      return this.launchPlayerNukeMissile(target, daemons, terrain, callbacks);
    }

    if (this.nukePhase === 'locking') {
      const pct = Math.round((this.nukeLockSec / NUKE_LOCK_DURATION) * 100);
      this.statusBanner = `NUKE LOCKING ${pct}% (${this.nukeLockSec.toFixed(1)}s / 10.0s)`;
      this.statusBannerTimer = 1.4;
      return true;
    }

    // Phase: ready -> pick best station in 1/4 map range and start 10-second manual lock & load!
    const candidates = this.getNukeCandidates(terrain);
    if (candidates.length === 0) {
      this.statusBanner = `NO POWER STATION IN 1/4 MAP RANGE (${Math.round(maxRange)}m)`;
      this.statusBannerTimer = 2.8;
      return false;
    }
    const fwdYaw = aimYaw ?? player.vehicle.yaw;
    const fx = Math.sin(fwdYaw);
    const fz = Math.cos(fwdYaw);
    let picked = candidates[0];
    let bestScore = Infinity;
    for (const st of candidates) {
      const dx = st.x - player.vehicle.posX;
      const dz = st.z - player.vehicle.posZ;
      const d = Math.hypot(dx, dz) || 1;
      const dot = (dx * fx + dz * fz) / d;
      const enemyBias = st.owner !== 'neutral' && st.owner !== player.profile.team ? -320 : st.owner !== 'neutral' ? -120 : 0;
      const score = d * (1.28 - Math.max(-0.5, dot) * 0.6) + enemyBias;
      if (score < bestScore) {
        bestScore = score;
        picked = st;
      }
    }
    this.nukePhase = 'locking';
    this.nukeTargetStationId = picked.id;
    this.nukeLockSec = 0;
    this.nukeTickAccum = 0;
    this.statusBanner = `NUKE LOCK-ON: ${picked.name.toUpperCase()} — 10.0s LOAD`;
    this.statusBannerTimer = 2.8;
    callbacks.onNukeLockTick?.(0.05);
    return true;
  }

  public cyclePlayerNukeTarget(terrain: TerrainData | null, dir: 1 | -1 = 1): boolean {
    const player = this.units[0];
    if (!player || !player.alive || player.nukeUsed || this.nukePhase === 'in_flight') return false;
    const candidates = this.getNukeCandidates(terrain);
    if (candidates.length === 0) {
      this.statusBanner = `NO STATION WITHIN ${Math.round(this.getNukeRange(terrain))}m`;
      this.statusBannerTimer = 2.0;
      return false;
    }
    const curIdx = candidates.findIndex((s) => s.id === this.nukeTargetStationId);
    const nextIdx =
      curIdx < 0
        ? 0
        : (curIdx + dir + candidates.length) % candidates.length;
    const nextSt = candidates[nextIdx];
    this.nukeTargetStationId = nextSt.id;
    this.nukePhase = 'locking';
    this.nukeLockSec = 0;
    this.nukeTickAccum = 0;
    this.statusBanner = `NUKE TARGET: ${nextSt.name.toUpperCase()} — RE-LOCKING 10.0s`;
    this.statusBannerTimer = 2.4;
    return true;
  }

  public cancelPlayerNukeLock(): void {
    const player = this.units[0];
    if (this.nukePhase === 'in_flight') return;
    this.nukeTargetStationId = null;
    this.nukeLockSec = 0;
    this.nukeTickAccum = 0;
    this.nukePhase = player?.nukeUsed ? 'spent' : 'ready';
    this.nukeLockLine.visible = false;
    this.nukeTargetRing.visible = false;
    this.nukeTargetRingInner.visible = false;
  }

  public getNukeTelemetry(terrain: TerrainData | null): {
    nukeState: NukeState;
    nukeTargetStationId: number | null;
    nukeTargetName: string | null;
    nukeTargetOwner: TeamId | 'neutral' | null;
    nukeTargetDistM: number;
    nukeRangeM: number;
    nukeLockPct: number;
    nukeLockSec: number;
    nukeLockDurationSec: number;
    nukeStationsInRange: number;
    nukeFlashPct: number;
  } {
    const player = this.units[0];
    const rangeM = Math.round(this.getNukeRange(terrain));
    const candidates = this.getNukeCandidates(terrain);
    const state: NukeState = player?.nukeUsed && this.nukePhase !== 'in_flight' ? 'spent' : this.nukePhase;
    const target =
      this.nukeTargetStationId !== null
        ? this.stations.find((s) => s.id === this.nukeTargetStationId) ?? null
        : null;
    const distM =
      player && target
        ? Math.round(Math.hypot(target.x - player.vehicle.posX, target.z - player.vehicle.posZ))
        : 0;
    return {
      nukeState: state,
      nukeTargetStationId: target?.id ?? null,
      nukeTargetName: target?.name ?? null,
      nukeTargetOwner: target?.owner ?? null,
      nukeTargetDistM: distM,
      nukeRangeM: rangeM,
      nukeLockPct: Math.min(100, Math.round((this.nukeLockSec / NUKE_LOCK_DURATION) * 100)),
      nukeLockSec: Number(this.nukeLockSec.toFixed(1)),
      nukeLockDurationSec: NUKE_LOCK_DURATION,
      nukeStationsInRange: candidates.length,
      nukeFlashPct: Math.max(0, Math.min(100, Math.round(this.nukeFlashTimer * 100))),
    };
  }

  private deactivateStationToNeutral(st: ArenaStationRuntime, lockSeconds: number): void {
    st.owner = 'neutral';
    st.captureProgress = 0;
    st.decodedDisableTimer = lockSeconds;
    st.turretLevel = 0;
    st.structureHp = Math.max(1, Math.round(st.maxStructureHp * 0.35));
    st.activeLocks = 0;
    st.lastTargetName = null;
    st.lastRangeBand = 'IDLE';
    st.threatLevel = 'green';
    if (st.visual) {
      st.visual.siegeShieldMesh.visible = false;
      if (st.visual.siegeShieldInnerMesh) {
        st.visual.siegeShieldInnerMesh.visible = false;
      }
      for (const td of st.visual.defenseTurrets) {
        td.group.visible = false;
        td.aimLaser.visible = false;
        if (td.aimLaserDot) td.aimLaserDot.visible = false;
        td.muzzleFlash.visible = false;
        td.muzzleFlashTimer = 0;
      }
    }
  }

  private launchPlayerNukeMissile(
    target: ArenaStationRuntime,
    daemons: DaemonSystemState,
    terrain: TerrainData | null,
    callbacks: CombatCallbacks,
  ): boolean {
    const player = this.units[0];
    if (!player || !player.alive || player.nukeUsed) return false;
    const slot = this.rockets.find((r) => !r.active) ?? this.rockets[0];
    if (!slot) return false;

    const originX = player.vehicle.posX;
    const originY = player.vehicle.posY + 2.6;
    const originZ = player.vehicle.posZ;
    const targetY = terrain ? sampleTerrainHeight(terrain, target.x, target.z) + 1.2 : target.y + 1.2;
    const dist = Math.hypot(target.x - originX, target.z - originZ);
    const flightDuration = Math.max(2.2, Math.min(4.6, 1.85 + dist / 115));

    slot.active = true;
    slot.ownerId = 0;
    slot.weapon = 'nova';
    slot.x = originX;
    slot.y = originY;
    slot.z = originZ;
    slot.vx = (target.x - originX) / flightDuration;
    slot.vy = 52;
    slot.vz = (target.z - originZ) / flightDuration;
    slot.life = flightDuration + 1.0;
    slot.smokeTimer = 0;
    slot.blastColor = 0xaaff22;
    slot.blastSecondary = 0xffffe0;
    slot.scorchHex = 0x110e0a;
    slot.comicWord = 'NUKE!';
    slot.targetId = null;
    slot.isSuper = true;
    slot.isNuke = true;
    slot.nukeTargetStationId = target.id;
    slot.nukeOriginX = originX;
    slot.nukeOriginY = originY;
    slot.nukeOriginZ = originZ;
    slot.nukeTargetX = target.x;
    slot.nukeTargetY = targetY;
    slot.nukeTargetZ = target.z;
    slot.nukeFlightTime = 0;
    slot.nukeFlightDuration = flightDuration;
    slot.powerMult = 1;
    slot.homingBonus = 1;
    slot.precisePath = true;

    (slot.flameMesh.material as THREE.MeshBasicMaterial).color.setHex(0xc8ff33);
    slot.mesh.scale.setScalar(5.8);
    slot.mesh.position.set(originX, originY, originZ);
    _vC.set(originX + slot.vx, originY + slot.vy, originZ + slot.vz);
    slot.mesh.lookAt(_vC);
    slot.mesh.visible = true;
    slot.shadowMesh.visible = true;

    // Mark ONCE-PER-VEHICLE-LIFETIME spent immediately on launch!
    player.nukeUsed = true;
    this.nukePhase = 'in_flight';
    this.nukeLockSec = 0;
    this.nukeLockLine.visible = false;
    this.nukeTargetRing.visible = false;
    this.nukeTargetRingInner.visible = false;
    player.rig.loadingRocket.visible = false;

    this.statusBanner = `NUCLEAR LAUNCH → ${target.name.toUpperCase()} (${Math.round(dist)}m)!`;
    this.statusBannerTimer = 3.8;

    // Huge launch backblast plume
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      emitCustomParticle(
        daemons,
        originX + Math.cos(a) * 1.4,
        originY - 1.2,
        originZ + Math.sin(a) * 1.4,
        Math.cos(a) * (8 + Math.random() * 8),
        3.5 + Math.random() * 5.0,
        Math.sin(a) * (8 + Math.random() * 8),
        i % 2 === 0 ? 0.85 : 1.0,
        i % 2 === 0 ? 1.0 : 0.72,
        0.2,
        3.2 + Math.random() * 1.6,
        1.1 + Math.random() * 0.7,
        1.9,
        -1.2,
        5,
      );
    }

    callbacks.onNukeLaunch?.();
    return true;
  }

  private triggerNuclearDetonation(
    x: number,
    z: number,
    stationId: number | null,
    ownerId: number,
    daemons: DaemonSystemState,
    terrain: TerrainData,
    callbacks: CombatCallbacks,
  ): void {
    const groundY = sampleTerrainHeight(terrain, x, z);
    const impactY = groundY + 1.0;

    // Massive crater scorched deep into terrain heightfield
    const bounds = deformTerrainCrater(terrain, x, z, 28, 3.8);
    callbacks.onCrater(bounds, 0x0f0c09);
    this.cratersCount++;

    // Activate towering reusable Mushroom Cloud
    this.nukeCloudActive = true;
    this.nukeCloudAge = 0;
    this.nukeCloudGroup.position.set(x, groundY, z);
    this.nukeCloudGroup.visible = true;
    this.nukeFlashTimer = 1.0;

    // Massive particle fallout storm (bounded count for smooth 60 FPS)
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 28;
      emitCustomParticle(
        daemons,
        x + Math.cos(a) * 3.0,
        impactY + 1.2 + Math.random() * 4.0,
        z + Math.sin(a) * 3.0,
        Math.cos(a) * spd,
        10 + Math.random() * 24,
        Math.sin(a) * spd,
        i % 3 === 0 ? 0.85 : 1.0,
        i % 3 === 0 ? 1.0 : 0.62,
        i % 3 === 0 ? 0.25 : 0.14,
        5.5 + Math.random() * 4.0,
        1.8 + Math.random() * 1.4,
        1.3,
        -2.4,
        5,
      );
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const spd = 22 + Math.random() * 18;
      emitCustomParticle(
        daemons,
        x + Math.cos(a) * 5.0,
        groundY + 1.5,
        z + Math.sin(a) * 5.0,
        Math.cos(a) * spd,
        4 + Math.random() * 6,
        Math.sin(a) * spd,
        0.22,
        0.2,
        0.18,
        5.8 + Math.random() * 2.5,
        2.6 + Math.random() * 1.2,
        1.1,
        -1.2,
        6,
      );
    }

    // Blast damage & shockwave knockback to vehicles inside nuclear radius
    for (const unit of this.units) {
      if (!unit.alive) continue;
      const dx = unit.vehicle.posX - x;
      const dz = unit.vehicle.posZ - z;
      const dist = Math.hypot(dx, dz);
      if (dist > NUKE_BLAST_RADIUS) continue;
      const falloff = Math.max(0.18, 1 - dist / NUKE_BLAST_RADIUS);
      const nx = dx / Math.max(0.1, dist);
      const nz = dz / Math.max(0.1, dist);
      unit.vehicle.velX += nx * 64 * falloff;
      unit.vehicle.velZ += nz * 64 * falloff;
      unit.vehicle.velY += 26 * falloff;
      const owner = this.units[ownerId];
      if (owner && unit.profile.team !== owner.profile.team) {
        this.applyDamage(
          unit,
          520 * falloff,
          x,
          impactY,
          z,
          ownerId,
          'NUKE',
          daemons,
          callbacks,
        );
      }
    }

    // Reset target power station (and any station right inside core radius) back to NEUTRAL!
    const player = this.units[0];
    let resetNames: string[] = [];
    let enemyResetBonus = 0;
    for (const st of this.stations) {
      if (!(st.type.startsWith('power_') || st.type === 'upgrade')) continue;
      const isDirect = stationId !== null && st.id === stationId;
      const dist = Math.hypot(st.x - x, st.z - z);
      if (isDirect || dist <= st.radius + 26) {
        const wasEnemy = player && st.owner !== 'neutral' && st.owner !== player.profile.team;
        this.deactivateStationToNeutral(st, DECODED_NEUTRAL_LOCK_SECONDS);
        resetNames.push(st.name.toUpperCase());
        if (wasEnemy) enemyResetBonus += 3;
      }
    }
    if (enemyResetBonus > 0 && player) {
      this.awardPoints(player.profile.team, enemyResetBonus);
    }

    this.nukePhase = player?.nukeUsed ? 'spent' : 'ready';
    this.nukeTargetStationId = null;
    this.announce(
      resetNames.length > 0
        ? `NUCLEAR STRIKE: ${resetNames[0]} RESET TO NEUTRAL (${enemyResetBonus > 0 ? `+${enemyResetBonus} PTS · ` : ''}30s LOCK)`
        : 'NUCLEAR DETONATION CONFIRMED!',
      5.0,
    );

    callbacks.onNukeDetonation?.(x, z);
    callbacks.onExplosion(x, impactY, z, 1.0, 'nova');
  }

  private updateNukeSystem(
    dt: number,
    terrain: TerrainData,
    callbacks: CombatCallbacks,
  ): void {
    if (this.nukeFlashTimer > 0) {
      this.nukeFlashTimer = Math.max(0, this.nukeFlashTimer - dt * 1.15);
    }

    // Animate towering Mushroom Cloud
    if (this.nukeCloudActive) {
      this.nukeCloudAge += dt;
      const t = this.nukeCloudAge / this.nukeCloudDuration;
      if (t >= 1) {
        this.nukeCloudActive = false;
        this.nukeCloudGroup.visible = false;
      } else {
        const rise = Math.pow(t, 0.55);
        this.nukeCloudFlash.scale.setScalar(8 + rise * 48);
        (this.nukeCloudFlash.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 2.1);

        this.nukeCloudStem.scale.set(0.75 + rise * 1.15, 0.3 + rise * 1.85, 0.75 + rise * 1.15);
        this.nukeCloudStem.position.y = 6 + rise * 28;
        (this.nukeCloudStem.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.76);

        this.nukeCloudCap.scale.setScalar(0.55 + rise * 1.75);
        this.nukeCloudCap.position.y = 14 + rise * 48;
        (this.nukeCloudCap.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.85);

        this.nukeCloudCapTop.scale.set(10 + rise * 22, 6 + rise * 12, 10 + rise * 22);
        this.nukeCloudCapTop.position.y = 18 + rise * 52;
        (this.nukeCloudCapTop.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.75);

        const shockScale = 6 + t * 95;
        this.nukeCloudRing.scale.setScalar(shockScale);
        (this.nukeCloudRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.78);

        const shockScale2 = 4 + t * 72;
        this.nukeCloudRing2.scale.setScalar(shockScale2);
        (this.nukeCloudRing2.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t * 1.15) * 0.6);
      }
    }

    const player = this.units[0];
    if (!player || !player.alive) {
      this.nukeLockLine.visible = false;
      this.nukeTargetRing.visible = false;
      this.nukeTargetRingInner.visible = false;
      return;
    }

    if (this.nukePhase === 'locking' || this.nukePhase === 'armed') {
      const target = this.stations.find((s) => s.id === this.nukeTargetStationId);
      const maxRange = this.getNukeRange(terrain);
      if (!target) {
        this.cancelPlayerNukeLock();
        return;
      }
      const dist = Math.hypot(target.x - player.vehicle.posX, target.z - player.vehicle.posZ);
      if (dist > maxRange * (this.nukePhase === 'armed' ? 1.08 : 1.03)) {
        this.cancelPlayerNukeLock();
        this.statusBanner = `NUKE LOCK BROKEN — EXCEEDED 1/4 MAP RANGE (${Math.round(maxRange)}m)`;
        this.statusBannerTimer = 2.6;
        return;
      }

      if (this.nukePhase === 'locking') {
        this.nukeLockSec = Math.min(NUKE_LOCK_DURATION, this.nukeLockSec + dt);
        this.nukeTickAccum += dt;
        const pct = this.nukeLockSec / NUKE_LOCK_DURATION;
        const tickInterval = Math.max(0.28, 1.05 - pct * 0.72);
        if (this.nukeTickAccum >= tickInterval) {
          this.nukeTickAccum = 0;
          callbacks.onNukeLockTick?.(pct);
        }
        if (this.nukeLockSec >= NUKE_LOCK_DURATION) {
          this.nukePhase = 'armed';
          this.statusBanner = `NUKE LOCKED & LOADED — PRESS [N] TO FIRE AT ${target.name.toUpperCase()}!`;
          this.statusBannerTimer = 4.2;
          callbacks.onNukeArmed?.();
        }
      }

      // 3D targeting laser line + pulsing radioactive reticle on target station
      const posAttr = this.nukeLockLineGeo.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(0, player.vehicle.posX, player.vehicle.posY + 2.2, player.vehicle.posZ);
      posAttr.setXYZ(1, target.x, target.y + 4.5, target.z);
      posAttr.needsUpdate = true;
      const isArmed = this.nukePhase === 'armed';
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * (isArmed ? 0.018 : 0.008));
      const lockCol = isArmed ? (pulse > 0.5 ? 0xff3322 : 0xffe600) : 0xa3ff33;
      this.nukeLockLineMat.color.setHex(lockCol);
      this.nukeLockLineMat.opacity = isArmed ? 0.92 : 0.65 + pulse * 0.25;
      this.nukeLockLine.visible = true;

      const tY = sampleTerrainHeight(terrain, target.x, target.z) + 0.45;
      const ringR = Math.max(target.radius * 0.95, 11) * (isArmed ? 1.0 + pulse * 0.12 : 1.0 + (1 - this.nukeLockSec / NUKE_LOCK_DURATION) * 0.55);
      this.nukeTargetRing.position.set(target.x, tY, target.z);
      this.nukeTargetRing.scale.setScalar(ringR);
      this.nukeTargetRingInner.position.set(target.x, tY + 0.08, target.z);
      this.nukeTargetRingInner.scale.setScalar(ringR * 0.6);
      this.nukeTargetRingMat.color.setHex(lockCol);
      this.nukeTargetRingMat.opacity = isArmed ? 0.95 : 0.7;
      this.nukeTargetRing.visible = true;
      this.nukeTargetRingInner.visible = true;

      // Also glow player's loading rocket pod lime-gold / crimson during 10s manual load!
      player.rig.loadingRocket.visible = true;
      player.rig.loadingRocket.position.z = -0.3 + (this.nukeLockSec / NUKE_LOCK_DURATION) * 0.65;
      player.rig.loadingRocket.scale.setScalar(1.65);
      player.rig.loadingRocketGlowMat.emissive.setHex(isArmed ? 0xff2b1c : 0xaaff22);
      player.rig.loadingRocketGlowMat.emissiveIntensity = isArmed ? 4.2 : 1.5 + (this.nukeLockSec / NUKE_LOCK_DURATION) * 2.5;
    } else {
      this.nukeLockLine.visible = false;
      this.nukeTargetRing.visible = false;
      this.nukeTargetRingInner.visible = false;
    }
  }

  public getTeamStationCounts(): { alpha: number; bravo: number } {
    let alpha = 0;
    let bravo = 0;
    for (const s of this.stations) {
      if (s.owner === 'alpha') alpha++;
      else if (s.owner === 'bravo') bravo++;
    }
    return { alpha, bravo };
  }

  public getStatusBanner(): string | null {
    return this.statusBannerTimer > 0 ? this.statusBanner : null;
  }

  public getUnit(id: number): CombatUnit | undefined {
    return this.units[id];
  }

  public getUnits(): CombatUnit[] {
    return this.units;
  }

  public getKillFeed(): KillFeedItem[] {
    return this.killFeed;
  }

  public isCrewOut(unitId: number): boolean {
    const u = this.units[unitId];
    if (!u) return false;
    return u.crew[0].state !== 'inside' || u.crew[1].state !== 'inside';
  }

  public isDriverOut(unitId: number): boolean {
    const u = this.units[unitId];
    return !!u && u.crew[0].state !== 'inside';
  }

  public isGunnerOut(unitId: number): boolean {
    const u = this.units[unitId];
    return !!u && u.crew[1].state !== 'inside';
  }

  /**
   * Attempts rare crew ejection (REDUCED BY 90%!).
   * Only fires on extreme blast/slam shock >= 0.92 AND passes a 10% roll AND off 20s cooldown.
   */
  public maybeEjectCrew(unit: CombatUnit, shockStrength: number, blastX: number, blastZ: number): void {
    if (!unit.alive || unit.ejectCooldown > 0) return;
    if (unit.crew[0].state !== 'inside' && unit.crew[1].state !== 'inside') return;
    // 90% reduced ejection rate: requires extreme impact + only 10% chance!
    if (shockStrength < 0.92) return;
    if (Math.random() > 0.10) return;

    unit.ejectCooldown = 20.0;
    const dx = unit.vehicle.posX - blastX;
    const dz = unit.vehicle.posZ - blastZ;
    const len = Math.hypot(dx, dz) || 1;
    const outX = dx / len;
    const outZ = dz / len;

    unit.crew.forEach((member, idx) => {
      if (member.state !== 'inside') return;
      member.state = 'airborne';
      member.x = unit.vehicle.posX + (idx === 0 ? 0.35 : -0.35);
      member.y = unit.vehicle.posY + (idx === 0 ? 1.15 : 1.85);
      member.z = unit.vehicle.posZ + (idx === 0 ? 0.1 : -0.25);
      const side = idx === 0 ? 1 : -1;
      member.vx = outX * (7.5 + Math.random() * 3.5) + side * 3.2;
      member.vy = 7.8 + Math.random() * 3.4;
      member.vz = outZ * (7.5 + Math.random() * 3.5) - side * 2.5;
      member.rotX = 0;
      member.rotZ = 0;
      member.rotVelX = (Math.random() - 0.5) * 10;
      member.rotVelZ = (Math.random() - 0.5) * 10;
      member.timer = 0;
      member.mesh.visible = true;
    });
  }

  public triggerPlayerPowerWeapon(daemons: DaemonSystemState, terrain: TerrainData, callbacks: CombatCallbacks): boolean {
    const player = this.units[0];
    if (!player || !player.alive || player.powerCooldown > 0 || player.crew[1].state !== 'inside') {
      return false;
    }
    if (player.inSafeZone || this.weaponsDisabled) {
      this.setBanner(this.weaponsDisabled ? 'WEAPONS OFF IN DRIVE MODE' : 'NO-FIRE ZONE · GARAGE', 1.6);
      return false;
    }
    if (player.lockTargetId !== null && player.lockProgress < 0.99 && player.lockQueuedWeapon !== 'power') {
      player.lockQueuedWeapon = 'power';
      this.statusBanner = `LOCKING ON (${Math.round(player.lockProgress * 100)}%)`;
      this.statusBannerTimer = 1.6;
      return true;
    }
    player.lockQueuedWeapon = null;
    this.fireRocket(player, daemons, terrain, callbacks, false);
    return true;
  }

  public triggerPlayerSuperRocket(daemons: DaemonSystemState, terrain: TerrainData, callbacks: CombatCallbacks): boolean {
    const player = this.units[0];
    if (!player || !player.alive || player.superRocketCooldown > 0 || player.crew[1].state !== 'inside') {
      return false;
    }
    if (player.inSafeZone || this.weaponsDisabled) {
      this.setBanner(this.weaponsDisabled ? 'WEAPONS OFF IN DRIVE MODE' : 'NO-FIRE ZONE · GARAGE', 1.6);
      return false;
    }
    if (player.lockTargetId !== null && player.lockProgress < 0.99 && player.lockQueuedWeapon !== 'super') {
      player.lockQueuedWeapon = 'super';
      this.statusBanner = `SUPER LOCKING (${Math.round(player.lockProgress * 100)}%)`;
      this.statusBannerTimer = 1.8;
      return true;
    }
    player.lockQueuedWeapon = null;
    this.fireRocket(player, daemons, terrain, callbacks, true);
    return true;
  }

  public resetUnitVisuals(unit: CombatUnit): void {
    unit.hp = unit.maxHp;
    unit.alive = true;
    unit.respawnTimer = 0;
    unit.parts = createInitialParts();
    unit.damageFlash = 0;
    unit.lastAttackerId = null;
    unit.ejectCooldown = 4.0;
    unit.tireSlowTimer = 0;
    unit.rolloverRecoveryTimer = 0;
    unit.aimPenaltyPct = 0;
    unit.aimRecoveryDelay = 0;
    unit.chargingStationType = null;
    unit.chargingStationName = null;
    unit.chargingStationId = null;
    unit.chargingPct = 0;
    unit.chargingTargetLevel = 0;
    unit.chargingDurationSec = 0;
    unit.chargingProgressSec = 0;
    unit.lockTargetId = null;
    unit.lockProgress = 0;
    unit.lockQueuedWeapon = null;
    unit.lastHitZone = null;
    unit.lastHitZoneTimer = 0;
    unit.wreckVelX = 0;
    unit.wreckVelY = 0;
    unit.wreckVelZ = 0;
    unit.wreckRotVelX = 0;
    unit.wreckRotVelY = 0;
    unit.wreckRotVelZ = 0;
    unit.wreckSmokeTimer = 0;
    unit.vehicle.tireSlowed = false;
    unit.rig.hoodMesh.visible = true;
    unit.rig.hoodStripe.visible = true;
    unit.rig.leftSidePanel.visible = true;
    unit.rig.leftSideTrim.visible = true;
    unit.rig.rightSidePanel.visible = true;
    unit.rig.rightSideTrim.visible = true;
    unit.rig.spareTire.visible = true;
    unit.rig.flagMesh.visible = true;
    unit.rig.loadingRocket.visible = false;
    unit.rig.liveryMat.color.setHex(unit.profile.liveryNum);
    unit.rig.camoMat.color.setHex(0xffffff);
    unit.rig.root.visible = true;
    unit.rig.contactShadow.visible = true;
    unit.rig.turretPitchPivot.rotation.z = 0;
    unit.rig.upgradeShells.gunnerDome.scale.setScalar(1);
    applyBuggyUpgradeVisuals(unit.rig, unit.upgradeLevel, unit.moduleLevels);
    applyBuggyPowerVisuals(unit.rig, {
      gunsLevel: unit.gunsLevel,
      wheelsLevel: unit.wheelsLevel,
      multishotLevel: unit.multishotLevel,
      jumpLevel: unit.jumpLevel,
      shieldLevel: unit.shieldLevel,
    });
    for (const c of unit.crew) {
      c.state = 'inside';
      c.mesh.visible = false;
    }
  }

  private pickBestTarget(unit: CombatUnit): CombatUnit | null {
    if (unit.inSafeZone || this.weaponsDisabled) return null;
    // Threat-weighted scoring: proximity, line of sight, team focus fire, flag carriers, weak foes, sticky lock.
    // Re-evaluated a few times a second, which also stops turrets flickering between targets.
    const cached = this.targetCache.get(unit.profile.id);
    if (cached && cached.until > this.flagWaveTime) {
      if (cached.targetId === null) return null;
      const current = this.units[cached.targetId];
      if (current?.alive && !current.inSafeZone) return current;
    }
    const maxRange = 185 * (1 + unit.gunnerBoostPct / 100);
    const turretWorldYaw = wrapAngle(unit.vehicle.yaw + unit.turretYaw);
    let best: CombatUnit | null = null;
    let bestScore = -Infinity;
    for (const other of this.units) {
      if (other.profile.id === unit.profile.id || !other.alive) continue;
      if (other.profile.team === unit.profile.team || other.inSafeZone) continue;
      const dx = other.vehicle.posX - unit.vehicle.posX;
      const dz = other.vehicle.posZ - unit.vehicle.posZ;
      const d = Math.hypot(dx, dz);
      if (d > maxRange) continue;

      const bearing = Math.atan2(dx, dz);
      const angDiff = Math.abs(wrapAngle(bearing - turretWorldYaw));
      const alignScore = (1 - angDiff / Math.PI) * 34;
      const distScore = (1 - d / maxRange) * 62;
      const carrierBonus = this.isUnitCarryingFlag(other.profile.id) !== null ? 44 : 0;
      const finishBonus = (1 - other.hp / Math.max(1, other.maxHp)) * 22;
      const stickyBonus = unit.lockTargetId === other.profile.id ? 26 : 0;
      let focusCount = 0;
      for (const ally of this.units) {
        if (ally !== unit && ally.alive && ally.profile.team === unit.profile.team && ally.targetId === other.profile.id) {
          focusCount++;
        }
      }
      const focusBonus = Math.min(2, focusCount) * 9;
      let score = distScore + alignScore + carrierBonus + finishBonus + stickyBonus + focusBonus;
      if (score + 40 <= bestScore) continue;
      const visible =
        !this.lastTerrainRef ||
        this.hasLineOfSight(
          this.lastTerrainRef,
          unit.vehicle.posX, unit.vehicle.posY + 1.85, unit.vehicle.posZ,
          other.vehicle.posX, other.vehicle.posY + 0.85, other.vehicle.posZ,
        );
      if (visible) score += 40;
      if (score > bestScore) {
        bestScore = score;
        best = other;
      }
    }
    this.targetCache.set(unit.profile.id, {
      targetId: best ? best.profile.id : null,
      until: this.flagWaveTime + RETARGET_SEC,
    });
    return best;
  }

  /** Enemy station this gunner should shoot at, when no nearby vehicle is a bigger threat. */
  private pickSiegeStation(unit: CombatUnit, target: CombatUnit | null, playerAutoFire: boolean): ArenaStationRuntime | null {
    const isPlayer = unit.profile.id === 0;
    const distTo = (x: number, z: number) => Math.hypot(x - unit.vehicle.posX, z - unit.vehicle.posZ);
    if (target && (isPlayer || distTo(target.vehicle.posX, target.vehicle.posZ) < 60)) return null;
    const isEnemy = (st: ArenaStationRuntime | undefined): st is ArenaStationRuntime =>
      st !== undefined &&
      st.owner !== 'neutral' &&
      st.owner !== unit.profile.team &&
      distTo(st.x, st.z) <= STATION_SIEGE_FIRE_RANGE;
    if (!isPlayer) {
      const st = unit.siegeStationId != null ? this.stations[unit.siegeStationId] : undefined;
      return isEnemy(st) ? st : null;
    }
    if (!playerAutoFire) return null;
    // Alone the shield absorbs almost everything, so only auto-fire once an ally has joined
    let best: ArenaStationRuntime | null = null;
    for (const st of this.stations) {
      if (!isEnemy(st) || st.siegeAllies < 2) continue;
      if (!best || distTo(st.x, st.z) < distTo(best.x, best.z)) best = st;
    }
    return best;
  }

  private pickIncomingRocket(unit: CombatUnit, terrain: TerrainData): RocketMissile | null {
    const interceptRange = 112 * (1 + unit.gunnerBoostPct / 100);
    let best: RocketMissile | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.rockets.length; i++) {
      const r = this.rockets[i];
      if (!r.active || r.isNuke) continue;
      const ownerTeam = this.getOwnerTeam(r.ownerId);
      if (!ownerTeam || ownerTeam === unit.profile.team) continue;

      const dSelf = Math.hypot(r.x - unit.vehicle.posX, r.y - (unit.vehicle.posY + 1.5), r.z - unit.vehicle.posZ);
      if (dSelf > interceptRange) continue;

      const rSpeedSq = r.vx * r.vx + r.vy * r.vy + r.vz * r.vz;
      if (rSpeedSq < 4) continue;

      const bulletSpeed = (185 + (unit.weaponTier - 1) * 18) * 1.2;
      const tBulletFlight = dSelf / bulletSpeed;

      // Check if rocket passes near this unit or any alive friendly rig AND time/distance allow MG interception
      let threatensFriendly = false;
      let canInterceptInTime = false;
      for (let u = 0; u < this.units.length; u++) {
        const ally = this.units[u];
        if (!ally.alive || ally.profile.team !== unit.profile.team) continue;
        const rx = ally.vehicle.posX - r.x;
        const ry = ally.vehicle.posY + 0.8 - r.y;
        const rz = ally.vehicle.posZ - r.z;
        const tClosest = (rx * r.vx + ry * r.vy + rz * r.vz) / rSpeedSq;
        if (tClosest < -0.15 || tClosest > 2.4) continue;
        const px = r.x + r.vx * Math.max(0, tClosest) - ally.vehicle.posX;
        const py = r.y + r.vy * Math.max(0, tClosest) - (ally.vehicle.posY + 0.8);
        const pz = r.z + r.vz * Math.max(0, tClosest) - ally.vehicle.posZ;
        if (px * px + py * py + pz * pz <= 42 * 42) {
          threatensFriendly = true;
          if (tBulletFlight <= Math.max(0.18, tClosest) + 0.35) {
            canInterceptInTime = true;
          }
        }
      }
      if (!threatensFriendly || !canInterceptInTime) continue;

      if (!this.hasLineOfSight(terrain, unit.vehicle.posX, unit.vehicle.posY + 1.85, unit.vehicle.posZ, r.x, r.y, r.z)) {
        continue;
      }
      if (dSelf < bestDist) {
        bestDist = dSelf;
        best = r;
      }
    }
    return best;
  }

  private fireTracer(
    unit: CombatUnit,
    daemons: DaemonSystemState,
    callbacks: CombatCallbacks,
    playerDist: number,
  ): void {
    if (unit.inSafeZone || this.weaponsDisabled) return;
    unit.rig.muzzlePoint.getWorldPosition(_vA);
    // World aim direction from turret pitch pivot +Z
    _vB.set(0, 0, 1);
    unit.rig.turretPitchPivot.getWorldQuaternion(_quatA);
    _vB.applyQuaternion(_quatA).normalize();

    // Stationary buggies OR Circle Lock formation get razor-tight aim!
    const aimStats = computeEffectiveAimAccuracy(unit);
    const circleAimMult = this.circleLockActive && unit.profile.team === 'alpha' ? 0.35 : 1.0;
    const baseSpread = Math.max(0.0055, 0.0135 - (unit.weaponTier - 1) * 0.0026) * 0.72 * circleAimMult;
    const accuracyPenaltyFactor =
      this.circleLockActive && unit.profile.team === 'alpha'
        ? 1.0
        : 1 + ((100 - aimStats.accuracyPct) / 100) * 4.2;
    const spread = baseSpread * accuracyPenaltyFactor;

    const speed = (185 + (unit.weaponTier - 1) * 18 + unit.gunsLevel * 5 + unit.critLevel * 10 + unit.superRailLevel * 22) * 1.2;
    const tierDmg = unit.weaponTier === 3 ? 13.2 : unit.weaponTier === 2 ? 10.8 : 8.4; // +100% weapon power boost
    const dmg = tierDmg * (1 + unit.gunsLevel * 0.14 + unit.superRailLevel * 0.18);
    const tracerLife = 1.25 + unit.critLevel * 0.12 + unit.superRailLevel * 0.08;
    const calibreThick = 1 + unit.gunsLevel * 0.1 + unit.superRailLevel * 0.05;
    const calibreLen = 1 + unit.gunsLevel * 0.08 + unit.superRailLevel * 0.08;

    const spawnSingleTracer = (
      ox: number,
      oy: number,
      oz: number,
      yawFanRad: number,
      dmgScale: number,
      colorHex: number,
      thickScale = 1,
    ) => {
      const bolt = this.tracers.find((t) => !t.active);
      if (!bolt) return;
      const dx = _vB.x + (Math.random() - 0.5) * spread;
      const dy = _vB.y + (Math.random() - 0.5) * spread * 0.65;
      const dz = _vB.z + (Math.random() - 0.5) * spread;
      const cosF = Math.cos(yawFanRad);
      const sinF = Math.sin(yawFanRad);
      const fx = dx * cosF - dz * sinF;
      const fz = dx * sinF + dz * cosF;
      const invLen = 1 / (Math.hypot(fx, dy, fz) || 1);
      const nx = fx * invLen;
      const ny = dy * invLen;
      const nz = fz * invLen;

      bolt.active = true;
      bolt.ownerId = unit.profile.id;
      bolt.x = ox;
      bolt.y = oy;
      bolt.z = oz;
      bolt.vx = nx * speed;
      bolt.vy = ny * speed;
      bolt.vz = nz * speed;
      bolt.life = tracerLife;
      bolt.damage = dmg * dmgScale;
      bolt.colorNum = colorHex;

      (bolt.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      bolt.mesh.scale.set(calibreThick * thickScale, calibreThick * thickScale, calibreLen);
      bolt.mesh.position.set(bolt.x, bolt.y, bolt.z);
      _vC.set(ox + nx, oy + ny, oz + nz);
      bolt.mesh.lookAt(_vC);
      bolt.mesh.visible = true;
      bolt.shadowMesh.visible = true;
    };

    // Main turret multishot salvo (1 + up to 4 extra fanned shots from the same weapon!)
    const multiCount = 1 + Math.min(4, Math.floor((unit.multishotLevel + 1) / 2));
    const fanStep = 0.032;
    for (let m = 0; m < multiCount; m++) {
      const fanOffset = (m - (multiCount - 1) * 0.5) * fanStep;
      spawnSingleTracer(_vA.x, _vA.y, _vA.z, fanOffset, m === 0 ? 1.0 : 0.72, unit.profile.tracerNum, 1.0);
    }

    // Bonus fender/shoulder heavy-calibre guns unlocked by the Gunworks station!
    if (unit.gunsLevel > 0) {
      const rightVecX = Math.cos(unit.vehicle.yaw + unit.turretYaw);
      const rightVecZ = -Math.sin(unit.vehicle.yaw + unit.turretYaw);
      const sidePairs = Math.min(2, Math.ceil(unit.gunsLevel / 4));
      for (let p = 0; p < sidePairs; p++) {
        const lat = 0.78 + p * 0.32;
        const dropY = -0.35 - p * 0.14;
        const extraDmg = 0.55 + unit.gunsLevel * 0.05;
        const calibreColor = p === 0 ? 0xff4b7d : 0xffcc44;
        spawnSingleTracer(
          _vA.x + rightVecX * lat,
          _vA.y + dropY,
          _vA.z + rightVecZ * lat,
          0.008,
          extraDmg,
          calibreColor,
          1.22 + p * 0.25,
        );
        spawnSingleTracer(
          _vA.x - rightVecX * lat,
          _vA.y + dropY,
          _vA.z - rightVecZ * lat,
          -0.008,
          extraDmg,
          calibreColor,
          1.22 + p * 0.25,
        );
      }
    }

    unit.muzzleFlashTimer = 0.068;
    unit.barrelRecoil = 0.36;
    const muzzleVisible = this.isPointVisible(_vA.x, _vA.y, _vA.z, 8);
    if (muzzleVisible) {
      unit.rig.muzzleFlash.visible = true;
      unit.rig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      unit.rig.muzzleFlash.scale.setScalar(1.22 + Math.random() * 0.65 + (unit.weaponTier - 1) * 0.18);
      if (unit.rig.muzzleLight) {
        unit.rig.muzzleLight.intensity = 28 + Math.random() * 14;
      }

      // Eject hot spinning brass shell casing out the right breach!
      const rightX = Math.cos(unit.vehicle.yaw + unit.turretYaw);
      const rightZ = -Math.sin(unit.vehicle.yaw + unit.turretYaw);
      this.spawnDebris(
        _vA.x - _vB.x * 0.9,
        _vA.y,
        _vA.z - _vB.z * 0.9,
        rightX * (4.2 + Math.random() * 2.8) + unit.vehicle.velX * 0.4,
        3.8 + Math.random() * 2.4,
        rightZ * (4.2 + Math.random() * 2.8) + unit.vehicle.velZ * 0.4,
        0xffc857,
        0.18,
      );

      // Dense incandescent muzzle sparks + sharp gunsmoke burst
      for (let i = 0; i < 4; i++) {
        const isSmoke = i >= 2;
        emitCustomParticle(
          daemons,
          _vA.x, _vA.y, _vA.z,
          _vB.x * (isSmoke ? 5 + Math.random() * 5 : 22 + Math.random() * 18) + (Math.random() - 0.5) * 4,
          _vB.y * (isSmoke ? 2.5 : 14) + Math.random() * 2.8,
          _vB.z * (isSmoke ? 5 + Math.random() * 5 : 22 + Math.random() * 18) + (Math.random() - 0.5) * 4,
          isSmoke ? 0.58 : 1.0,
          isSmoke ? 0.58 : 0.85,
          isSmoke ? 0.55 : 0.42,
          isSmoke ? 0.95 + Math.random() * 0.5 : 0.45 + Math.random() * 0.25,
          isSmoke ? 0.44 : 0.16,
          isSmoke ? 1.5 : 2.6,
          isSmoke ? -1.0 : 4.2,
          isSmoke ? 6 : 5,
        );
      }
    }

    if (playerDist < 420) {
      callbacks.onGunshot(unit.profile.id === 0, playerDist, unit.weaponTier, unit.vehicle.posX, unit.vehicle.posZ);
    }
  }

  private fireRocket(
    unit: CombatUnit,
    daemons: DaemonSystemState,
    _terrain: TerrainData,
    callbacks: CombatCallbacks,
    isSuper = false,
  ): void {
    if (unit.inSafeZone || this.weaponsDisabled) return;
    unit.rig.rocketPodPoint.getWorldPosition(_vA);
    unit.rig.turretPitchPivot.getWorldQuaternion(_quatA);
    _vB.set(0, isSuper ? 0.14 : 0.08, 1).applyQuaternion(_quatA).normalize();

    const speed = isSuper ? 88 : 74;
    const lockedReady = unit.lockProgress >= 0.99 && unit.lockTargetId !== null;
    const targetId = lockedReady ? unit.lockTargetId : unit.targetId;
    const powerMult = 1 + unit.rocketBoostPct / 100 + unit.gunsLevel * 0.05 + unit.superNovaLevel * 0.18;
    const precNorm = computeLockPrecisionPct(unit.vehicle.speedAbs) / 100;
    const magnetHomingMult = 1 + unit.magnetLevel * 0.12;
    const homingBonus =
      (lockedReady ? (unit.lockStationary ? STEADY_LOCK_BONUS * 1.65 : 1.0 + precNorm * 0.25) : 0.45) *
      magnetHomingMult;
    const precisePath = lockedReady && unit.lockStationary;

    let baseDirX = _vB.x;
    let baseDirY = _vB.y;
    let baseDirZ = _vB.z;
    if (lockedReady && targetId !== null) {
      const tgt = this.units[targetId];
      if (tgt && tgt.alive) {
        const lead = computeLeadInterceptPoint(
          _vA.x, _vA.y, _vA.z, speed,
          tgt.vehicle.posX, tgt.vehicle.posY + 0.65, tgt.vehicle.posZ,
          tgt.vehicle.velX, tgt.vehicle.velY, tgt.vehicle.velZ,
          unit.lockStationary ? 3 : 1,
        );
        const ldx = lead.x - _vA.x;
        const ldy = lead.y - _vA.y;
        const ldz = lead.z - _vA.z;
        const llen = Math.hypot(ldx, ldy, ldz) || 1;
        baseDirX = ldx / llen;
        baseDirY = ldy / llen;
        baseDirZ = ldz / llen;
      }
    }

    // Multishot launches fanned salvos of rockets from the same launcher!
    const rocketCount = isSuper
      ? 1 + Math.min(2, Math.floor(unit.multishotLevel / 4))
      : 1 + Math.min(4, Math.floor((unit.multishotLevel + 1) / 3));
    const fanAngleStep = isSuper ? 0.11 : 0.085;
    const rightX = Math.cos(unit.vehicle.yaw + unit.turretYaw);
    const rightZ = -Math.sin(unit.vehicle.yaw + unit.turretYaw);
    let launchedAny = false;

    for (let rIdx = 0; rIdx < rocketCount; rIdx++) {
      const slot = this.rockets.find((r) => !r.active);
      if (!slot) break;
      launchedAny = true;

      const offsetIdx = rIdx - (rocketCount - 1) * 0.5;
      const fanAng = offsetIdx * fanAngleStep;
      const cosF = Math.cos(fanAng);
      const sinF = Math.sin(fanAng);
      const dirX = baseDirX * cosF - baseDirZ * sinF;
      const dirZ = baseDirX * sinF + baseDirZ * cosF;
      const lateralOffset = offsetIdx * 0.52;

      slot.active = true;
      slot.ownerId = unit.profile.id;
      slot.weapon = unit.profile.weapon;
      slot.x = _vA.x + rightX * lateralOffset;
      slot.y = _vA.y + (isSuper ? 0.3 : 0);
      slot.z = _vA.z + rightZ * lateralOffset;
      slot.vx = dirX * speed;
      slot.vy = baseDirY * speed + (lockedReady ? (isSuper ? 1.8 : 0.9) : isSuper ? 5.6 : 2.5);
      slot.vz = dirZ * speed;
      slot.life = isSuper ? 4.4 : 3.4;
      slot.smokeTimer = 0;
      slot.blastColor = isSuper ? 0xffbb22 : unit.profile.blastColor;
      slot.blastSecondary = isSuper ? 0xffffff : unit.profile.blastSecondary;
      slot.scorchHex = unit.profile.scorchHex;
      slot.comicWord = isSuper ? 'SUPER!' : rocketCount > 1 ? 'SALVO!' : unit.profile.comicWord;
      slot.targetId = targetId;
      slot.isSuper = isSuper;
      slot.powerMult = rocketCount > 1 ? powerMult * (rIdx === 0 ? 1.0 : 0.8) : powerMult;
      slot.homingBonus = homingBonus;
      slot.precisePath = precisePath;

      (slot.flameMesh.material as THREE.MeshBasicMaterial).color.setHex(slot.blastColor);
      slot.mesh.scale.setScalar(isSuper ? 3.45 : 1.25);
      slot.mesh.position.set(slot.x, slot.y, slot.z);
      _vC.set(slot.x + dirX, slot.y + baseDirY, slot.z + dirZ);
      slot.mesh.lookAt(_vC);
      slot.mesh.visible = true;
      slot.shadowMesh.visible = true;
    }

    if (!launchedAny) return;
    unit.lockProgress = 0;
    unit.lockQueuedWeapon = null;
    unit.rig.loadingRocket.visible = false;

    if (isSuper) {
      unit.superRocketCooldown = SUPER_ROCKET_COOLDOWN;
      unit.wantFireSuper = false;
      if (unit.profile.id === 0) {
        this.statusBanner = 'SUPER ROCKET LAUNCHED';
        this.statusBannerTimer = 2.0;
      }
    } else {
      const cdScale = unit.weaponTier === 3 ? 0.68 : unit.weaponTier === 2 ? 0.84 : 1.0;
      unit.powerCooldown = unit.profile.powerCooldown * cdScale;
      unit.wantFirePower = false;
    }

    // Backblast smoke cloud behind the rocket pod (skipped when off-screen!)
    if (this.isPointVisible(_vA.x, _vA.y, _vA.z, 8)) {
      const puffCount = isSuper ? 6 : 4;
      for (let i = 0; i < puffCount; i++) {
        emitCustomParticle(
          daemons,
          _vA.x - _vB.x * 0.8, _vA.y, _vA.z - _vB.z * 0.8,
          -_vB.x * (6 + Math.random() * 10) + (Math.random() - 0.5) * 5,
          1.2 + Math.random() * 2.8,
          -_vB.z * (6 + Math.random() * 10) + (Math.random() - 0.5) * 5,
          isSuper ? 0.95 : 0.45,
          isSuper ? 0.58 : 0.4,
          isSuper ? 0.16 : 0.34,
          (isSuper ? 2.2 : 1.4) + Math.random() * 0.9,
          0.75 + Math.random() * 0.55,
          2.2,
          -0.4,
          isSuper ? 5 : 6,
        );
      }
    }

    const player = this.units[0];
    const dist = player ? Math.hypot(unit.vehicle.posX - player.vehicle.posX, unit.vehicle.posZ - player.vehicle.posZ) : 0;
    if (isSuper && callbacks.onSuperRocket) {
      callbacks.onSuperRocket(unit.profile.id === 0, dist, unit.vehicle.posX, unit.vehicle.posZ);
    } else {
      callbacks.onRocketLaunch(unit.profile.id === 0, dist, unit.vehicle.posX, unit.vehicle.posZ);
    }
  }

  private spawnDebris(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    scale = 1.0,
  ): void {
    if (!this.isPointVisible(x, y, z, 10)) return;
    const slot = this.debris.find((d) => !d.active);
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.rx = Math.random() * Math.PI;
    slot.ry = Math.random() * Math.PI;
    slot.rz = Math.random() * Math.PI;
    slot.vrx = (Math.random() - 0.5) * 14;
    slot.vry = (Math.random() - 0.5) * 14;
    slot.vrz = (Math.random() - 0.5) * 14;
    slot.life = 4.5 + Math.random() * 2.5;
    slot.maxLife = slot.life;
    slot.bounces = 0;
    (slot.mesh.material as THREE.MeshStandardMaterial).color.setHex(colorHex);
    slot.mesh.scale.setScalar(scale * (0.75 + Math.random() * 0.6));
    slot.mesh.position.set(x, y, z);
    slot.mesh.visible = true;
  }

  /**
   * Triggers a majestic comic-style HYPER EXPLOSION with:
   * - Black-outlined faceted starburst shell + inner blazing core
   * - Dual shockwave torus rings + weapon-unique energy bolts/spikes
   * - Comic action callout billboard sprite ("KABOOM!", "ZAP-BOOM!", etc.)
   * - Super-complicated 100+ particle storm (sparks, fire variations, billowing smoke, surface dust!)
   * - Real-time terrain crater deformation & scorched charcoal ground!
   */
  public triggerHyperExplosion(
    x: number,
    y: number,
    z: number,
    ownerId: number,
    weapon: PowerWeaponType,
    radius: number,
    damage: number,
    daemons: DaemonSystemState,
    terrain: TerrainData,
    callbacks: CombatCallbacks,
    deformTerrain = true,
    isSuperHit = false,
  ): void {
    const profile = COMBAT_PROFILES[ownerId] ?? COMBAT_PROFILES[0];
    const groundY = sampleTerrainHeight(terrain, x, z);
    const impactY = Math.max(groundY + 0.35, y);

    // 1. Deform real terrain heightfield + scorch vertices!
    if (deformTerrain) {
      const craterR = Math.max(4.5, radius * 0.68);
      const craterD = Math.min(2.6, 0.95 + radius * 0.085);
      const bounds = deformTerrainCrater(terrain, x, z, craterR, craterD);
      callbacks.onCrater(bounds, profile.scorchHex);
      this.cratersCount++;
    }

    // 2. Skip purely visual explosion shells, dynamic light, particles & debris when completely off-screen!
    const blastVisible = this.isPointVisible(x, impactY, z, radius * 1.65);
    if (blastVisible) {
      // Far-away blasts skip the four big additive shells (pure fill-rate cost at that size on screen)
      // and keep only the GPU particle burst; the flash light is reserved for nearby blasts.
      const camD = this.camDist(x, impactY, z);
      const slot = camD < 300 + radius * 6 ? this.explosions.find((e) => !e.active) : undefined;
      if (slot) {
        slot.active = true;
        slot.weapon = weapon;
        slot.x = x;
        slot.y = impactY;
        slot.z = z;
        slot.age = 0;
        slot.duration = weapon === 'emp' ? 1.55 : 2.05;
        slot.scaleMax = radius * 0.82;
        slot.group.position.set(x, impactY, z);
        slot.group.rotation.y = Math.random() * Math.PI * 2;
        (slot.coreBall.material as THREE.MeshBasicMaterial).color.setHex(
          weapon === 'emp' ? 0xf0fcff : weapon === 'acid' ? 0xeeff9e : 0xfff6d4,
        );
        (slot.fireBall.material as THREE.MeshBasicMaterial).color.setHex(
          weapon === 'emp' ? 0x26c6ff : weapon === 'acid' ? 0x8cff2a : 0xff5a14,
        );
        (slot.shockDome.material as THREE.MeshBasicMaterial).color.setHex(
          weapon === 'emp' ? 0x6ce8ff : weapon === 'acid' ? 0x9ce645 : 0xf0cca0,
        );
        (slot.groundRing.material as THREE.MeshBasicMaterial).color.setHex(
          weapon === 'emp' ? 0x3ecfff : weapon === 'acid' ? 0x8cff2a : 0xff8b2e,
        );
        slot.emberGroup.visible = weapon === 'emp';
        if (slot.flashLight) {
          slot.flashLight.color.setHex(
            weapon === 'emp' ? 0x66e0ff : weapon === 'acid' ? 0x9eff33 : 0xff8824,
          );
          slot.flashLight.userData.lit = camD < 190;
          slot.flashLight.intensity = camD < 190 ? 135 : 0;
        }
        slot.group.visible = true;
      }

      // 3. Optimized explosion particles: 50% fewer particles & tighter distribution radius for clean GPU perf!
      const cMain = _tmpCol.setHex(profile.blastColor);
      const mr = cMain.r, mg = cMain.g, mb = cMain.b;
      const cSec = _tmpCol.setHex(profile.blastSecondary);
      const sr = cSec.r, sg = cSec.g, sb = cSec.b;
      const surf = sampleTerrain(terrain, x, z).surface;
      const sp = SURFACE_PROPS[surf];

      // Layer A: Compact rolling firestorm (50% reduced count & spread)
      for (let i = 0; i < 9; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.54;
        const spd = (3.5 + Math.random() * 12) * (radius / 10);
        const hotMix = Math.random();
        const fr = hotMix > 0.6 ? 1.0 : hotMix > 0.25 ? mr : Math.min(1, mr * 0.8);
        const fg = hotMix > 0.6 ? 0.94 : hotMix > 0.25 ? mg : mg * 0.45;
        const fb = hotMix > 0.6 ? 0.68 : hotMix > 0.25 ? mb : mb * 0.16;
        emitCustomParticle(
          daemons,
          x + (Math.random() - 0.5) * 1.1,
          impactY + Math.random() * 0.9,
          z + (Math.random() - 0.5) * 1.1,
          Math.cos(theta) * Math.sin(phi) * spd,
          Math.cos(phi) * spd * 1.08 + 2.6,
          Math.sin(theta) * Math.sin(phi) * spd,
          weapon === 'emp' || weapon === 'acid' ? (hotMix > 0.45 ? mr : sr) : fr,
          weapon === 'emp' || weapon === 'acid' ? (hotMix > 0.45 ? mg : sg) : fg,
          weapon === 'emp' || weapon === 'acid' ? (hotMix > 0.45 ? mb : sb) : fb,
          3.4 + Math.random() * 3.2,
          0.5 + Math.random() * 0.52,
          1.8,
          weapon === 'acid' ? -1.6 : -3.1,
          5,
        );
      }

      // Layer B: Tight soot mushroom cloud (50% reduced count & spread)
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 5.2;
        const shade = 0.06 + Math.random() * 0.14;
        const tintG = weapon === 'acid' ? 0.22 : 0;
        const tintB = weapon === 'emp' ? 0.15 : 0;
        emitCustomParticle(
          daemons,
          x + Math.cos(a) * (Math.random() * 1.4),
          impactY + 0.9 + Math.random() * 1.5,
          z + Math.sin(a) * (Math.random() * 1.4),
          Math.cos(a) * spd,
          5.2 + Math.random() * 7.5,
          Math.sin(a) * spd,
          shade + (weapon === 'napalm' ? 0.08 : 0),
          shade + tintG,
          shade + tintB,
          3.9 + Math.random() * 3.4,
          1.3 + Math.random() * 1.15,
          1.0,
          -2.1,
          6,
        );
      }

      // Layer C: Radial shockwave dust ejecta (50% reduced count & spread)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.random() * 0.2;
        const spd = 7.5 + Math.random() * 8.5;
        emitCustomParticle(
          daemons,
          x + Math.cos(a) * 1.0,
          groundY + 0.35,
          z + Math.sin(a) * 1.0,
          Math.cos(a) * spd,
          1.8 + Math.random() * 3.8,
          Math.sin(a) * spd,
          sp.particleColor[0],
          sp.particleColor[1],
          sp.particleColor[2],
          2.8 + Math.random() * 2.0,
          0.85 + Math.random() * 0.52,
          1.8,
          3.2,
          0,
        );
      }

      // Layer D: Ballistic sparks (50% reduced count & spread)
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 6.5 + Math.random() * 15;
        emitCustomParticle(
          daemons,
          x, impactY + 0.5, z,
          Math.cos(a) * spd,
          6 + Math.random() * 9.5,
          Math.sin(a) * spd,
          sr, sg, sb,
          0.58 + Math.random() * 0.4,
          0.58 + Math.random() * 0.42,
          0.5,
          18.0,
          1,
        );
      }

      // Physical flying 3D fragments (50% reduced count)
      const fragCount = Math.min(4, Math.max(2, Math.round(radius * 0.28)));
      for (let i = 0; i < fragCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 5.5 + Math.random() * 10.5;
        this.spawnDebris(
          x + Math.cos(a) * 0.6,
          impactY + 0.5,
          z + Math.sin(a) * 0.6,
          Math.cos(a) * spd,
          7 + Math.random() * 8.5,
          Math.sin(a) * spd,
          i % 2 === 0 ? 0x2b241f : profile.blastColor,
          0.6 + Math.random() * 0.45,
        );
      }
    }

    // 4. Blast impulse + hyper-realistic damage + rare crew ejection (reduced 90%!)
    for (const unit of this.units) {
      if (!unit.alive) continue;
      const dx = unit.vehicle.posX - x;
      const dy = unit.vehicle.posY - impactY;
      const dz = unit.vehicle.posZ - z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > radius) continue;

      const rawFalloff = 1 - dist / radius;
      // Direct/near hits (< 4.6m) keep full 1.0 impact so 2 front/rear rockets or 4 side rockets always KO cleanly!
      const falloff = dist < 4.6 ? 1.0 : Math.max(0, rawFalloff);
      const blastDmg = damage * falloff;
      const nx = dx / Math.max(0.1, dist);
      const nz = dz / Math.max(0.1, dist);
      // Heavy dramatic rocket knockback + upward launch + tumbling spin!
      const isBigBlast = isSuperHit || radius > 20;
      const blastAttacker = this.units[ownerId];
      const kbBoost = 1 + (blastAttacker?.blastLevel ?? 0) * 0.12;
      const horizKick = (isBigBlast ? 58.0 : 42.0) * falloff * kbBoost;
      const upKick = (isBigBlast ? 28.0 : 22.5) * falloff * kbBoost;
      const spinMult = isBigBlast ? 1.35 : 1.0;
      unit.vehicle.velX += nx * horizKick;
      unit.vehicle.velZ += nz * horizKick;
      unit.vehicle.velY += upKick;
      if (isBigBlast && falloff > 0.12) {
        // Super hit triggers a guaranteed random vehicle rollover & timed recovery period!
        const rollDir = Math.random() < 0.5 ? -1 : 1;
        if (Math.abs(unit.vehicle.roll) < 0.92) {
          unit.vehicle.roll = rollDir * (0.95 + Math.random() * 0.55);
        }
        unit.vehicle.rollVel += rollDir * (10.5 + Math.random() * 6.5) * (0.6 + falloff * 0.4);
        unit.vehicle.pitchVel += (Math.random() - 0.5) * 11.0 * (0.55 + falloff * 0.45);
        unit.rolloverRecoveryTimer = Math.max(unit.rolloverRecoveryTimer, 2.5 + Math.random() * 2.0);
        if (unit.profile.id === 0) {
          this.statusBanner = 'SUPER HIT — ROLLOVER RECOVERY';
          this.statusBannerTimer = 2.8;
        }
      } else {
        unit.vehicle.rollVel += (Math.random() - 0.5) * falloff * 10.5 * spinMult;
        unit.vehicle.pitchVel += (Math.random() - 0.5) * falloff * 8.8 * spinMult;
      }
      unit.vehicle.landingImpact = Math.max(unit.vehicle.landingImpact, falloff);

      const stAttacker = ownerId <= -100 ? this.stations[-100 - ownerId] : undefined;
      const attacker = ownerId >= 0 ? this.units[ownerId] : undefined;
      const attackerTeam = stAttacker ? stAttacker.owner : attacker?.profile.team;
      const sameTeam = attackerTeam !== undefined && attackerTeam === unit.profile.team;
      if (unit.profile.id !== ownerId && !sameTeam) {
        this.applyDamage(unit, blastDmg, x, impactY, z, ownerId, weapon.toUpperCase(), daemons, callbacks);
      } else if (unit.profile.id === ownerId) {
        // Light self-splash only if point-blank
        this.applyDamage(unit, blastDmg * 0.14, x, impactY, z, ownerId, weapon.toUpperCase(), daemons, callbacks);
      }

      // Extremely rare crew ejection (only near-direct massive blast + 10% roll!)
      this.maybeEjectCrew(unit, falloff, x, z);
    }

    // Blast damage against enemy Power Station superstructures (team-siege breach mechanic!)
    for (const st of this.stations) {
      if (st.owner === 'neutral') continue;
      if (ownerId <= -100) continue; // Defense station rockets never damage friendly or rival stations
      const dSt = Math.hypot(st.x - x, st.z - z);
      if (dSt <= radius + st.radius * 0.65) {
        const fSt = Math.max(0.25, 1 - dSt / (radius + st.radius * 0.65));
        this.damageStationSuperstructure(st, damage * fSt * 1.1, ownerId, daemons, terrain, callbacks);
      }
    }

    callbacks.onExplosion(x, impactY, z, Math.min(1, radius / 13), weapon);
  }

  private playerProtected = false;
  private playerFullStopLock = false;
  private linkedEscortIds: Set<number> = new Set();
  private soloSiegeWarnTimer = 0;

  public setPlayerProtected(protectedZone: boolean): void {
    this.playerProtected = protectedZone;
  }

  public setPlayerFullStopLock(locked: boolean): void {
    this.playerFullStopLock = locked;
  }

  public setLinkedEscortIds(ids: number[]): void {
    this.linkedEscortIds = new Set(ids);
  }

  public getUnitMagnifier(unitId: number): WeaponsMagnifierSnapshot {
    const unit = this.units[unitId];
    if (!unit) {
      return computeWeaponsMagnifier(createInitialStationLevels(), []);
    }
    const cached = this.magnifierCache.get(unitId);
    if (cached && cached.until > this.flagWaveTime) return cached.snapshot;
    const mates: StationLevels[] = [];
    for (const other of this.units) {
      if (!other.alive || other.profile.id === unitId) continue;
      if (other.profile.team !== unit.profile.team) continue;
      const d = Math.hypot(
        other.vehicle.posX - unit.vehicle.posX,
        other.vehicle.posZ - unit.vehicle.posZ,
      );
      const isEscort = unitId === 0 && this.linkedEscortIds.has(other.profile.id);
      if (d <= 125 || isEscort) {
        mates.push(other.stationLevels);
      }
    }
    const snapshot = computeWeaponsMagnifier(unit.stationLevels, mates);
    this.magnifierCache.set(unitId, { snapshot, until: this.flagWaveTime + RETARGET_SEC });
    return snapshot;
  }

  public getStationTurretsTotal(): number {
    let total = 0;
    for (const s of this.stations) total += s.turretLevel;
    return total;
  }

  public getNearestEnemyStationSiege(): {
    name: string;
    owner: TeamId;
    turretLevel: number;
    hp: number;
    maxHp: number;
    allyCount: number;
    shieldedSolo: boolean;
    distM: number;
    armorPct: number;
    damageDealt: number;
    damageTaken: number;
    activeLocks: number;
    kills: number;
    weaponLabel: string;
    overheated: boolean;
  } | null {
    const player = this.units[0];
    if (!player) return null;
    let best: ArenaStationRuntime | null = null;
    let bestDist = 145;
    for (const s of this.stations) {
      if (s.owner === 'neutral' || s.owner === player.profile.team) continue;
      const d = Math.hypot(s.x - player.vehicle.posX, s.z - player.vehicle.posZ);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    if (!best || best.owner === 'neutral') return null;
    return {
      name: best.name,
      owner: best.owner,
      turretLevel: best.turretLevel,
      hp: Math.round(best.structureHp),
      maxHp: Math.round(best.maxStructureHp),
      allyCount: best.siegeAllies,
      shieldedSolo: best.siegeAllies < 2,
      distM: Math.round(bestDist),
      armorPct: Math.round((1 - computeStationArmorMult(best.turretLevel)) * 100),
      damageDealt: Math.round(best.damageDealt),
      damageTaken: Math.round(best.damageTaken),
      activeLocks: best.activeLocks,
      kills: best.kills,
      weaponLabel: getStationWeapon(best.type).label,
      overheated: best.overheatTimer > 0,
    };
  }

  public getNearestPowerStationReport(): {
    name: string;
    owner: TeamId | 'neutral';
    isFriendly: boolean;
    turretLevel: number;
    hp: number;
    maxHp: number;
    armorPct: number;
    shotsFired: number;
    hitsLanded: number;
    damageDealt: number;
    damageTaken: number;
    kills: number;
    activeLocks: number;
    lastTargetName: string | null;
    lastRangeBand: 'CLOSE' | 'MID' | 'LONG' | 'IDLE';
    distM: number;
    threatLevel: TurretThreatColor;
    decodedCooldownSec: number;
    weaponLabel: string;
    overheated: boolean;
    heatPct: number;
  } | null {
    const player = this.units[0];
    if (!player) return null;
    let best: ArenaStationRuntime | null = null;
    let bestDist = 175;
    for (const s of this.stations) {
      if (!(s.type.startsWith('power_') || s.type === 'upgrade')) continue;
      const d = Math.hypot(s.x - player.vehicle.posX, s.z - player.vehicle.posZ);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    if (!best) return null;
    return {
      name: best.name,
      owner: best.owner,
      isFriendly: best.owner === player.profile.team,
      turretLevel: best.turretLevel,
      hp: Math.round(best.structureHp),
      maxHp: Math.round(best.maxStructureHp),
      armorPct: Math.round((1 - computeStationArmorMult(best.turretLevel)) * 100),
      shotsFired: best.shotsFired,
      hitsLanded: best.hitsLanded,
      damageDealt: Math.round(best.damageDealt),
      damageTaken: Math.round(best.damageTaken),
      kills: best.kills,
      activeLocks: best.activeLocks,
      lastTargetName: best.lastTargetName,
      lastRangeBand: best.lastRangeBand,
      distM: Math.round(bestDist),
      threatLevel: best.threatLevel,
      decodedCooldownSec: Math.ceil(best.decodedDisableTimer),
      weaponLabel: getStationWeapon(best.type).label,
      overheated: best.overheatTimer > 0,
      heatPct: Math.round(best.weaponHeat * 100),
    };
  }

  private damageStationSuperstructure(
    st: ArenaStationRuntime,
    rawDmg: number,
    attackerId: number,
    daemons: DaemonSystemState,
    terrain: TerrainData,
    callbacks: CombatCallbacks,
  ): void {
    if (st.owner === 'neutral' || rawDmg <= 0) return;
    const attacker = this.units[attackerId];
    if (!attacker || attacker.profile.team === st.owner) return;
    st.attackerHeat.set(attackerId, (st.attackerHeat.get(attackerId) ?? 0) + rawDmg);

    // Count attacking teammates near the station superstructure (within 125m)
    let allySiegeCount = 0;
    for (const u of this.units) {
      if (!u.alive || u.profile.team !== attacker.profile.team) continue;
      if (Math.hypot(u.vehicle.posX - st.x, u.vehicle.posZ - st.z) <= 125) {
        allySiegeCount += 1;
      }
    }
    st.siegeAllies = allySiegeCount;
    const mag = this.getUnitMagnifier(attackerId);
    const { finalDamage, shieldedSolo } = computeSuperstructureSiegeDamage(
      rawDmg,
      allySiegeCount,
      mag.siegeMultiplier,
    );
    // Higher powerstation skill increases turret armor plating, making it much harder to kill!
    const armorMult = computeStationArmorMult(st.turretLevel);
    const appliedDmg = finalDamage * armorMult;
    st.damageTaken += appliedDmg;
    st.structureHp = Math.max(0, st.structureHp - appliedDmg);
    st.siegeFlash = shieldedSolo ? 1.0 : 0.65;
    st.repairDelay = STATION_REPAIR_DELAY_SEC;

    if (shieldedSolo && attackerId === 0 && this.soloSiegeWarnTimer <= 0) {
      this.soloSiegeWarnTimer = 3.2;
      this.statusBanner = `AEGIS SHIELD! CALL TEAMMATES TO BREACH ${st.name.toUpperCase()} (${allySiegeCount}/2+)`;
      this.statusBannerTimer = 3.0;
    }

    if (st.structureHp <= 0) {
      const destroyedTeam = st.owner;
      const winTeam = attacker.profile.team;
      const baseTurretLv = st.type.startsWith('power_') || st.type === 'upgrade' ? 1 : 0;
      const resetHp = computeStationMaxHp(baseTurretLv);
      st.owner = 'neutral';
      st.captureProgress = 0;
      st.turretLevel = baseTurretLv;
      st.maxStructureHp = resetHp;
      st.structureHp = resetHp;
      st.siegeFlash = 0;
      st.weaponHeat = 0;
      st.overheatTimer = 0;
      st.shotsFired = 0;
      st.hitsLanded = 0;
      st.damageDealt = 0;
      st.damageTaken = 0;
      st.kills = 0;
      st.activeLocks = 0;
      st.lastTargetName = null;
      st.lastRangeBand = 'IDLE';
      st.threatLevel = 'green';
      st.decodedDisableTimer = 0;
      this.awardPoints(winTeam, 3);
      this.announce(`${getTeamDisplayName(winTeam)} BREACHED ${st.name.toUpperCase()} (+3 PTS · TURRETS RESET)`, 4.0);
      this.triggerHyperExplosion(st.x, st.y + 3.2, st.z, attackerId, 'nova', 24, 65, daemons, terrain, callbacks, true);
      if (destroyedTeam === 'alpha') callbacks.onCapture?.(winTeam, st.name);
      else callbacks.onCapture?.(winTeam, st.name);
    }
  }

  public applyDamage(
    unit: CombatUnit,
    amount: number,
    hitX: number,
    hitY: number,
    hitZ: number,
    attackerId: number,
    weaponLabel: string,
    daemons: DaemonSystemState,
    callbacks: CombatCallbacks,
  ): void {
    if (!unit.alive || amount <= 0) return;
    if (unit.profile.id === 0 && this.playerProtected) return;
    if (unit.inSafeZone) return; // the garage is a no-fire zone for everyone

    // 4v4 CTF RULE: If a player/bot carrying the flag gets hit by ANY enemy attack,
    // they INSTANTLY EXPLODE and the flag returns straight back to the center pedestal!
    const attackerUnit = this.units[attackerId];
    const isEnemyHit = attackerUnit && attackerUnit.profile.team !== unit.profile.team;
    const isFlagCarrierHit =
      isEnemyHit && this.isUnitCarryingFlag(unit.profile.id) !== null;

    // Determine hit direction in local buggy frame BEFORE applying damage so front/back take more & sides take less!
    const relXPre = hitX - unit.vehicle.posX;
    const relZPre = hitZ - unit.vehicle.posZ;
    const sinYPre = Math.sin(unit.vehicle.yaw);
    const cosYPre = Math.cos(unit.vehicle.yaw);
    const localFwdPre = relXPre * sinYPre + relZPre * cosYPre;
    const localRightPre = relXPre * cosYPre - relZPre * sinYPre;
    const isHighHitPre = hitY > unit.vehicle.posY + 0.92;
    const armorZone = computeDirectionalArmorMultiplier(localFwdPre, localRightPre, isHighHitPre);
    unit.lastHitZone = armorZone.zone;
    unit.lastHitZoneTimer = 2.1;

    // Critical internal subsystem hit bonus (exposed damaged fuel tank or ammo rack!)
    const dPre = unit.parts.detailed;
    let critLabel: string | null = null;
    let critMult = 1.0;
    if (isEnemyHit && amount >= 10) {
      if (armorZone.zone === 'rear' && dPre.fuelTank < 36) {
        critMult = 1.25;
        critLabel = 'FUEL TANK';
      } else if (isHighHitPre && dPre.ammoRack < 32) {
        critMult = 1.25;
        critLabel = 'AMMO RACK';
      } else if (armorZone.zone === 'front' && dPre.radiator < 25) {
        critMult = 1.15;
        critLabel = 'RADIATOR';
      }
    }

    // Flag carriers take 1.35x bonus damage; front/back take more damage, sides take less.
    // Level 6 full white gunner protection dome makes stationary vehicles 5x harder to damage (0.2x)!
    // Shield Array station further reduces incoming damage by up to 45% (0.55x at Lv 10)!
    // Optics Bay boosts critical/weak-zone hits (front, rear, roof); EMP Coil slows & disrupts enemy lock!
    const opticsCritBoost =
      isEnemyHit && attackerUnit && attackerUnit.critLevel > 0 && armorZone.zone !== 'side'
        ? 1 + attackerUnit.critLevel * 0.06
        : 1.0;
    if (isEnemyHit && attackerUnit && attackerUnit.empLevel > 0) {
      unit.empSlowTimer = Math.max(unit.empSlowTimer, 1.4 + attackerUnit.empLevel * 0.25);
      if (unit.lockProgress > 0) {
        unit.lockProgress = Math.max(0, unit.lockProgress - 0.055 * attackerUnit.empLevel);
      }
    }

    const stationaryDomeArmor =
      unit.upgradeLevel >= 6 && !unit.vehicle.airborne && unit.vehicle.speedAbs < 1.5;
    const shieldMitigation = Math.max(0.32, 1 - unit.shieldLevel * 0.045 - unit.superTitanLevel * 0.035);
    const circleDefenseMult = this.circleLockActive && unit.profile.team === 'alpha' ? 0.35 : 1.0;
    const fullStopShieldMult = unit.profile.id === 0 && this.playerFullStopLock ? 0.18 : 1.0;
    const fullStopPowerMult = attackerId === 0 && this.playerFullStopLock ? FULL_STOP_POWER_MULT : 1.0;
    const magMult =
      isEnemyHit && attackerId >= 0 && attackerUnit
        ? this.getUnitMagnifier(attackerId).multiplier
        : 1.0;
    const battleMult = isEnemyHit && attackerUnit ? this.getAttackMultiplier(attackerUnit) : 1.0;
    const lockdownArmor = unit.lockdownTimer > 0 ? 1 / LOCKDOWN_POWER_MULT : 1.0;
    const effectiveDmg =
      amount *
      battleMult *
      lockdownArmor *
      fullStopPowerMult *
      magMult *
      armorZone.mult *
      critMult *
      opticsCritBoost *
      (isFlagCarrierHit ? 1.35 : 1.0) *
      (stationaryDomeArmor ? 0.2 : 1.0) *
      shieldMitigation *
      circleDefenseMult *
      fullStopShieldMult;
    unit.hp = Math.max(0, unit.hp - effectiveDmg);
    unit.parts.hull = Math.round((unit.hp / unit.maxHp) * 100);
    if (attackerId <= -100) {
      const stIdx = -100 - attackerId;
      const srcSt = this.stations.find((s) => s.id === stIdx);
      if (srcSt) {
        srcSt.hitsLanded += 1;
        srcSt.damageDealt += effectiveDmg;
      }
    }
    unit.lastAttackerId = attackerId;
    unit.lastHitTimer = 7.0;
    unit.damageFlash = critMult > 1 ? 0.28 : 0.16;
    if (critLabel && (attackerId === 0 || unit.profile.id === 0)) {
      this.statusBanner =
        attackerId === 0
          ? `CRITICAL · ${unit.profile.name.toUpperCase()} ${critLabel}!`
          : `WARNING · ${critLabel} CRITICAL!`;
      this.statusBannerTimer = 2.0;
    }

    // Bullet hits visibly rip spinning metallic car fragments off the buggy, reduce aim by 1% per bullet, + kinetic nudge!
    if (weaponLabel === 'MG') {
      if (isEnemyHit) {
        unit.aimPenaltyPct = Math.min(85, unit.aimPenaltyPct + 1);
        unit.aimRecoveryDelay = 5.5;
      }
      const shardCount = Math.random() < 0.65 ? 2 : 1;
      for (let i = 0; i < shardCount; i++) {
        this.spawnDebris(
          hitX,
          hitY,
          hitZ,
          (Math.random() - 0.5) * 16 + unit.vehicle.velX * 0.25,
          5.5 + Math.random() * 8.5,
          (Math.random() - 0.5) * 16 + unit.vehicle.velZ * 0.25,
          i === 0 ? unit.profile.liveryNum : 0x3b4048,
          0.42 + Math.random() * 0.36,
        );
      }
      const kdx = unit.vehicle.posX - hitX;
      const kdz = unit.vehicle.posZ - hitZ;
      const klen = Math.hypot(kdx, kdz) || 1;
      unit.vehicle.velX += (kdx / klen) * 1.1;
      unit.vehicle.velZ += (kdz / klen) * 1.1;
    }

    // Determine which structural zone took the hit in buggy's local frame
    const relX = hitX - unit.vehicle.posX;
    const relZ = hitZ - unit.vehicle.posZ;
    const sinY = Math.sin(unit.vehicle.yaw);
    const cosY = Math.cos(unit.vehicle.yaw);
    const localFwd = relX * sinY + relZ * cosY;
    const localRight = relX * cosY - relZ * sinY;

    let partBroken = false;
    const breakPart = (colorHex: number, px: number, py: number, pz: number) => {
      partBroken = true;
      for (let i = 0; i < 3; i++) {
        this.spawnDebris(
          px, py, pz,
          (Math.random() - 0.5) * 14,
          6 + Math.random() * 9,
          (Math.random() - 0.5) * 14,
          colorHex,
          1.15,
        );
      }
      callbacks.onPartBreak(unit.profile.id === 0);
    };

    const dParts = unit.parts.detailed;
    const hitPart = (k: CarPartKey, mult: number) => {
      dParts[k] = Math.max(0, Math.round(dParts[k] - amount * mult * 0.45));
    };

    // Machine-gun tire hits slow the struck vehicle for 10 seconds!
    if (
      weaponLabel === 'MG' &&
      ((hitY < unit.vehicle.posY + 0.58 && Math.abs(localRight) > 0.36) || Math.random() < 0.06)
    ) {
      const tireKey: CarPartKey =
        localFwd >= 0 ? (localRight < 0 ? 'tireFL' : 'tireFR') : (localRight < 0 ? 'tireRL' : 'tireRR');
      hitPart(tireKey, 1.8);
      unit.tireSlowTimer = 10.0;
      unit.vehicle.tireSlowed = true;
      for (let i = 0; i < 6; i++) {
        emitCustomParticle(
          daemons,
          hitX, hitY, hitZ,
          (Math.random() - 0.5) * 9,
          2.5 + Math.random() * 4.5,
          (Math.random() - 0.5) * 9,
          i % 2 === 0 ? 0.16 : 0.96,
          i % 2 === 0 ? 0.15 : 0.65,
          i % 2 === 0 ? 0.14 : 0.18,
          0.55 + Math.random() * 0.35,
          0.38 + Math.random() * 0.24,
          1.4,
          8.0,
          i % 2 === 0 ? 6 : 5,
        );
      }
      if (unit.profile.id === 0) {
        this.statusBanner = 'TIRE HIT — SLOWED 10s!';
        this.statusBannerTimer = 2.4;
      }
    }

    if (hitY > unit.vehicle.posY + 0.92) {
      hitPart('turret', 1.6);
      hitPart('roofCage', 1.2);
      hitPart('ammoRack', 0.95);
      hitPart('windshield', 0.65);
      unit.parts.turret = dParts.turret;
      if (unit.parts.flagAttached && unit.parts.turret < 55) {
        unit.parts.flagAttached = false;
        unit.rig.flagMesh.visible = false;
        breakPart(unit.profile.liveryNum, unit.vehicle.posX, unit.vehicle.posY + 1.8, unit.vehicle.posZ - 0.8);
      }
    } else if (localFwd > 0.62) {
      const prev = unit.parts.hood;
      hitPart('frontBumper', 1.85);
      hitPart('hood', 1.9);
      hitPart('radiator', 1.35);
      hitPart('windshield', 0.75);
      hitPart(localRight < 0 ? 'tireFL' : 'tireFR', 1.15);
      unit.parts.hood = dParts.hood;
      if (prev > 0 && unit.parts.hood <= 0) {
        unit.rig.hoodMesh.visible = false;
        unit.rig.hoodStripe.visible = false;
        breakPart(0x22262c, hitX, hitY + 0.4, hitZ);
      }
    } else if (localFwd < -0.62) {
      hitPart('rearBumper', 1.7);
      hitPart('engine', 1.65);
      hitPart('exhaust', 1.5);
      hitPart('fuelTank', 1.2);
      hitPart('transmission', 0.95);
      hitPart(localRight < 0 ? 'tireRL' : 'tireRR', 1.1);
      unit.parts.engine = dParts.engine;
      if (unit.parts.spareTire && unit.parts.engine < 60) {
        unit.parts.spareTire = false;
        unit.rig.spareTire.visible = false;
        breakPart(0x28241e, unit.vehicle.posX, unit.vehicle.posY + 1.0, unit.vehicle.posZ - 0.9);
      }
    } else if (localRight < -0.22) {
      const prev = unit.parts.leftSide;
      hitPart('leftDoor', 1.85);
      hitPart('leftFender', 1.55);
      hitPart('fuelTank', 0.85);
      hitPart('transmission', 0.6);
      hitPart(localFwd > 0 ? 'tireFL' : 'tireRL', 1.05);
      unit.parts.leftSide = Math.round((dParts.leftDoor + dParts.leftFender) * 0.5);
      if (prev > 0 && unit.parts.leftSide <= 0) {
        unit.rig.leftSidePanel.visible = false;
        unit.rig.leftSideTrim.visible = false;
        breakPart(unit.profile.liveryNum, hitX, hitY, hitZ);
      }
    } else {
      const prev = unit.parts.rightSide;
      hitPart('rightDoor', 1.85);
      hitPart('rightFender', 1.55);
      hitPart('exhaust', 0.85);
      hitPart('transmission', 0.6);
      hitPart(localFwd > 0 ? 'tireFR' : 'tireRR', 1.05);
      unit.parts.rightSide = Math.round((dParts.rightDoor + dParts.rightFender) * 0.5);
      if (prev > 0 && unit.parts.rightSide <= 0) {
        unit.rig.rightSidePanel.visible = false;
        unit.rig.rightSideTrim.visible = false;
        breakPart(unit.profile.liveryNum, hitX, hitY, hitZ);
      }
    }
    // Splash minor structural stress to chassis components
    if (amount >= 18) {
      hitPart('roofCage', 0.35);
      hitPart('transmission', 0.4);
      hitPart('ammoRack', 0.3);
      hitPart('radiator', 0.3);
    }
    unit.parts.wheels = Math.round((dParts.tireFL + dParts.tireFR + dParts.tireRL + dParts.tireRR) * 0.25);

    // Metallic armor spark shower on visible impacts (skipped off-screen to save GPU!)
    if (this.isPointVisible(hitX, hitY, hitZ, 6)) {
      for (let i = 0; i < (partBroken ? 10 : 5); i++) {
        emitCustomParticle(
          daemons,
          hitX, hitY, hitZ,
          (Math.random() - 0.5) * 14,
          4 + Math.random() * 8,
          (Math.random() - 0.5) * 14,
          1.0, 0.72 + Math.random() * 0.25, 0.18,
          0.38 + Math.random() * 0.28,
          0.28 + Math.random() * 0.22,
          1.2,
          16.0,
          5,
        );
      }
    }

    callbacks.onArmorHit(unit.profile.id === 0, Math.min(1, amount / 18));

    // Scorch hull tint progressively as HP drops
    const wear = 1 - unit.hp / unit.maxHp;
    _tmpCol.setHex(unit.profile.liveryNum).lerp(new THREE.Color(0x1f1916), wear * 0.58);
    unit.rig.liveryMat.color.copy(_tmpCol);

    // Turret tilts slightly when battered
    if (unit.parts.turret < 45) {
      unit.rig.turretPitchPivot.rotation.z = (1 - unit.parts.turret / 45) * 0.22;
    }

    // Buggy destroyed! Launch into a ROLLING, BURNING WRECK with massive explosion + flying parts!
    if (unit.hp <= 0) {
      unit.alive = false;
      unit.deaths++;
      unit.respawnTimer = 4.6;
      // Keep wreck visible so it visibly rolls, bounces, and burns across the terrain!
      unit.rig.root.visible = true;
      unit.rig.contactShadow.visible = true;
      unit.rig.loadingRocket.visible = false;
      unit.rig.liveryMat.color.setHex(0x16110e);
      unit.rig.camoMat.color.setHex(0x201814);
      unit.lockProgress = 0;
      unit.lockTargetId = null;
      unit.lockQueuedWeapon = null;
      if (unit.profile.id === 0 && this.nukePhase !== 'in_flight') {
        this.nukePhase = 'ready';
        this.nukeTargetStationId = null;
        this.nukeLockSec = 0;
        this.nukeTickAccum = 0;
        this.nukeLockLine.visible = false;
        this.nukeTargetRing.visible = false;
        this.nukeTargetRingInner.visible = false;
      }
      const blastDirX = unit.vehicle.posX - hitX;
      const blastDirZ = unit.vehicle.posZ - hitZ;
      const blastLen = Math.hypot(blastDirX, blastDirZ) || 1;
      unit.wreckVelX = unit.vehicle.velX * 0.65 + (blastDirX / blastLen) * (7 + Math.random() * 6);
      unit.wreckVelY = Math.max(7.5, Math.abs(unit.vehicle.velY) + 8.5 + Math.random() * 5.0);
      unit.wreckVelZ = unit.vehicle.velZ * 0.65 + (blastDirZ / blastLen) * (7 + Math.random() * 6);
      unit.wreckRotVelX = (Math.random() - 0.5) * 6.5;
      unit.wreckRotVelY = (Math.random() - 0.5) * 4.0;
      unit.wreckRotVelZ = (Math.random() < 0.5 ? -1 : 1) * (5.5 + Math.random() * 4.5);
      unit.wreckSmokeTimer = 0;
      for (const c of unit.crew) {
        c.state = 'inside';
        c.mesh.visible = false;
      }

      // Shed ALL white armor modules & reset ALL levels/boosts back to zero on explosion!
      const lostWhiteLevel = Math.max(
        unit.upgradeLevel,
        unit.moduleLevels.sides > 0 ? 1 : 0,
        unit.moduleLevels.front > 0 ? 1 : 0,
        unit.moduleLevels.back > 0 ? 1 : 0,
        unit.moduleLevels.top > 0 ? 1 : 0,
        unit.moduleLevels.gunner > 0 ? 1 : 0,
      );
      if (lostWhiteLevel > 0) {
        const pieceCount = Math.min(22, 6 + unit.upgradeLevel * 2 + Math.floor((unit.moduleLevels.sides + unit.moduleLevels.front + unit.moduleLevels.back + unit.moduleLevels.top + unit.moduleLevels.gunner) * 0.2));
        for (let i = 0; i < pieceCount; i++) {
          const ang = (i / pieceCount) * Math.PI * 2 + Math.random() * 0.4;
          const outSpd = 6.5 + Math.random() * 11.5;
          const colHex =
            i % 4 === 0
              ? 0xf6f8fb
              : i % 4 === 1
                ? 0xdfe6ee
                : i % 4 === 2
                  ? 0xf6f8fb
                  : unit.profile.accentHex;
          this.spawnDebris(
            unit.vehicle.posX + Math.cos(ang) * 0.9,
            unit.vehicle.posY + 0.75 + Math.random() * 1.15,
            unit.vehicle.posZ + Math.sin(ang) * 0.9,
            Math.cos(ang) * outSpd + unit.vehicle.velX * 0.35,
            8.5 + Math.random() * 12.5,
            Math.sin(ang) * outSpd + unit.vehicle.velZ * 0.35,
            colHex,
            i < 6 ? 1.15 + Math.random() * 0.5 : 0.72 + Math.random() * 0.55,
          );
        }
      }
      unit.upgradeLevel = 0;
      unit.moduleLevels = createInitialModuleLevels();
      unit.stationLevels = createInitialStationLevels();
      unit.weaponTier = 1;
      unit.gunnerBoostPct = 0;
      unit.rocketBoostPct = 0;
      unit.speedBoostPct = 0;
      unit.gunsLevel = 0;
      unit.wheelsLevel = 0;
      unit.multishotLevel = 0;
      unit.jumpLevel = 0;
      unit.shieldLevel = 0;
      unit.reloadLevel = 0;
      unit.magnetLevel = 0;
      unit.regenLevel = 0;
      unit.empLevel = 0;
      unit.critLevel = 0;
      unit.blastLevel = 0;
      unit.superTitanLevel = 0;
      unit.superHyperLevel = 0;
      unit.superRailLevel = 0;
      unit.superNovaLevel = 0;
      unit.maxHp = 400;
      unit.empSlowTimer = 0;
      unit.baseHealing = false;
      unit.vehicle.speedMult = 1;
      unit.vehicle.gripMult = 1;
      unit.vehicle.suspensionMult = 1;
      unit.vehicle.jumpMult = 1;
      unit.domeSnapAnim = 0;
      unit.chargingStationType = null;
      unit.chargingStationName = null;
      unit.chargingStationId = null;
      unit.chargingPct = 0;
      unit.chargingTargetLevel = 0;
      unit.chargingDurationSec = 0;
      unit.chargingProgressSec = 0;
      if (unit.profile.id === 0) this.lastPlayerPowerUp = null;
      unit.rig.upgradeShells.gunnerDome.scale.setScalar(1);
      applyBuggyUpgradeVisuals(unit.rig, 0, unit.moduleLevels);
      applyBuggyPowerVisuals(unit.rig, {
        gunsLevel: 0,
        wheelsLevel: 0,
        multishotLevel: 0,
        jumpLevel: 0,
      });

      // If the flag carrier died/exploded -> IMMEDIATELY reset their carried flag to its flat pad!
      const droppedSide = this.isUnitCarryingFlag(unit.profile.id);
      const wasCarrier = droppedSide !== null;
      if (droppedSide) {
        this.flagStates[droppedSide] = 'home';
        this.flagCarriers[droppedSide] = null;
        this.flagPickupCooldowns[droppedSide] = 1.0;
        this.statusBanner = `${unit.profile.name.toUpperCase()} EXPLODED — ${getTeamDisplayName(droppedSide)} FLAG RETURNED!`;
        this.statusBannerTimer = 3.2;
        callbacks.onFlagReset?.();
      } else if (unit.profile.id === 0) {
        this.statusBanner = `DESTROYED BY ${weaponLabel} — ALL LEVELS RESET & ARMOR SHED`;
        this.statusBannerTimer = 3.6;
      }

      const killer = this.units[attackerId];
      if (killer && attackerId !== unit.profile.id && killer.profile.team !== unit.profile.team) {
        killer.kills++;
        this.awardPoints(killer.profile.team, KILL_POINTS);
      }
      const stationKiller = attackerId <= -100 ? this.stations.find((s) => s.id === -100 - attackerId) : undefined;
      if (stationKiller) {
        stationKiller.kills += 1;
        if (stationKiller.owner !== 'neutral' && stationKiller.owner !== unit.profile.team) {
          this.awardPoints(stationKiller.owner, KILL_POINTS);
        }
      }
      const kName = killer ? killer.profile.name : stationKiller ? `${stationKiller.name.toUpperCase()} TURRET` : 'ARENA';
      const kCol = killer
        ? (killer.profile.team === 'alpha' ? '#ff8c1a' : '#ff4554')
        : stationKiller
          ? (stationKiller.owner === 'alpha' ? '#ffaa33' : stationKiller.owner === 'bravo' ? '#ff3b4f' : '#38f0ff')
          : '#ff8844';
      const vCol = unit.profile.team === 'alpha' ? '#ff8c1a' : '#ff4554';
      const assetKind = classifyKillAsset(weaponLabel);
      if (unit.profile.id === 0) {
        this.lastPlayerKilledBy = kName;
        this.lastPlayerKillAssetKind = assetKind;
      }
      this.killFeed.unshift({
        id: this.killSeq++,
        killerName: kName,
        killerColor: kCol,
        victimName: unit.profile.name,
        victimColor: vCol,
        weapon: weaponLabel,
        assetKind,
        flagDrop: wasCarrier,
        ttl: 6.5,
      });
      if (this.killFeed.length > 4) this.killFeed.pop();

      // Debris shower of shattered buggy parts
      for (let i = 0; i < 16; i++) {
        this.spawnDebris(
          unit.vehicle.posX + (Math.random() - 0.5) * 1.4,
          unit.vehicle.posY + 0.6 + Math.random() * 0.8,
          unit.vehicle.posZ + (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 19,
          9 + Math.random() * 14,
          (Math.random() - 0.5) * 19,
          i % 3 === 0 ? unit.profile.liveryNum : 0x22262c,
          0.95 + Math.random() * 0.6,
        );
      }

      this.triggerHyperExplosion(
        unit.vehicle.posX,
        unit.vehicle.posY + 0.6,
        unit.vehicle.posZ,
        attackerId >= 0 ? attackerId : unit.profile.id,
        killer ? killer.profile.weapon : unit.profile.weapon,
        18.5,
        28,
        daemons,
        unit.vehicle ? (this.lastTerrainRef!) : this.lastTerrainRef!,
        callbacks,
        true,
      );

      callbacks.onKill(kName, unit.profile.name);
    }
  }

  private lastTerrainRef: TerrainData | null = null;

  public step(
    terrain: TerrainData,
    daemons: DaemonSystemState,
    dt: number,
    playerAutoFire: boolean,
    playerManualFire: boolean,
    callbacks: CombatCallbacks,
    respawnCallback: (unit: CombatUnit) => void,
  ): void {
    this.lastTerrainRef = terrain;
    const player = this.units[0];
    for (const u of this.units) {
      u.inSafeZone = Boolean(u.alive && this.safeZoneTest?.(u.vehicle.posX, u.vehicle.posY, u.vehicle.posZ));
    }
    if (!this.driveMode) {
      this.stepGarageParking(dt);
      this.updateBattleMomentum(dt);
    }

    if (this.soloSiegeWarnTimer > 0) {
      this.soloSiegeWarnTimer = Math.max(0, this.soloSiegeWarnTimer - dt);
    }
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
      if (this.statusBannerTimer <= 0) this.statusBanner = null;
    }
    // Free drive: nothing to shoot, capture or score
    if (this.driveMode) return;

    // Clear per-tick charging label before checking stations
    const chargingUnits = new Set<number>();
    let playerDecodingThisTick = false;

    // Update LARGE flat captureable Heal, Armory & Power-Up hill stations
    for (const st of this.stations) {
      if (st.cooldown > 0) st.cooldown = Math.max(0, st.cooldown - dt);
      const ready = st.cooldown <= 0;

      // Count Alpha & Bravo units inside the large station pad
      let alphaCount = 0;
      let bravoCount = 0;
      for (const unit of this.units) {
        if (!unit.alive) continue;
        const d = Math.hypot(unit.vehicle.posX - st.x, unit.vehicle.posZ - st.z);
        if (d <= st.radius) {
          if (unit.profile.team === 'alpha') alphaCount++;
          else bravoCount++;
        }
      }
      st.contested = alphaCount > 0 && bravoCount > 0;

      // Bot squads decode enemy stations too: two or more bots of one team on an enemy-owned
      // pad with no defenders on it run the same 3-second double decode the player can.
      // (The player's own decode is handled in the charging loop below.)
      const playerOnPad =
        player?.alive && Math.hypot(player.vehicle.posX - st.x, player.vehicle.posZ - st.z) <= st.radius;
      if (st.owner !== 'neutral' && st.decodedDisableTimer <= 0 && !playerOnPad) {
        const attackers = st.owner === 'alpha' ? bravoCount : alphaCount;
        const defenders = st.owner === 'alpha' ? alphaCount : bravoCount;
        const attackTeam: TeamId = st.owner === 'alpha' ? 'bravo' : 'alpha';
        if (attackers >= 2 && defenders === 0) {
          if (st.aiDecodeTeam !== attackTeam) {
            st.aiDecodeTeam = attackTeam;
            st.aiDecodeSec = 0;
          }
          st.aiDecodeSec += dt;
          if (st.aiDecodeSec >= DOUBLE_DECODE_SECONDS) {
            this.deactivateStationToNeutral(st, DECODED_NEUTRAL_LOCK_SECONDS);
            this.awardPoints(attackTeam, 2);
            this.announce(
              `${getTeamDisplayName(attackTeam)} SQUAD DECODED ${st.name.toUpperCase()} — NEUTRAL 30s · GUNS OFF (+2 PTS)`,
              3.6,
            );
            st.aiDecodeSec = 0;
            st.aiDecodeTeam = null;
          }
        } else {
          st.aiDecodeSec = Math.max(0, st.aiDecodeSec - dt * 2);
          if (st.aiDecodeSec <= 0) st.aiDecodeTeam = null;
        }
      } else {
        st.aiDecodeSec = 0;
        st.aiDecodeTeam = null;
      }

      if (st.decodedDisableTimer > 0) {
        st.owner = 'neutral';
        st.captureProgress = 0;
      } else if (!st.contested && (alphaCount > 0 || bravoCount > 0)) {
        const delta = (alphaCount - bravoCount) * 0.34 * dt;
        const prevOwner = st.owner;
        st.captureProgress = Math.max(-1, Math.min(1, st.captureProgress + delta));
        if (st.captureProgress >= 0.99 && st.owner !== 'alpha') {
          st.owner = 'alpha';
          this.statusBanner = `AIM SECURED ${st.name.toUpperCase()}`;
          this.statusBannerTimer = 2.8;
          callbacks.onCapture?.('alpha', st.name);
          this.addMomentum('alpha', MOMENTUM_GAIN.station);
        } else if (st.captureProgress <= -0.99 && st.owner !== 'bravo') {
          st.owner = 'bravo';
          this.statusBanner = `FAME SECURED ${st.name.toUpperCase()}`;
          this.statusBannerTimer = 2.8;
          callbacks.onCapture?.('bravo', st.name);
          this.addMomentum('bravo', MOMENTUM_GAIN.station);
        } else if (Math.abs(st.captureProgress) < 0.15 && prevOwner !== 'neutral') {
          st.owner = 'neutral';
        }
      }

      // Update enemy siege ally count + self-repair regen + SMART MULTI-TARGET defense turrets!
      if (st.repairDelay > 0) st.repairDelay = Math.max(0, st.repairDelay - dt);
      if (st.siegeFlash > 0) st.siegeFlash = Math.max(0, st.siegeFlash - dt * 2.2);
      if (st.decodedDisableTimer > 0) {
        st.decodedDisableTimer = Math.max(0, st.decodedDisableTimer - dt);
      }
      const isDecodedOffline = st.decodedDisableTimer > 0;
      // Higher-skill power stations passively self-repair when not under active impact flash
      if (!isDecodedOffline && st.turretLevel > 0 && st.repairDelay <= 0 && st.structureHp < st.maxStructureHp) {
        st.structureHp = Math.min(st.maxStructureHp, st.structureHp + (4 + st.turretLevel * 3.8) * dt);
      }

      const weapon = getStationWeapon(st.type);
      const turretRange = getStationWeaponRange(st.type, st.turretLevel);
      if (st.overheatTimer > 0) {
        st.overheatTimer = Math.max(0, st.overheatTimer - dt);
        st.weaponHeat = st.overheatTimer / STATION_OVERHEAT_SEC;
      }
      const smartTargets: Array<{ unit: CombatUnit; dist: number; score: number }> = [];
      if (st.attackerHeat.size > 0) {
        for (const [id, h] of st.attackerHeat) {
          const next = h * Math.max(0, 1 - dt * 0.25) - dt * 2;
          if (next <= 0) st.attackerHeat.delete(id);
          else st.attackerHeat.set(id, next);
        }
      }
      let nearestEnemy: CombatUnit | null = null;
      let nearestEnemyDist = turretRange * 1.25;
      let approachingOuter = false;

      if (st.owner !== 'neutral') {
        const enemyTeam: TeamId = st.owner === 'alpha' ? 'bravo' : 'alpha';
        let enemiesNear = 0;
        for (const u of this.units) {
          if (!u.alive || u.profile.team !== enemyTeam || u.inSafeZone) continue;
          const d = Math.hypot(u.vehicle.posX - st.x, u.vehicle.posZ - st.z);
          if (d <= 125) enemiesNear += 1;
          if (d < turretRange * 1.25) approachingOuter = true;
          if (!isDecodedOffline && d < turretRange && d >= weapon.minRange) {
            // Smart proximity + threat scoring: rushers, flag carriers, wounded foes & active siegers
            const hpRatio = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
            const isFlagCarrier =
              this.flagCarriers.alpha === u.profile.id || this.flagCarriers.bravo === u.profile.id;
            const proxScore = d <= 42 ? 220 : d <= 80 ? 115 : Math.max(0, (turretRange - d) * 0.8);
            // Retaliate against whoever is hurting the station, and fear the strongest buggies
            const heat = st.attackerHeat.get(u.profile.id) ?? 0;
            const score =
              proxScore +
              (isFlagCarrier ? 180 : 0) +
              (1 - hpRatio) * 85 +
              (d <= 95 ? 95 : 0) +
              Math.min(170, heat * 1.1) +
              u.powerRating * 0.08 +
              (u.lockdownTimer > 0 ? 45 : 0) +
              (st.trackTargetId === u.profile.id ? 60 : 0); // commit to one target instead of flickering
            smartTargets.push({ unit: u, dist: d, score });
          }
          if (d < nearestEnemyDist) {
            nearestEnemyDist = d;
            nearestEnemy = u;
          }
        }
        smartTargets.sort((a, b) => b.score - a.score);
        st.siegeAllies = enemiesNear;
        st.activeLocks = isDecodedOffline ? 0 : Math.min(getStationTargetCount(st.turretLevel), smartTargets.length);
        // Red / Green / Blue approaching-enemy indicator logic
        st.threatLevel =
          nearestEnemy && nearestEnemyDist < 65
            ? 'red'
            : nearestEnemy && (nearestEnemyDist < turretRange || approachingOuter)
              ? 'blue'
              : 'green';
        if (!isDecodedOffline && smartTargets.length > 0) {
          const topTgt = smartTargets[0];
          st.lastTargetName = topTgt.unit.profile.name;
          st.lastRangeBand = topTgt.dist < 52 ? 'CLOSE' : topTgt.dist >= 135 ? 'LONG' : 'MID';
        } else {
          st.lastTargetName = null;
          st.lastRangeBand = 'IDLE';
        }

        const primaryId = smartTargets.length > 0 ? smartTargets[0].unit.profile.id : null;
        st.trackSec = primaryId !== null && primaryId === st.trackTargetId ? st.trackSec + dt : 0;
        st.trackTargetId = primaryId;

        if (!isDecodedOffline && st.turretLevel > 0 && !this.weaponsDisabled) {
          if (weapon.healPerSec > 0) this.repairNearbyAllies(st, weapon.healPerSec, dt);
          st.turretFireCooldown = Math.max(0, st.turretFireCooldown - dt);
          if (smartTargets.length === 0 && st.overheatTimer <= 0) {
            st.weaponHeat = Math.max(0, st.weaponHeat - dt * 0.25);
          }
          if (
            smartTargets.length > 0 &&
            st.overheatTimer <= 0 &&
            st.turretFireCooldown <= 0 &&
            st.trackSec >= weapon.aimSec
          ) {
            this.fireStationVolley(st, smartTargets, terrain, daemons, callbacks);
          }
        }
      } else {
        st.siegeAllies = 0;
        st.activeLocks = 0;
        st.trackTargetId = null;
        st.trackSec = 0;
        st.weaponHeat = 0;
        st.lastTargetName = null;
        st.lastRangeBand = 'IDLE';
        // Even neutral stations show Blue if any unit is approaching, else Green
        let nearAny = false;
        let closeAny = false;
        for (const u of this.units) {
          if (!u.alive) continue;
          const d = Math.hypot(u.vehicle.posX - st.x, u.vehicle.posZ - st.z);
          if (d < 48) {
            closeAny = true;
            break;
          }
          if (d < 115) nearAny = true;
        }
        st.threatLevel = closeAny ? 'red' : nearAny ? 'blue' : 'green';
      }

      // Sync station defense turret 3D tracking (each turret tracks its own assigned threat!), recoil, flash & laser sight
      if (st.visual) {
        const teamHex = st.owner === 'alpha' ? 0xff7a18 : st.owner === 'bravo' ? 0xe01e37 : st.visual.neonColorHex;
        st.visual.turretMat.emissive.setHex(teamHex);
        st.visual.turretMat.emissiveIntensity = smartTargets.length > 0 ? 1.75 : 0.95;
        const vScale = st.visual.visualScale;
        const visibleCount = Math.min(st.visual.defenseTurrets.length, st.turretLevel);
        for (let t = 0; t < st.visual.defenseTurrets.length; t++) {
          const td = st.visual.defenseTurrets[t];
          td.group.visible = t < visibleCount;
          if (!td.group.visible) continue;

          // Smooth recoil spring recovery
          if (td.recoil > 0) {
            td.recoil = Math.max(0, td.recoil - dt * 3.8);
          }
          td.barrelGroup.position.z = -td.recoil;

          // Muzzle flash fade decay
          if (td.muzzleFlashTimer > 0) {
            td.muzzleFlashTimer = Math.max(0, td.muzzleFlashTimer - dt);
            td.muzzleFlash.visible = td.muzzleFlashTimer > 0;
            td.muzzleFlash.scale.setScalar(0.85 + (td.muzzleFlashTimer / 0.095) * 1.15);
          } else {
            td.muzzleFlash.visible = false;
          }

          const lockCount = Math.min(getStationTargetCount(st.turretLevel), smartTargets.length);
          const assigned = lockCount > 0 && st.overheatTimer <= 0 ? smartTargets[t % lockCount].unit : null;
          if (assigned) {
            // The station group is rotated, so turret mounts and head yaw live in its local frame
            const gYaw = st.visual.group.rotation.y;
            const cg = Math.cos(gYaw);
            const sgn = Math.sin(gYaw);
            const wx = st.x + (td.baseLocal.x * cg + td.baseLocal.z * sgn) * vScale;
            const wy = st.y + td.baseLocal.y * vScale;
            const wz = st.z + (-td.baseLocal.x * sgn + td.baseLocal.z * cg) * vScale;
            // Aim where the shot will meet the target, not where it is now
            const av = assigned.vehicle;
            const lead = computeLeadInterceptPoint(wx, wy, wz, weapon.speed, av.posX, av.posY + 0.9, av.posZ, av.velX, av.velY, av.velZ, 2);
            const dx = lead.x - wx;
            const dy = lead.y - wy;
            const dz = lead.z - wz;
            const distXZ = Math.hypot(dx, dz) || 1;
            const targetYaw = wrapAngle(Math.atan2(dx, dz) - gYaw);
            const targetPitch = -Math.atan2(dy, distXZ);
            // Turrets slew at their weapon's turn rate and only count as on target once aligned
            const slew = getStationTurretSlew(st.type) * dt;
            const yawErr = wrapAngle(targetYaw - td.head.rotation.y);
            td.head.rotation.y = wrapAngle(td.head.rotation.y + Math.max(-slew, Math.min(slew, yawErr)));
            const pitchGoal = Math.max(-0.65, Math.min(0.45, targetPitch));
            const pitchErr = pitchGoal - td.barrelPivot.rotation.x;
            td.barrelPivot.rotation.x += Math.max(-slew, Math.min(slew, pitchErr));
            td.aimTargetId = assigned.profile.id;
            td.aligned = Math.abs(yawErr) < 0.16 && Math.abs(pitchErr) < 0.2;

            // Project live twin-stage optic laser beam + glowing target-lock dot onto this turret's enemy!
            const laserDist = Math.hypot(dx, dy, dz) / vScale;
            td.aimLaser.visible = true;
            td.aimLaser.scale.set(1, 1, Math.max(1, laserDist - 0.6));
            if (td.aimLaserDot) {
              td.aimLaserDot.visible = true;
              td.aimLaserDot.position.set(0, 0.35, Math.max(1.2, laserDist - 0.35));
              const dotPulse = 0.85 + Math.sin(this.flagWaveTime * 14 + t * 2) * 0.32;
              td.aimLaserDot.scale.setScalar(dotPulse);
            }
          } else {
            td.aimTargetId = null;
            td.aligned = false;
            const idleSlew = getStationTurretSlew(st.type) * 0.35 * dt;
            const idleYaw = wrapAngle(this.flagWaveTime * 0.5 + t * 0.65);
            const idleErr = wrapAngle(idleYaw - td.head.rotation.y);
            td.head.rotation.y = wrapAngle(td.head.rotation.y + Math.max(-idleSlew, Math.min(idleSlew, idleErr)));
            td.barrelPivot.rotation.x = Math.sin(this.flagWaveTime * 1.1 + t) * 0.08;
            td.aimLaser.visible = false;
            if (td.aimLaserDot) td.aimLaserDot.visible = false;
          }
          if (isDecodedOffline) {
            td.aimLaser.visible = false;
            if (td.aimLaserDot) td.aimLaserDot.visible = false;
            td.barrelPivot.rotation.x = 0.28;
          }
        }
        // Sync Red/Green/Blue approaching-enemy LED indicators & perimeter beacon ring
        if (st.visual.threatMats) {
          const pulseFast = 0.5 + 0.5 * Math.sin(this.flagWaveTime * 12);
          const pulseSlow = 0.5 + 0.5 * Math.sin(this.flagWaveTime * 4.5);
          if (isDecodedOffline) {
            st.visual.threatMats.red.color.setHex(0x1e1e1e);
            st.visual.threatMats.green.color.setHex(0x1e1e1e);
            st.visual.threatMats.blue.color.setHex(pulseSlow > 0.5 ? 0xd8d8d8 : 0x383838);
            if (st.visual.threatRingMat) {
              st.visual.threatRingMat.color.setHex(0xd8d8d8);
              st.visual.threatRingMat.opacity = 0.14 + pulseSlow * 0.16;
            }
          } else {
            const isR = st.threatLevel === 'red';
            const isG = st.threatLevel === 'green';
            const isB = st.threatLevel === 'blue';
            st.visual.threatMats.red.color.setHex(isR ? (pulseFast > 0.35 ? 0xff2638 : 0x990c18) : 0x26080b);
            st.visual.threatMats.green.color.setHex(isG ? 0x22ff7a : 0x062412);
            st.visual.threatMats.blue.color.setHex(isB ? (pulseSlow > 0.25 ? 0x28b8ff : 0x0d5c8c) : 0x061a2c);
            if (st.visual.threatRingMat) {
              const ringHex = isR ? 0xff2638 : isB ? 0x28b8ff : 0x22ff7a;
              st.visual.threatRingMat.color.setHex(ringHex);
              st.visual.threatRingMat.opacity = isR ? 0.38 + pulseFast * 0.42 : isB ? 0.28 + pulseSlow * 0.28 : 0.26;
            }
          }
        }
        const showShield = !isDecodedOffline && st.owner !== 'neutral' && (st.siegeFlash > 0.02 || st.siegeAllies > 0);
        st.visual.siegeShieldMesh.visible = showShield;
        if (showShield) {
          const shieldColor = st.siegeAllies >= 2 ? 0x38f0ff : teamHex;
          st.visual.siegeShieldMat.color.setHex(shieldColor);
          st.visual.siegeShieldMat.opacity = Math.min(0.75, st.siegeFlash * 0.62 + (st.siegeAllies >= 2 ? 0.18 : 0.28));
          st.visual.siegeShieldMesh.rotation.y += dt * (st.siegeAllies >= 2 ? 2.1 : 0.68);
          if (st.visual.siegeShieldInnerMesh && st.visual.siegeShieldInnerMat) {
            st.visual.siegeShieldInnerMesh.visible = true;
            st.visual.siegeShieldInnerMat.color.setHex(shieldColor);
            st.visual.siegeShieldInnerMat.opacity = Math.min(0.24, st.siegeFlash * 0.22 + 0.06);
            st.visual.siegeShieldInnerMesh.rotation.y -= dt * 0.48;
          }
        } else if (st.visual.siegeShieldInnerMesh) {
          st.visual.siegeShieldInnerMesh.visible = false;
        }
      }

      // Animate large color-coded NEON spinning 3D icon in its station type color + ownership rings!
      if (st.visual) {
        const neonHex = st.visual.neonColorHex;
        const baseColor = st.owner === 'alpha'
          ? 0xff7a18
          : st.owner === 'bravo'
            ? 0xff4646
            : neonHex;
        st.visual.ring.rotation.z += dt * (st.contested ? 3.8 : ready ? 1.8 : 0.4);
        (st.visual.ring.material as THREE.MeshStandardMaterial).color.setHex(baseColor);
        (st.visual.ring.material as THREE.MeshStandardMaterial).emissive.setHex(baseColor);
        st.visual.beacon.rotation.y += dt * (st.contested ? 4.4 : ready ? 2.15 : 0.55);
        st.visual.beacon.position.y =
          st.visual.baseBeaconY + Math.sin(this.flagWaveTime * 2.2 + st.id * 1.3) * 0.48;
        st.visual.beaconMat.color.setHex(neonHex);
        st.visual.beaconMat.emissive.setHex(neonHex);
        st.visual.beaconMat.emissiveIntensity = ready
          ? 2.8 + Math.sin(this.flagWaveTime * 4.0 + st.id) * 0.45
          : 0.65;
        st.visual.iconHaloMat.color.setHex(neonHex);
        st.visual.iconHaloMat.opacity = ready ? 0.45 : 0.14;
        st.visual.haloMat.color.setHex(baseColor);
        st.visual.haloMat.opacity = st.contested ? 0.46 : ready ? 0.3 : 0.1;
        st.visual.shaftMat.color.setHex(neonHex);
        st.visual.shaftMat.opacity = ready ? 0.2 : 0.08;
        const progColor = st.captureProgress >= 0 ? 0xff7a18 : 0xff4646;
        st.visual.captureRingMat.color.setHex(progColor);
        st.visual.captureRingMat.opacity = Math.min(0.85, Math.abs(st.captureProgress) * 0.85 + 0.08);
        const ringScale = 0.25 + Math.abs(st.captureProgress) * 0.75;
        st.visual.captureRing.scale.setScalar(ringScale);

        // Animate mega-station elevated catwalk ring, holographic core & 4 articulated nano-laser arms!
        const isStationVisible = this.isPointVisible(st.x, st.y + 6.0, st.z, st.radius + 8);
        let activeCarUnit: CombatUnit | null = null;
        for (const u of this.units) {
          if (!u.alive) continue;
          if (Math.hypot(u.vehicle.posX - st.x, u.vehicle.posZ - st.z) <= st.radius * 0.92) {
            activeCarUnit = u;
            break;
          }
        }
        const mouldingActive = activeCarUnit !== null;

        if (isStationVisible) {
          st.visual.catwalkRing.rotation.z += dt * (mouldingActive ? 0.85 : 0.22);
          st.visual.holoCore.rotation.y += dt * (mouldingActive ? 2.6 : 0.65);
          st.visual.holoCore.rotation.x += dt * (mouldingActive ? 1.4 : 0.32);
          st.visual.holoCore.position.y = mouldingActive
            ? 2.1 + Math.sin(this.flagWaveTime * 4.5 + st.id) * 0.3
            : 2.6 + Math.sin(this.flagWaveTime * 2.0 + st.id) * 0.45;
          const holoScale = mouldingActive
            ? 1.95 + Math.sin(this.flagWaveTime * 8.0 + st.id) * 0.14
            : 1.0 + Math.sin(this.flagWaveTime * 2.2 + st.id) * 0.08;
          st.visual.holoCore.scale.setScalar(holoScale);
          (st.visual.holoCore.material as THREE.MeshBasicMaterial).opacity = mouldingActive
            ? 0.24 + Math.abs(Math.sin(this.flagWaveTime * 7.0 + st.id)) * 0.22
            : 0.42;

          // Compute vehicle center inside station local space (accounting for rotation.y AND 3x visualScale!)
          const invStScale = 1 / (st.visual.visualScale || 1);
          if (activeCarUnit) {
            const dxW = activeCarUnit.vehicle.posX - st.x;
            const dzW = activeCarUnit.vehicle.posZ - st.z;
            const rotY = st.visual.group.rotation.y;
            const cosR = Math.cos(-rotY);
            const sinR = Math.sin(-rotY);
            _laserLocalCar.set(
              (dxW * cosR - dzW * sinR) * invStScale,
              Math.max(0.45, activeCarUnit.vehicle.posY - st.y + 1.15) * invStScale,
              (dxW * sinR + dzW * cosR) * invStScale,
            );
          }

          const pulse = 0.5 + 0.5 * Math.sin(this.flagWaveTime * (mouldingActive ? 22.0 : 4.2) + st.id);
          st.visual.laserBeamMat.opacity = mouldingActive ? 0.88 + pulse * 0.12 : 0.42 + pulse * 0.18;
          st.visual.laserHaloMat.opacity = mouldingActive ? 0.52 + pulse * 0.25 : 0.18 + pulse * 0.1;

          // Precision armor hardpoint offsets in world meters (scaled by invStScale into station local space)
          const hardpoints: Array<[number, number, number]> = [
            [-0.95, 0.25, 1.05], // FL nose/fender
            [0.95, 0.25, 1.05],  // FR nose/fender
            [-0.85, 0.65, -0.75], // RL side/engine
            [0.85, 0.65, -0.75],  // RR side/engine
          ];
          const arms = st.visual.laserArms;
          for (let a = 0; a < arms.length; a++) {
            const arm = arms[a];
            const phase = this.flagWaveTime * (mouldingActive ? 6.2 : 1.55) + a * 1.57 + st.id;
            if (activeCarUnit) {
              // Lock lasers precisely onto actual vehicle chassis hardpoints aligned to car yaw!
              const hp = hardpoints[a % hardpoints.length];
              const relYaw = activeCarUnit.vehicle.yaw - st.visual.group.rotation.y;
              const cy = Math.cos(relYaw);
              const sy = Math.sin(relYaw);
              const ox = (hp[0] * cy + hp[2] * sy + Math.sin(phase) * 0.14) * invStScale;
              const oy = (hp[1] + Math.cos(phase * 1.4) * 0.1) * invStScale;
              const oz = (-hp[0] * sy + hp[2] * cy + Math.cos(phase * 1.1) * 0.14) * invStScale;
              _laserTarget.set(
                _laserLocalCar.x + ox,
                _laserLocalCar.y + oy,
                _laserLocalCar.z + oz,
              );
            } else {
              // Idle calibration sweep tightly focused on the center emitter focal point
              _laserTarget.set(
                Math.sin(phase) * 0.55,
                2.4 + Math.cos(phase * 1.5) * 0.35,
                Math.cos(phase) * 0.55,
              );
            }

            _laserDir.subVectors(_laserTarget, arm.origin);
            const dist = Math.max(0.25, _laserDir.length());
            _laserDir.divideScalar(dist);
            _laserQuat.setFromUnitVectors(_laserUp, _laserDir);

            // Keep laser beam razor-thin and pinpoint crisp during active lock
            const thickness = mouldingActive ? 1.05 : 0.72;
            arm.beam.quaternion.copy(_laserQuat);
            arm.beam.scale.set(thickness, dist, thickness);
            arm.halo.quaternion.copy(_laserQuat);
            arm.halo.scale.set(mouldingActive ? 1.15 : 0.7, dist, mouldingActive ? 1.15 : 0.7);
            arm.tip.position.copy(_laserTarget);
            arm.tip.scale.setScalar(mouldingActive ? 0.95 + pulse * 0.4 : 0.48);

            // Rotate articulated turret head housing accurately toward the exact world-space hardpoint
            _laserTarget
              .multiplyScalar(st.visual.visualScale || 1)
              .applyAxisAngle(_laserUp, st.visual.group.rotation.y)
              .add(st.visual.group.position);
            arm.head.lookAt(_laserTarget);
          }

          // Fine nano-welding spark bursts while actively moulding segments onto a charging vehicle
          if (activeCarUnit && Math.random() < Math.min(0.65, dt * 16)) {
            const pR = ((neonHex >> 16) & 255) / 255;
            const pG = ((neonHex >> 8) & 255) / 255;
            const pB = (neonHex & 255) / 255;
            const ang = Math.random() * Math.PI * 2;
            emitCustomParticle(
              daemons,
              activeCarUnit.vehicle.posX + Math.cos(ang) * (0.9 + Math.random() * 1.1),
              activeCarUnit.vehicle.posY + 1.0 + Math.random() * 1.2,
              activeCarUnit.vehicle.posZ + Math.sin(ang) * (1.2 + Math.random() * 1.2),
              (Math.random() - 0.5) * 4.5,
              2.6 + Math.random() * 3.8,
              (Math.random() - 0.5) * 4.5,
              Math.random() < 0.45 ? 1.0 : pR,
              Math.random() < 0.45 ? 1.0 : pG,
              Math.random() < 0.45 ? 1.0 : pB,
              0.42,
              0.38,
              0.9,
              -5.5,
              4,
            );
          }
        }
      }

      if (!ready) continue;
      for (const unit of this.units) {
        if (!unit.alive) continue;
        // Only neutral or friendly-captured stations service your rig!
        if (st.owner !== 'neutral' && st.owner !== unit.profile.team) continue;
        const d = Math.hypot(unit.vehicle.posX - st.x, unit.vehicle.posZ - st.z);
        if (d > st.radius * 0.9) continue;
        if (st.type === 'heal') {
          if (unit.hp >= unit.maxHp && unit.parts.engine >= 95 && unit.parts.turret >= 95 && unit.parts.hood >= 95 && unit.tireSlowTimer <= 0 && unit.aimPenaltyPct <= 0) {
            continue;
          }
          const savedTier = unit.weaponTier;
          const savedUpgradeLevel = unit.upgradeLevel;
          const savedModuleLevels: ModuleLevels = { ...unit.moduleLevels };
          const savedStationLevels: StationLevels = { ...unit.stationLevels };
          const savedDomeSnap = unit.domeSnapAnim;
          const savedKills = unit.kills;
          const savedDeaths = unit.deaths;
          const savedCaptures = unit.captures;
          const savedSuperCd = unit.superRocketCooldown;
          const savedGunnerBoost = unit.gunnerBoostPct;
          const savedRocketBoost = unit.rocketBoostPct;
          const savedSpeedBoost = unit.speedBoostPct;
          const savedGunsLv = unit.gunsLevel;
          const savedWheelsLv = unit.wheelsLevel;
          const savedMultishotLv = unit.multishotLevel;
          const savedJumpLv = unit.jumpLevel;
          const savedShieldLv = unit.shieldLevel;
          const savedReloadLv = unit.reloadLevel;
          const savedMagnetLv = unit.magnetLevel;
          const savedRegenLv = unit.regenLevel;
          const savedEmpLv = unit.empLevel;
          const savedCritLv = unit.critLevel;
          const savedBlastLv = unit.blastLevel;
          const savedSuperTitan = unit.superTitanLevel;
          const savedSuperHyper = unit.superHyperLevel;
          const savedSuperRail = unit.superRailLevel;
          const savedSuperNova = unit.superNovaLevel;
          const savedMaxHp = unit.maxHp;
          this.resetUnitVisuals(unit);
          unit.weaponTier = savedTier;
          unit.upgradeLevel = savedUpgradeLevel;
          unit.moduleLevels = savedModuleLevels;
          unit.stationLevels = savedStationLevels;
          unit.domeSnapAnim = savedDomeSnap;
          unit.kills = savedKills;
          unit.deaths = savedDeaths;
          unit.captures = savedCaptures;
          unit.superRocketCooldown = savedSuperCd;
          unit.gunnerBoostPct = savedGunnerBoost;
          unit.rocketBoostPct = savedRocketBoost;
          unit.speedBoostPct = savedSpeedBoost;
          unit.gunsLevel = savedGunsLv;
          unit.wheelsLevel = savedWheelsLv;
          unit.multishotLevel = savedMultishotLv;
          unit.jumpLevel = savedJumpLv;
          unit.shieldLevel = savedShieldLv;
          unit.reloadLevel = savedReloadLv;
          unit.magnetLevel = savedMagnetLv;
          unit.regenLevel = savedRegenLv;
          unit.empLevel = savedEmpLv;
          unit.critLevel = savedCritLv;
          unit.blastLevel = savedBlastLv;
          unit.superTitanLevel = savedSuperTitan;
          unit.superHyperLevel = savedSuperHyper;
          unit.superRailLevel = savedSuperRail;
          unit.superNovaLevel = savedSuperNova;
          unit.maxHp = savedMaxHp;
          unit.hp = savedMaxHp;
          unit.empSlowTimer = 0;
          applyBuggyUpgradeVisuals(unit.rig, unit.upgradeLevel, unit.moduleLevels);
          applyBuggyPowerVisuals(unit.rig, {
            gunsLevel: unit.gunsLevel,
            wheelsLevel: unit.wheelsLevel,
            multishotLevel: unit.multishotLevel,
            jumpLevel: unit.jumpLevel,
            shieldLevel: unit.shieldLevel,
          });
          st.cooldown = st.maxCooldown;
          if (this.isPointVisible(st.x, st.y + 1.0, st.z, 8)) {
            for (let k = 0; k < 14; k++) {
              const a = (k / 14) * Math.PI * 2;
              emitCustomParticle(
                daemons, st.x + Math.cos(a) * 3.2, st.y + 1.0, st.z + Math.sin(a) * 3.2,
                Math.cos(a) * 3.8, 4.5 + Math.random() * 4, Math.sin(a) * 3.8,
                0.2, 0.96, 0.52, 0.85, 0.65, 1.4, -1.5, 5,
              );
            }
          }
          if (unit.profile.id === 0) {
            this.statusBanner = 'REPAIRED — ALL 20 PARTS 100%';
            this.statusBannerTimer = 2.8;
          }
          callbacks.onHeal?.(unit.profile.id === 0);
          break;
        } else {
          // Continuous exponential station leveling (Lv 1..10, each level takes 2× the previous duration!)
          if (chargingUnits.has(unit.profile.id)) continue;
          const stKey: keyof StationLevels =
            st.type === 'power_proximity'
              ? 'power_proximity'
              : st.type === 'power_rocket'
                ? 'power_rocket'
                : st.type === 'power_speed'
                  ? 'power_speed'
                  : st.type === 'power_guns'
                    ? 'power_guns'
                    : st.type === 'power_wheels'
                      ? 'power_wheels'
                      : st.type === 'power_multishot'
                        ? 'power_multishot'
                        : st.type === 'power_jump'
                          ? 'power_jump'
                          : st.type === 'power_shield'
                            ? 'power_shield'
                            : st.type === 'power_reload'
                              ? 'power_reload'
                              : st.type === 'power_magnet'
                                ? 'power_magnet'
                                : st.type === 'power_regen'
                                  ? 'power_regen'
                                  : st.type === 'power_emp'
                                    ? 'power_emp'
                                    : st.type === 'power_crit'
                                      ? 'power_crit'
                                      : st.type === 'power_blast'
                                        ? 'power_blast'
                                        : st.type === 'power_super_titan'
                                          ? 'power_super_titan'
                                          : st.type === 'power_super_hyper'
                                            ? 'power_super_hyper'
                                            : st.type === 'power_super_rail'
                                              ? 'power_super_rail'
                                              : st.type === 'power_super_nova'
                                                ? 'power_super_nova'
                                                : 'upgrade';
          // Fast 3-second Double Decoding when 2+ teammates are present at ANY power station,
          // OR solo remote decoding when player selects DECODE GUNS on the Color Wheel (2x time per level).
          // Once decoded, station stays strictly NEUTRAL for 30s and ALL guns deactivate instantly!
          if (unit.profile.id === 0) {
            const alliesHere = unit.profile.team === 'alpha' ? alphaCount : bravoCount;
            const isEnemyHere =
              st.owner !== 'neutral' &&
              st.owner !== unit.profile.team &&
              st.decodedDisableTimer <= 0;
            const isDoubleHere = alliesHere >= 2;
            const wantsDecode =
              this.playerWheelMode === 'decode' || (isEnemyHere && isDoubleHere);
            if (wantsDecode) {
              const decodeTarget = isEnemyHere
                ? st
                : this.findNearestDecodableStation(st, unit.profile.team);
              if (decodeTarget) {
                playerDecodingThisTick = true;
                const targetLv = Math.max(1, decodeTarget.turretLevel);
                const requiredDecodeSec = isDoubleHere
                  ? DOUBLE_DECODE_SECONDS
                  : getStationDecodeDuration(targetLv);
                if (this.decodeStationId !== st.id || this.decodeTargetStationId !== decodeTarget.id) {
                  this.decodeStationId = st.id;
                  this.decodeTargetStationId = decodeTarget.id;
                  this.decodeProgressSec = 0;
                }
                this.decodeActive = true;
                this.decodeDouble = isDoubleHere;
                this.decodeTargetName = decodeTarget.name;
                this.decodeTargetOwner = decodeTarget.owner;
                this.decodeTargetLevel = targetLv;
                this.decodeDurationSec = requiredDecodeSec;
                this.decodeProgressSec = Math.min(requiredDecodeSec, this.decodeProgressSec + dt);
                this.decodePct = Math.min(100, (this.decodeProgressSec / requiredDecodeSec) * 100);

                if (this.decodeProgressSec >= requiredDecodeSec) {
                  // DECODE COMPLETE: 30s neutral lock + instant gun deactivation!
                  this.deactivateStationToNeutral(decodeTarget, DECODED_NEUTRAL_LOCK_SECONDS);
                  this.awardPoints(unit.profile.team, 2);
                  this.announce(isDoubleHere
                    ? `DOUBLE DECODED ${decodeTarget.name.toUpperCase()} (3s) — NEUTRAL 30s · GUNS DEACTIVATED (+2 PTS)!`
                    : `DECODED ${decodeTarget.name.toUpperCase()} LV ${targetLv} — NEUTRAL 30s · GUNS DEACTIVATED (+2 PTS)!`, 4.2);
                  if (this.isPointVisible(decodeTarget.x, decodeTarget.y + 3.0, decodeTarget.z, 14)) {
                    for (let k = 0; k < 18; k++) {
                      const a = (k / 18) * Math.PI * 2;
                      emitCustomParticle(
                        daemons,
                        decodeTarget.x + Math.cos(a) * 3.6,
                        decodeTarget.y + 2.8,
                        decodeTarget.z + Math.sin(a) * 3.6,
                        Math.cos(a) * 6.4,
                        6.2 + Math.random() * 4.5,
                        Math.sin(a) * 6.4,
                        0.96, 0.96, 0.98, 1.05, 0.85, 1.6, -1.8, 5,
                      );
                    }
                  }
                  this.resetDecodeProgress();
                }
                continue;
              }
            }
          }

          const curLevel = unit.stationLevels[stKey];
          if (curLevel >= MAX_STATION_LEVEL) continue;

          const nextLevel = curLevel + 1;
          const requiredSec = getStationLevelChargeDuration(nextLevel);
          if (unit.chargingStationId !== st.id) {
            unit.chargingStationId = st.id;
            unit.chargingProgressSec = 0;
          }
          chargingUnits.add(unit.profile.id);
          unit.chargingStationType = stKey;
          unit.chargingStationName = st.name;
          unit.chargingTargetLevel = nextLevel;
          unit.chargingDurationSec = requiredSec;
          unit.chargingProgressSec = Math.min(requiredSec, unit.chargingProgressSec + dt);
          unit.chargingPct = Math.min(100, (unit.chargingProgressSec / requiredSec) * 100);

          if (unit.chargingProgressSec >= requiredSec) {
            unit.stationLevels[stKey] = nextLevel;
            unit.chargingProgressSec = 0;
            // Keep decoded stations neutral & guns deactivated until the 30s lock finishes!
            if (st.decodedDisableTimer <= 0) {
              st.turretLevel = Math.min(10, Math.max(st.turretLevel + 1, nextLevel));
              st.maxStructureHp = computeStationMaxHp(st.turretLevel);
              st.structureHp = Math.min(st.maxStructureHp, st.structureHp + 320 + st.turretLevel * 90);
              if (st.owner === 'neutral') st.owner = unit.profile.team;
            }

            let { label, pR, pG, pB, upgradedPart, partTier } = this.applyStationUpgradeLevel(unit, stKey, nextLevel);

            // Advance assembled base white shell modules (1..5), and once all 5 assemble snap in module 6 (full gunner dome)!
            const prevShell = unit.upgradeLevel;
            if (unit.upgradeLevel < 5) {
              unit.upgradeLevel = Math.min(5, unit.upgradeLevel + 1);
            }
            let domeJustSnapped = false;
            if (unit.upgradeLevel === 5) {
              unit.upgradeLevel = 6;
              unit.domeSnapAnim = 1.0;
              domeJustSnapped = true;
            }
            applyBuggyUpgradeVisuals(unit.rig, unit.upgradeLevel, unit.moduleLevels);
            applyBuggyPowerVisuals(unit.rig, {
              gunsLevel: unit.gunsLevel,
              wheelsLevel: unit.wheelsLevel,
              multishotLevel: unit.multishotLevel,
              jumpLevel: unit.jumpLevel,
              shieldLevel: unit.shieldLevel,
            });

            const stageNames = [
              '',
              'WHITE SIDE PODS',
              'WHITE FRONT NOSE',
              'WHITE REAR SHELL',
              'WHITE CANOPY TOP',
              'WHITE GUNNER SHIELD',
              'FULL GUNNER PROTECTION DOME',
            ];
            const unlockedName = unit.upgradeLevel > prevShell ? stageNames[unit.upgradeLevel] : '';

            // Refresh charging display immediately for next level if still below 10
            if (nextLevel < MAX_STATION_LEVEL) {
              unit.chargingTargetLevel = nextLevel + 1;
              unit.chargingDurationSec = getStationLevelChargeDuration(nextLevel + 1);
              unit.chargingPct = 0;
            } else {
              unit.chargingStationType = null;
              unit.chargingStationName = null;
              unit.chargingStationId = null;
              unit.chargingTargetLevel = 0;
              unit.chargingDurationSec = 0;
              unit.chargingPct = 0;
            }

            const burstX = domeJustSnapped ? unit.vehicle.posX : st.x;
            const burstZ = domeJustSnapped ? unit.vehicle.posZ : st.z;
            if (this.isPointVisible(burstX, st.y + 1.5, burstZ, 12)) {
              const burstCount = domeJustSnapped ? 20 : 12;
              for (let k = 0; k < burstCount; k++) {
                const a = (k / burstCount) * Math.PI * 2;
                emitCustomParticle(
                  daemons,
                  domeJustSnapped ? unit.vehicle.posX + Math.cos(a) * 1.9 : st.x + Math.cos(a) * 3.0,
                  domeJustSnapped ? unit.vehicle.posY + 1.5 : st.y + 1.2,
                  domeJustSnapped ? unit.vehicle.posZ + Math.sin(a) * 1.9 : st.z + Math.sin(a) * 3.0,
                  Math.cos(a) * (domeJustSnapped ? 5.6 : 4.5),
                  (domeJustSnapped ? 6.2 : 5.0) + Math.random() * 4,
                  Math.sin(a) * (domeJustSnapped ? 5.6 : 4.5),
                  k % 2 === 0 ? 0.98 : pR,
                k % 2 === 0 ? 0.99 : pG,
                k % 2 === 0 ? 1.0 : pB,
                domeJustSnapped ? 1.15 : 0.9,
                0.78,
                1.4,
                -1.8,
                5,
              );
              }
            }
            if (unit.profile.id === 0) {
              const colorHex = `#${Math.round(pR * 255).toString(16).padStart(2, '0')}${Math.round(pG * 255).toString(16).padStart(2, '0')}${Math.round(pB * 255).toString(16).padStart(2, '0')}`;
              const gainMatch = label.match(/\(([^)]+)\)/);
              const gainLabel = gainMatch ? gainMatch[1] : `LV ${nextLevel}/10`;
              this.lastPlayerPowerUp = {
                type: stKey,
                name: st.name,
                colorHex,
                level: nextLevel,
                gainLabel,
                summary: domeJustSnapped
                  ? 'FULL DOME 6/6 · 5× STATIONARY ARMOR'
                  : unlockedName
                    ? `${upgradedPart} · ${unlockedName}`
                    : `${upgradedPart} TIER ${partTier}/10`,
                seq: this.powerUpSeq++,
              };
              if (domeJustSnapped) {
                this.statusBanner = 'MODULE 6/6 DOME SNAPPED IN — 5× ARMOR WHEN STATIONARY!';
                this.statusBannerTimer = 4.2;
              } else if (unlockedName) {
                this.statusBanner = `${label} · [${unit.upgradeLevel}/6] ${unlockedName}`;
                this.statusBannerTimer = 3.4;
              } else {
                this.statusBanner = `${label} · ${upgradedPart} TIER ${partTier}/10`;
                this.statusBannerTimer = 2.8;
              }
            }
            callbacks.onUpgrade?.(unit.profile.id === 0, unit.weaponTier);
          }
        }
      }
    }
    for (const unit of this.units) {
      if (!chargingUnits.has(unit.profile.id)) {
        unit.chargingStationType = null;
        unit.chargingStationName = null;
        unit.chargingStationId = null;
        unit.chargingTargetLevel = 0;
        unit.chargingDurationSec = 0;
        unit.chargingProgressSec = 0;
        unit.chargingPct = 0;
      }
    }
    if (!playerDecodingThisTick) {
      this.resetDecodeProgress();
    }
    this.updateNukeSystem(dt, terrain, callbacks);

    // Fade kill feed items
    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      this.killFeed[i].ttl -= dt;
      if (this.killFeed[i].ttl <= 0) this.killFeed.splice(i, 1);
    }

    // 0b. Step TWO-FLAG 4v4 CAPTURE THE FLAG logic (Alpha grabs North Bravo flag -> Alpha Bar; Bravo grabs South Alpha flag -> Bravo Bar)
    this.flagWaveTime += dt;
    (['alpha', 'bravo'] as const).forEach((side) => {
      if (this.flagPickupCooldowns[side] > 0) {
        this.flagPickupCooldowns[side] = Math.max(0, this.flagPickupCooldowns[side] - dt);
      }
    });

    const alphaBar = terrain.ctfArena.alphaBar;
    const bravoBar = terrain.ctfArena.bravoBar;

    if (!this.winnerTeam) {
      for (const side of ['alpha', 'bravo'] as const) {
        const pad = side === 'alpha' ? terrain.ctfArena.alphaFieldFlag : terrain.ctfArena.bravoFieldFlag;
        const attackerTeam: TeamId = side === 'alpha' ? 'bravo' : 'alpha';

        if (this.flagStates[side] === 'home' && this.flagPickupCooldowns[side] <= 0) {
          for (const unit of this.units) {
            if (!unit.alive || unit.profile.team !== attackerTeam) continue;
            if (this.isUnitCarryingFlag(unit.profile.id) !== null) continue;
            const d = Math.hypot(unit.vehicle.posX - pad.x, unit.vehicle.posZ - pad.z);
            if (d <= 6.2) {
              this.flagStates[side] = 'carried';
              this.flagCarriers[side] = unit.profile.id;
              const friendly = attackerTeam === 'alpha';
              this.statusBanner =
                unit.profile.id === 0
                  ? 'YOU HAVE THE FAME FLAG! RACE BACK TO AIM BASE!'
                  : `${unit.profile.name.toUpperCase()} (${getTeamDisplayName(attackerTeam)}) TOOK ${getTeamDisplayName(side)} FLAG!`;
              this.statusBannerTimer = 3.2;
              callbacks.onFlagPickup?.(friendly);
              for (let k = 0; k < 18; k++) {
                const a = (k / 18) * Math.PI * 2;
                emitCustomParticle(
                  daemons, pad.x + Math.cos(a) * 1.6, pad.y + 1.5, pad.z + Math.sin(a) * 1.6,
                  Math.cos(a) * 7, 5 + Math.random() * 6, Math.sin(a) * 7,
                  side === 'alpha' ? 0.3 : 1.0, side === 'alpha' ? 0.7 : 0.35, side === 'alpha' ? 1.0 : 0.25,
                  0.95, 0.65, 1.4, -1.6, 5,
                );
              }
              break;
            }
          }
        } else if (this.flagStates[side] === 'carried' && this.flagCarriers[side] !== null) {
          const carrier = this.units[this.flagCarriers[side]!];
          if (!carrier || !carrier.alive) {
            this.flagStates[side] = 'home';
            this.flagCarriers[side] = null;
            this.flagPickupCooldowns[side] = 0.8;
            callbacks.onFlagReset?.();
          } else {
            const home = carrier.profile.team === 'alpha' ? alphaBar : bravoBar;
            const dHome = Math.hypot(carrier.vehicle.posX - home.flagX, carrier.vehicle.posZ - home.flagZ);
            if (dHome <= 8.2) {
              const team = carrier.profile.team;
              carrier.captures++;
              this.awardPoints(team, FLAG_CAPTURE_POINTS);
              this.flagStates[side] = 'home';
              this.flagCarriers[side] = null;
              this.flagPickupCooldowns[side] = 1.2;
              callbacks.onFlagScore?.(team === 'alpha');

              const colR = team === 'alpha' ? 1.0 : 0.92;
              const colG = team === 'alpha' ? 0.5 : 0.16;
              const colB = team === 'alpha' ? 0.1 : 0.24;
              for (let k = 0; k < 28; k++) {
                const a = (k / 28) * Math.PI * 2;
                emitCustomParticle(
                  daemons, home.flagX + Math.cos(a) * 2.0, home.y + 2.0, home.flagZ + Math.sin(a) * 2.0,
                  Math.cos(a) * (8 + Math.random() * 10), 8 + Math.random() * 11, Math.sin(a) * (8 + Math.random() * 10),
                  colR, colG, colB, 1.3 + Math.random() * 0.8, 0.9, 1.8, -1.2, 5,
                );
              }

              this.announce(
                `${getTeamDisplayName(team)} CAPTURES FLAG (+${FLAG_CAPTURE_POINTS}) · ${this.teamScores.alpha}–${this.teamScores.bravo}`,
                3.5,
              );
            }
          }
        }
      }
    }

    // Animate waving cloth ONLY on visible flags (saves GPU buffer uploads for off-screen flags!)
    if (this.ctfVisuals) {
      const animateCloth = (cloth: THREE.Mesh, speed: number, amp: number, phaseOffset: number) => {
        const pos = cloth.geometry.attributes.position as THREE.BufferAttribute;
        for (let vi = 0; vi < pos.count; vi++) {
          const lx = pos.getX(vi);
          const wave = Math.sin(this.flagWaveTime * speed - lx * 1.4 + phaseOffset) * amp * (lx / 3.6);
          pos.setZ(vi, wave);
        }
        pos.needsUpdate = true;
      };
      if (this.isPointVisible(terrain.ctfArena.alphaBar.flagX, terrain.ctfArena.alphaBar.y + 4, terrain.ctfArena.alphaBar.flagZ, 12)) {
        animateCloth(this.ctfVisuals.alphaFlag.cloth, 5.2, 0.42, 0);
      }
      if (this.isPointVisible(terrain.ctfArena.bravoBar.flagX, terrain.ctfArena.bravoBar.y + 4, terrain.ctfArena.bravoBar.flagZ, 12)) {
        animateCloth(this.ctfVisuals.bravoFlag.cloth, 5.4, 0.42, 1.7);
      }

      const syncFieldFlag = (side: TeamId, visual: CtfWorldVisuals['alphaFieldFlag'], halo: THREE.Mesh, phase: number) => {
        const pad = side === 'alpha' ? terrain.ctfArena.alphaFieldFlag : terrain.ctfArena.bravoFieldFlag;
        const carried = this.flagStates[side] === 'carried' && this.flagCarriers[side] !== null;
        const carrier = carried ? this.units[this.flagCarriers[side]!] : null;
        const fx = carrier && carrier.alive ? carrier.vehicle.posX : pad.x;
        const fy = carrier && carrier.alive ? carrier.vehicle.posY + 2.5 : pad.y + 3.5;
        const fz = carrier && carrier.alive ? carrier.vehicle.posZ : pad.z;
        if (this.isPointVisible(fx, fy, fz, 12)) {
          animateCloth(visual.cloth, carried ? 9.5 : 5.8, carried ? 0.56 : 0.46, phase);
        }
        if (carrier && carrier.alive) {
          visual.group.position.set(carrier.vehicle.posX, carrier.vehicle.posY + 1.45, carrier.vehicle.posZ);
          visual.group.rotation.y = carrier.vehicle.yaw + Math.PI;
          visual.group.scale.setScalar(0.76);
          visual.shaftMat.opacity = 0.42;
          visual.haloMat.opacity = 0.0;
        } else {
          visual.group.position.set(pad.x, pad.y + 0.08, pad.z);
          visual.group.rotation.y += dt * 0.85;
          visual.group.scale.setScalar(1.0);
          visual.shaftMat.opacity = 0.3;
          visual.haloMat.opacity = 0.56;
        }
        halo.rotation.z += dt * 0.8;
      };

      syncFieldFlag('alpha', this.ctfVisuals.alphaFieldFlag, this.ctfVisuals.alphaFieldHalo, 2.4);
      syncFieldFlag('bravo', this.ctfVisuals.bravoFieldFlag, this.ctfVisuals.bravoFieldHalo, 4.1);
    }

    // 1. Update every combat unit's turret tracking, machine gunner bursts, rockets, damage smoke & crew
    for (const unit of this.units) {
      if (unit.ejectCooldown > 0) unit.ejectCooldown = Math.max(0, unit.ejectCooldown - dt);
      if (unit.lastHitTimer > 0) unit.lastHitTimer = Math.max(0, unit.lastHitTimer - dt);
      const cdRate =
        (1 + unit.reloadLevel * 0.08 + unit.superNovaLevel * 0.1) /
        this.getUnitMagnifier(unit.profile.id).cooldownFactor;
      if (unit.powerCooldown > 0) unit.powerCooldown = Math.max(0, unit.powerCooldown - dt * cdRate);
      if (unit.superRocketCooldown > 0) unit.superRocketCooldown = Math.max(0, unit.superRocketCooldown - dt * cdRate);
      if (unit.damageFlash > 0) unit.damageFlash = Math.max(0, unit.damageFlash - dt);
      if (unit.tireSlowTimer > 0) {
        unit.tireSlowTimer = Math.max(0, unit.tireSlowTimer - dt * (1 + unit.regenLevel * 0.14));
      }
      if (unit.aimRecoveryDelay > 0) {
        unit.aimRecoveryDelay = Math.max(0, unit.aimRecoveryDelay - dt * (1 + unit.regenLevel * 0.1));
      } else if (unit.aimPenaltyPct > 0) {
        unit.aimPenaltyPct = Math.max(0, unit.aimPenaltyPct - dt * (3.0 + unit.regenLevel * 0.45));
      }
      if (unit.empSlowTimer > 0) {
        unit.empSlowTimer = Math.max(0, unit.empSlowTimer - dt * (1 + unit.regenLevel * 0.14));
      }
      // Nano Repair passive continuous self-healing (HP + damaged internal parts)
      if (unit.alive && unit.regenLevel > 0) {
        if (unit.hp < unit.maxHp) {
          unit.hp = Math.min(unit.maxHp, unit.hp + unit.regenLevel * 1.6 * dt);
          unit.parts.hull = Math.round((unit.hp / unit.maxHp) * 100);
        }
        const partHeal = unit.regenLevel * 1.2 * dt;
        unit.parts.engine = Math.min(100, unit.parts.engine + partHeal);
        unit.parts.turret = Math.min(100, unit.parts.turret + partHeal);
        unit.parts.hood = Math.min(100, unit.parts.hood + partHeal);
        unit.parts.wheels = Math.min(100, unit.parts.wheels + partHeal);
      }
      // Friendly home base repair & full health restoration (preserves all upgrade levels & white armor kit!)
      const homeBase = unit.profile.team === 'alpha' ? alphaBar : bravoBar;
      const distToHome = Math.hypot(unit.vehicle.posX - homeBase.x, unit.vehicle.posZ - homeBase.z);
      const baseHealRadius = Math.max(homeBase.radius * 1.5, 19.5);
      const detParts = unit.parts.detailed;
      const anyPartDamaged =
        unit.hp < unit.maxHp ||
        unit.parts.engine < 99.5 ||
        unit.parts.turret < 99.5 ||
        unit.parts.hood < 99.5 ||
        unit.parts.wheels < 99.5 ||
        unit.tireSlowTimer > 0 ||
        unit.empSlowTimer > 0 ||
        unit.aimPenaltyPct > 0 ||
        Object.values(detParts).some((v) => v < 99.5);
      if (unit.alive && distToHome <= baseHealRadius && anyPartDamaged) {
        const wasHealing = unit.baseHealing;
        unit.baseHealing = true;
        unit.hp = Math.min(unit.maxHp, unit.hp + 72 * dt);
        unit.parts.hull = Math.round((unit.hp / unit.maxHp) * 100);
        const repairAmt = 58 * dt;
        unit.parts.engine = Math.min(100, unit.parts.engine + repairAmt);
        unit.parts.turret = Math.min(100, unit.parts.turret + repairAmt);
        unit.parts.hood = Math.min(100, unit.parts.hood + repairAmt);
        unit.parts.wheels = Math.min(100, unit.parts.wheels + repairAmt);
        for (const k of Object.keys(detParts) as Array<keyof typeof detParts>) {
          detParts[k] = Math.min(100, detParts[k] + repairAmt);
        }
        unit.tireSlowTimer = 0;
        unit.empSlowTimer = 0;
        unit.aimRecoveryDelay = 0;
        unit.aimPenaltyPct = Math.max(0, unit.aimPenaltyPct - 65 * dt);
        if (unit.profile.id === 0 && !wasHealing) {
          this.statusBanner = 'BASE REPAIR BAY — HEALING HULL & ALL PARTS';
          this.statusBannerTimer = 2.6;
        }
        unit.baseHealParticleTimer -= dt;
        if (unit.baseHealParticleTimer <= 0 && this.isPointVisible(unit.vehicle.posX, unit.vehicle.posY + 1, unit.vehicle.posZ, 8)) {
          unit.baseHealParticleTimer = 0.14;
          const a = Math.random() * Math.PI * 2;
          emitCustomParticle(
            daemons,
            unit.vehicle.posX + Math.cos(a) * 1.9,
            unit.vehicle.posY + 0.4,
            unit.vehicle.posZ + Math.sin(a) * 1.9,
            Math.cos(a) * 0.8,
            2.6 + Math.random() * 1.6,
            Math.sin(a) * 0.8,
            0.26, 0.98, 0.62,
            0.55, 0.62, 1.0, -1.2, 5,
          );
        }
      } else {
        unit.baseHealing = false;
      }
      unit.vehicle.tireSlowed = unit.tireSlowTimer > 0 || unit.empSlowTimer > 0;
      const empPenaltyMult = unit.empSlowTimer > 0 ? 0.8 : 1.0;
      unit.vehicle.speedMult = (1 + unit.speedBoostPct / 100 + unit.wheelsLevel * 0.032 + unit.superHyperLevel * 0.08) * empPenaltyMult;
      unit.vehicle.gripMult = 1 + unit.wheelsLevel * 0.075 + unit.superHyperLevel * 0.04;
      unit.vehicle.suspensionMult = 1 + unit.wheelsLevel * 0.12;
      unit.vehicle.jumpMult = 1 + unit.jumpLevel * 0.145 + unit.superHyperLevel * 0.2;
      if (unit.rolloverRecoveryTimer > 0) {
        unit.rolloverRecoveryTimer = Math.max(0, unit.rolloverRecoveryTimer - dt);
        if (unit.rolloverRecoveryTimer === 0 && unit.alive) {
          flipVehicleRight(unit.vehicle, terrain);
          if (unit.profile.id === 0) {
            this.statusBanner = 'RIG RECOVERED';
            this.statusBannerTimer = 1.8;
          }
        }
      }

      if (unit.lastHitZoneTimer > 0) {
        unit.lastHitZoneTimer = Math.max(0, unit.lastHitZoneTimer - dt);
        if (unit.lastHitZoneTimer <= 0) unit.lastHitZone = null;
      }
      if (!unit.alive) {
        unit.respawnTimer -= dt;
        // Rolling, tumbling, bouncing BURNING WRECK physics until respawn!
        unit.wreckVelY -= 22.0 * dt;
        unit.vehicle.posX += unit.wreckVelX * dt;
        unit.vehicle.posY += unit.wreckVelY * dt;
        unit.vehicle.posZ += unit.wreckVelZ * dt;
        unit.vehicle.pitch += unit.wreckRotVelX * dt;
        unit.vehicle.yaw += unit.wreckRotVelY * dt;
        unit.vehicle.roll += unit.wreckRotVelZ * dt;

        const gyW = sampleTerrainHeight(terrain, unit.vehicle.posX, unit.vehicle.posZ);
        if (unit.vehicle.posY <= gyW + 0.72) {
          unit.vehicle.posY = gyW + 0.72;
          if (unit.wreckVelY < -2.4) {
            unit.wreckVelY = -unit.wreckVelY * 0.34;
            unit.wreckRotVelZ *= 0.86;
            unit.wreckRotVelX *= 0.82;
          } else {
            unit.wreckVelY = 0;
          }
          // Friction slows linear slide while chassis keeps rolling over
          const drag = Math.max(0, 1 - dt * 1.45);
          unit.wreckVelX *= drag;
          unit.wreckVelZ *= drag;
          unit.wreckRotVelX *= Math.max(0, 1 - dt * 0.9);
          unit.wreckRotVelY *= Math.max(0, 1 - dt * 1.2);
          unit.wreckRotVelZ *= Math.max(0, 1 - dt * 0.68);
        }

        unit.rig.root.position.set(unit.vehicle.posX, unit.vehicle.posY, unit.vehicle.posZ);
        unit.rig.root.rotation.order = 'YXZ';
        unit.rig.root.rotation.set(unit.vehicle.pitch, unit.vehicle.yaw, unit.vehicle.roll);
        unit.rig.contactShadow.position.set(unit.vehicle.posX, gyW + 0.06, unit.vehicle.posZ);

        // Continuous roaring fire flames + billowing black oily smoke + sparks
        unit.wreckSmokeTimer -= dt;
        if (unit.wreckSmokeTimer <= 0) {
          unit.wreckSmokeTimer = 0.045;
          const ox = (Math.random() - 0.5) * 1.4;
          const oz = (Math.random() - 0.5) * 1.4;
          emitCustomParticle(
            daemons,
            unit.vehicle.posX + ox,
            unit.vehicle.posY + 0.55 + Math.random() * 0.5,
            unit.vehicle.posZ + oz,
            (Math.random() - 0.5) * 2.2,
            4.2 + Math.random() * 4.5,
            (Math.random() - 0.5) * 2.2,
            1.0,
            Math.random() < 0.45 ? 0.78 : 0.34,
            0.08,
            2.1 + Math.random() * 1.2,
            0.48 + Math.random() * 0.32,
            1.9,
            -2.4,
            5,
          );
          const ash = 0.07 + Math.random() * 0.1;
          emitCustomParticle(
            daemons,
            unit.vehicle.posX + ox * 0.8,
            unit.vehicle.posY + 1.05 + Math.random() * 0.5,
            unit.vehicle.posZ + oz * 0.8,
            (Math.random() - 0.5) * 2.0,
            5.0 + Math.random() * 3.8,
            (Math.random() - 0.5) * 2.0,
            ash,
            ash * 0.94,
            ash * 0.88,
            2.8 + Math.random() * 1.8,
            1.65 + Math.random() * 0.95,
            1.7,
            -1.4,
            6,
          );
        }

        if (unit.respawnTimer <= 0) {
          // New vehicle lifetime -> grants a fresh 1-time Tactical Nuclear Warhead!
          unit.nukeUsed = false;
          if (unit.profile.id === 0 && this.nukePhase === 'spent') {
            this.nukePhase = 'ready';
            this.nukeTargetStationId = null;
            this.nukeLockSec = 0;
          }
          this.resetUnitVisuals(unit);
          respawnCallback(unit);
        }
        continue;
      }

      // Hide/show driver & gunner rigs based on ejection state and 6th full white protection dome
      const driverInside = unit.crew[0].state === 'inside';
      const gunnerInside = unit.crew[1].state === 'inside';
      unit.rig.gunnerGroup.visible = gunnerInside && unit.upgradeLevel < 6;
      if (unit.domeSnapAnim > 0) {
        unit.domeSnapAnim = Math.max(0, unit.domeSnapAnim - dt * 2.2);
        const s = 1 + Math.sin(unit.domeSnapAnim * Math.PI) * 0.24;
        unit.rig.upgradeShells.gunnerDome.scale.setScalar(s);
      } else if (unit.rig.upgradeShells.gunnerDome.scale.x !== 1) {
        unit.rig.upgradeShells.gunnerDome.scale.setScalar(1);
      }

      // Update ejected crew members (ballistic tumble -> stand up -> autonomous sprint back to buggy!)
      for (const member of unit.crew) {
        if (member.state === 'inside') continue;

        if (member.state === 'airborne') {
          member.vy -= 22.0 * dt;
          member.x += member.vx * dt;
          member.y += member.vy * dt;
          member.z += member.vz * dt;
          member.rotX += member.rotVelX * dt;
          member.rotZ += member.rotVelZ * dt;
          const gy = sampleTerrainHeight(terrain, member.x, member.z);
          if (member.y <= gy + 0.1) {
            member.y = gy + 0.1;
            member.state = 'recovering';
            member.timer = 0.65;
            member.vx = 0;
            member.vy = 0;
            member.vz = 0;
          }
          member.mesh.position.set(member.x, member.y, member.z);
          member.mesh.rotation.set(member.rotX, member.yaw, member.rotZ);
        } else if (member.state === 'recovering') {
          member.timer -= dt;
          member.rotX *= Math.max(0, 1 - dt * 10);
          member.rotZ *= Math.max(0, 1 - dt * 10);
          const gy = sampleTerrainHeight(terrain, member.x, member.z);
          member.y = gy;
          member.mesh.position.set(member.x, member.y, member.z);
          member.mesh.rotation.set(member.rotX, member.yaw, member.rotZ);
          if (member.timer <= 0) {
            member.state = 'running';
          }
        } else if (member.state === 'running') {
          // Sprint autonomously straight back toward their own buggy!
          const dx = unit.vehicle.posX - member.x;
          const dz = unit.vehicle.posZ - member.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 2.8) {
            member.state = 'inside';
            member.mesh.visible = false;
            continue;
          }
          const runSpeed = 10.5;
          member.yaw = Math.atan2(dx, dz);
          member.x += (dx / dist) * runSpeed * dt;
          member.z += (dz / dist) * runSpeed * dt;
          member.y = sampleTerrainHeight(terrain, member.x, member.z);
          member.runPhase += dt * 14;
          const swing = Math.sin(member.runPhase) * 0.78;
          member.leftLeg.rotation.x = swing;
          member.rightLeg.rotation.x = -swing;
          member.leftArm.rotation.x = -swing * 0.8;
          member.rightArm.rotation.x = swing * 0.8;
          member.mesh.position.set(member.x, member.y + Math.abs(Math.sin(member.runPhase)) * 0.14, member.z);
          member.mesh.rotation.set(0.16, member.yaw, 0);
        }
      }

      // Damaged engine continuous smoke & fire (culled when off-screen!)
      const hpRatio = unit.hp / Math.max(1, unit.maxHp);
      if (unit.parts.engine < 58 || hpRatio < 0.52) {
        unit.smokeTimer -= dt;
        if (unit.smokeTimer <= 0 && this.isPointVisible(unit.vehicle.posX, unit.vehicle.posY + 1, unit.vehicle.posZ, 6)) {
          unit.smokeTimer = hpRatio < 0.26 ? 0.14 : 0.26;
          const fwdX = Math.sin(unit.vehicle.yaw);
          const fwdZ = Math.cos(unit.vehicle.yaw);
          const sx = unit.vehicle.posX - fwdX * 1.3;
          const sy = unit.vehicle.posY + 0.65;
          const sz = unit.vehicle.posZ - fwdZ * 1.3;
          emitCustomParticle(
            daemons,
            sx, sy, sz,
            (Math.random() - 0.5) * 1.5,
            2.5 + Math.random() * 2.0,
            (Math.random() - 0.5) * 1.5,
            0.14, 0.14, 0.15,
            1.4 + Math.random() * 0.8,
            1.2 + Math.random() * 0.6,
            1.2,
            -0.9,
            6,
          );
          if (unit.parts.engine < 28 || hpRatio < 0.26) {
            emitCustomParticle(
              daemons,
              sx, sy, sz,
              (Math.random() - 0.5) * 2.0,
              3.5 + Math.random() * 2.2,
              (Math.random() - 0.5) * 2.0,
              1.0, 0.45 + Math.random() * 0.4, 0.08,
              0.9 + Math.random() * 0.5,
              0.38,
              1.5,
              -1.6,
              5,
            );
          }
          // Damaged front radiator vents billowing white coolant steam
          if (unit.parts.detailed.radiator < 56) {
            emitCustomParticle(
              daemons,
              unit.vehicle.posX + fwdX * 1.45,
              unit.vehicle.posY + 0.85,
              unit.vehicle.posZ + fwdZ * 1.45,
              (Math.random() - 0.5) * 1.2,
              3.2 + Math.random() * 1.8,
              (Math.random() - 0.5) * 1.2,
              0.84, 0.9, 0.92,
              1.05 + Math.random() * 0.6,
              0.9 + Math.random() * 0.45,
              1.6,
              -0.7,
              6,
            );
          }
        }
      }
      // Subtle top-end power loss when engine or transmission is heavily damaged
      if (unit.parts.engine < 45 && unit.vehicle.speedAbs > 18) {
        const drag = 1 - (1 - unit.parts.engine / 45) * 0.28 * dt;
        unit.vehicle.velX *= drag;
        unit.vehicle.velZ *= drag;
      }

      // Muzzle flash, dynamic rifle light & barrel recoil recovery
      if (unit.muzzleFlashTimer > 0) {
        unit.muzzleFlashTimer -= dt;
        if (unit.muzzleFlashTimer <= 0) {
          unit.rig.muzzleFlash.visible = false;
        }
      }
      if (unit.rig.muzzleLight) {
        unit.rig.muzzleLight.intensity *= Math.max(0, 1 - dt * 28);
      }
      unit.barrelRecoil *= Math.max(0, 1 - dt * 16);
      unit.rig.gunBarrels.position.z = -unit.barrelRecoil;

      // Subtle damaged wheel wobble visual
      if (unit.parts.wheels < 65) {
        const wob = Math.sin(unit.vehicle.elapsed * 22) * (1 - unit.parts.wheels / 65) * 0.14;
        unit.rig.wheels[0].wheelMesh.rotation.z = wob;
        unit.rig.wheels[3].wheelMesh.rotation.z = -wob;
      }

      // Gunner targeting & firing logic: Player Manual Gunner Optic Mode OR AI/auto-gunner!
      const isPlayerUnit = unit.profile.id === 0;
      unit.fireCooldown = Math.max(0, unit.fireCooldown - dt);
      const proxMult = 1 + unit.gunnerBoostPct / 100;

      if (isPlayerUnit && gunnerInside && this.manualGunner) {
        // MANUAL GUNNER MODE: stabilized world-yaw turret + optional target track lock + manual rocket lock-on!
        const bSpeed = this.getPlayerBulletSpeed();
        const enemies = this.getEnemyUnitsForPlayer();

        // Find enemy closest to current manual reticle aim cone
        let reticleTarget: CombatUnit | null = null;
        let bestReticleAng = 0.42;
        for (const e of enemies) {
          const edx = e.vehicle.posX - unit.vehicle.posX;
          const edy = e.vehicle.posY + 0.85 - (unit.vehicle.posY + 1.85);
          const edz = e.vehicle.posZ - unit.vehicle.posZ;
          const eDist = Math.hypot(edx, edz);
          if (eDist > 290) continue;
          const tF = eDist / bSpeed;
          const leadYaw = Math.atan2(edx + e.vehicle.velX * tF, edz + e.vehicle.velZ * tF);
          const leadPitch = Math.atan2(edy + e.vehicle.velY * tF * 0.45, Math.max(1, eDist));
          const angYaw = Math.abs(wrapAngle(leadYaw - this.manualWorldYaw));
          const angPitch = Math.abs(leadPitch - this.manualPitch);
          const totalAng = Math.hypot(angYaw, angPitch);
          const sticky = this.manualTrackTargetId === e.profile.id ? 0.65 : 1.0;
          if (totalAng * sticky < bestReticleAng) {
            bestReticleAng = totalAng * sticky;
            reticleTarget = e;
          }
        }

        // Handle target track-lock stabilizer gimbal
        if (this.manualTrackLock) {
          let lockedEnemy = this.manualTrackTargetId !== null
            ? enemies.find((e) => e.profile.id === this.manualTrackTargetId) ?? null
            : null;
          if (!lockedEnemy && reticleTarget) {
            lockedEnemy = reticleTarget;
            this.manualTrackTargetId = reticleTarget.profile.id;
          }
          if (lockedEnemy) {
            const edx = lockedEnemy.vehicle.posX - unit.vehicle.posX;
            const edy = lockedEnemy.vehicle.posY + 0.8 - (unit.vehicle.posY + 1.85);
            const edz = lockedEnemy.vehicle.posZ - unit.vehicle.posZ;
            const eDist = Math.hypot(edx, edz);
            const tF = eDist / bSpeed;
            const leadYaw = Math.atan2(edx + lockedEnemy.vehicle.velX * tF, edz + lockedEnemy.vehicle.velZ * tF);
            const leadPitch = Math.max(-0.22, Math.min(0.66, Math.atan2(edy + lockedEnemy.vehicle.velY * tF * 0.45, Math.max(1, eDist))));
            const dY = wrapAngle(leadYaw - this.manualWorldYaw);
            this.manualWorldYaw = wrapAngle(this.manualWorldYaw + dY * Math.min(1, dt * 8.5));
            this.manualPitch += (leadPitch - this.manualPitch) * Math.min(1, dt * 8.5);
            reticleTarget = lockedEnemy;
          } else {
            this.manualTrackTargetId = null;
          }
        } else {
          this.manualTrackTargetId = null;
        }

        // Apply stabilized world yaw relative to moving chassis!
        unit.turretYaw = wrapAngle(this.manualWorldYaw - unit.vehicle.yaw);
        unit.turretPitch = this.manualPitch;
        unit.rig.turretYawPivot.rotation.y = unit.turretYaw;
        unit.rig.turretPitchPivot.rotation.x = -unit.turretPitch;

        unit.targetId = reticleTarget ? reticleTarget.profile.id : null;

        // Manual firing (LMB / Space / mobile FIRE button)
        const ratePenalty = unit.parts.turret < 40 ? 1.55 : 1.0;
        const tierRate = unit.weaponTier === 3 ? 0.72 : unit.weaponTier === 2 ? 0.86 : 1.0;
        const gunRate = Math.max(0.55, 1 - unit.gunsLevel * 0.045);
        const reloadFireRate = 1 / (1 + unit.reloadLevel * 0.035);
        if (playerManualFire && unit.fireCooldown <= 0) {
          this.fireTracer(unit, daemons, callbacks, 0);
          unit.fireCooldown = 0.066 * ratePenalty * tierRate * gunRate * reloadFireRate;
        }

        // Manual Rocket Lock-On acquires enemy inside the digital optic cone!
        const isStationary = !unit.vehicle.airborne && unit.vehicle.speedAbs < 1.5;
        unit.lockStationary = isStationary;
        if (reticleTarget) {
          const distR = Math.hypot(reticleTarget.vehicle.posX - unit.vehicle.posX, reticleTarget.vehicle.posZ - unit.vehicle.posZ);
          const clearLosR = this.hasLineOfSight(
            terrain,
            unit.vehicle.posX,
            unit.vehicle.posY + 1.85,
            unit.vehicle.posZ,
            reticleTarget.vehicle.posX,
            reticleTarget.vehicle.posY + 0.85,
            reticleTarget.vehicle.posZ,
          );
          if (clearLosR && distR < 260) {
            if (unit.lockTargetId !== reticleTarget.profile.id) {
              unit.lockTargetId = reticleTarget.profile.id;
              unit.lockProgress = Math.max(0, unit.lockProgress * 0.25);
            }
            const magnetLockMult = 1 + unit.magnetLevel * 0.08;
            // Manual gunner optic locks slightly faster when holding crosshair near target!
            const rate = computeLockRate(isStationary) * 1.25 * magnetLockMult;
            unit.lockProgress = Math.min(1, unit.lockProgress + rate * dt);
          } else {
            unit.lockProgress = Math.max(0, unit.lockProgress - dt * 0.45);
            if (unit.lockProgress <= 0) unit.lockTargetId = null;
          }
        } else {
          unit.lockProgress = Math.max(0, unit.lockProgress - dt * 0.55);
          if (unit.lockProgress <= 0) unit.lockTargetId = null;
        }

        // Update visible loading rocket LED on launcher pod
        const rocketAvailable = unit.powerCooldown <= 0 || unit.superRocketCooldown <= 0;
        const showLoadingRocket = rocketAvailable && (unit.lockProgress > 0.04 || unit.lockQueuedWeapon !== null);
        unit.rig.loadingRocket.visible = showLoadingRocket;
        if (showLoadingRocket) {
          const isSuperLoad = unit.lockQueuedWeapon === 'super' || (unit.powerCooldown > 0 && unit.superRocketCooldown <= 0);
          unit.rig.loadingRocket.position.z = -0.34 + unit.lockProgress * 0.56;
          unit.rig.loadingRocket.scale.setScalar(isSuperLoad ? 1.38 : 1.0);
          unit.rig.loadingRocketGlowMat.emissive.setHex(isSuperLoad ? 0xffbb22 : unit.profile.tracerNum);
          unit.rig.loadingRocketGlowMat.emissiveIntensity = 0.6 + unit.lockProgress * 3.4;
          unit.rig.lockLedMat.color.setHex(unit.lockProgress >= 0.99 ? 0x4dff9b : isSuperLoad ? 0xffcf40 : 0xff6b35);
          unit.rig.lockLedMat.emissive.setHex(unit.lockProgress >= 0.99 ? 0x22e07a : isSuperLoad ? 0xffaa00 : 0xff4400);
          unit.rig.lockLedMat.emissiveIntensity = 1.2 + unit.lockProgress * 2.5;
        }

        // Auto-release queued player rocket OR auto-fire both cannons at clear reticle targets!
        if (unit.lockQueuedWeapon && unit.lockProgress >= 0.99) {
          const useSuper = unit.lockQueuedWeapon === 'super' && unit.superRocketCooldown <= 0;
          const usePower = unit.lockQueuedWeapon === 'power' && unit.powerCooldown <= 0;
          if (useSuper) {
            this.fireRocket(unit, daemons, terrain, callbacks, true);
          } else if (usePower) {
            this.fireRocket(unit, daemons, terrain, callbacks, false);
          } else {
            unit.lockQueuedWeapon = null;
          }
        } else if (playerAutoFire && reticleTarget) {
          const clearAutoR = this.hasLineOfSight(
            terrain,
            unit.vehicle.posX,
            unit.vehicle.posY + 1.85,
            unit.vehicle.posZ,
            reticleTarget.vehicle.posX,
            reticleTarget.vehicle.posY + 0.85,
            reticleTarget.vehicle.posZ,
          );
          const distAutoR = Math.hypot(
            reticleTarget.vehicle.posX - unit.vehicle.posX,
            reticleTarget.vehicle.posZ - unit.vehicle.posZ,
          );
          if (clearAutoR && distAutoR < 260) {
            if (unit.powerCooldown <= 0) {
              this.fireRocket(unit, daemons, terrain, callbacks, false);
            } else if (unit.superRocketCooldown <= 0) {
              this.fireRocket(unit, daemons, terrain, callbacks, true);
            }
          }
        }
        void driverInside;
        continue;
      }

      const incomingRocket = gunnerInside ? this.pickIncomingRocket(unit, terrain) : null;
      const target = this.pickBestTarget(unit);
      const siegeStation = this.pickSiegeStation(unit, target, playerAutoFire);
      unit.targetId = target ? target.profile.id : null;

      if (gunnerInside && incomingRocket) {
        const dx = incomingRocket.x - unit.vehicle.posX;
        const dy = incomingRocket.y - (unit.vehicle.posY + 1.8);
        const dz = incomingRocket.z - unit.vehicle.posZ;
        const dist = Math.hypot(dx, dz);
        const tFlight = dist / ((185 + (unit.weaponTier - 1) * 18) * 1.2);
        const aimX = incomingRocket.x + incomingRocket.vx * tFlight - unit.vehicle.posX;
        const aimY = incomingRocket.y + incomingRocket.vy * tFlight - (unit.vehicle.posY + 1.8);
        const aimZ = incomingRocket.z + incomingRocket.vz * tFlight - unit.vehicle.posZ;
        const worldAimYaw = Math.atan2(aimX, aimZ);
        const desiredLocalYaw = wrapAngle(worldAimYaw - unit.vehicle.yaw);
        const desiredPitch = Math.max(-0.44, Math.min(0.68, Math.atan2(aimY, Math.max(1, dist))));
        const diffY = wrapAngle(desiredLocalYaw - unit.turretYaw);
        const slew = 9.2 * proxMult;
        unit.turretYaw = wrapAngle(unit.turretYaw + Math.max(-slew * dt, Math.min(slew * dt, diffY)));
        unit.turretPitch += (desiredPitch - unit.turretPitch) * Math.min(1, dt * 15.5 * proxMult);
        unit.rig.turretYawPivot.rotation.y = unit.turretYaw;
        unit.rig.turretPitchPivot.rotation.x = -unit.turretPitch;

        if (Math.abs(diffY) < 0.42 && unit.fireCooldown <= 0) {
          const playerDist = player
            ? Math.hypot(unit.vehicle.posX - player.vehicle.posX, unit.vehicle.posZ - player.vehicle.posZ)
            : 0;
          this.fireTracer(unit, daemons, callbacks, playerDist);
          unit.fireCooldown = 0.082;
        }
      } else if (gunnerInside && siegeStation) {
        const dx = siegeStation.x - unit.vehicle.posX;
        const dy = siegeStation.y + 5 - (unit.vehicle.posY + 1.8);
        const dz = siegeStation.z - unit.vehicle.posZ;
        const dist = Math.hypot(dx, dz);
        const diffY = wrapAngle(wrapAngle(Math.atan2(dx, dz) - unit.vehicle.yaw) - unit.turretYaw);
        const slew = 7.15 * proxMult;
        unit.turretYaw = wrapAngle(unit.turretYaw + Math.max(-slew * dt, Math.min(slew * dt, diffY)));
        const desiredPitch = Math.max(-0.44, Math.min(0.46, Math.atan2(dy, Math.max(1, dist))));
        unit.turretPitch += (desiredPitch - unit.turretPitch) * Math.min(1, dt * 12.6);
        unit.rig.turretYawPivot.rotation.y = unit.turretYaw;
        unit.rig.turretPitchPivot.rotation.x = -unit.turretPitch;
        unit.targetId = null;
        unit.lockTargetId = null;
        unit.lockProgress = 0;

        const aligned = Math.abs(diffY) < 0.12;
        if (aligned && unit.fireCooldown <= 0) {
          const playerDist = player
            ? Math.hypot(unit.vehicle.posX - player.vehicle.posX, unit.vehicle.posZ - player.vehicle.posZ)
            : 0;
          this.fireTracer(unit, daemons, callbacks, playerDist);
          unit.fireCooldown = (isPlayerUnit ? 0.068 : 0.12) * Math.max(0.55, 1 - unit.gunsLevel * 0.045);
        }
        // Bots spend standard rockets on the siege; the player keeps theirs for manual use
        if (!isPlayerUnit && aligned && unit.powerCooldown <= 0 && dist < 90) {
          this.fireRocket(unit, daemons, terrain, callbacks, false);
        }
      } else if (gunnerInside && target) {
        const dx = target.vehicle.posX - unit.vehicle.posX;
        const dy = target.vehicle.posY + 0.5 - (unit.vehicle.posY + 1.8);
        const dz = target.vehicle.posZ - unit.vehicle.posZ;
        const dist = Math.hypot(dx, dz);
        const tFlight = dist / ((185 + (unit.weaponTier - 1) * 18) * 1.2);
        // Predictive lead targeting scaled by Gunner Proximity boost!
        const aimX = target.vehicle.posX + target.vehicle.velX * tFlight - unit.vehicle.posX;
        const aimY = target.vehicle.posY + 0.5 + target.vehicle.velY * tFlight * 0.5 - (unit.vehicle.posY + 1.8);
        const aimZ = target.vehicle.posZ + target.vehicle.velZ * tFlight - unit.vehicle.posZ;
        const worldAimYaw = Math.atan2(aimX, aimZ);
        const desiredLocalYaw = wrapAngle(worldAimYaw - unit.vehicle.yaw);
        const desiredPitch = Math.max(-0.44, Math.min(0.46, Math.atan2(aimY, Math.max(1, dist))));

        const diffY = wrapAngle(desiredLocalYaw - unit.turretYaw);
        const slew = 7.15 * proxMult;
        unit.turretYaw = wrapAngle(unit.turretYaw + Math.max(-slew * dt, Math.min(slew * dt, diffY)));
        unit.turretPitch += (desiredPitch - unit.turretPitch) * Math.min(1, dt * 12.6 * proxMult);

        unit.rig.turretYawPivot.rotation.y = unit.turretYaw;
        unit.rig.turretPitchPivot.rotation.x = -unit.turretPitch;

        const clearLos = this.hasLineOfSight(
          terrain,
          unit.vehicle.posX,
          unit.vehicle.posY + 1.85,
          unit.vehicle.posZ,
          target.vehicle.posX,
          target.vehicle.posY + 0.85,
          target.vehicle.posZ,
        );

        const isPlayer = unit.profile.id === 0;
        const wantsMg = isPlayer
          ? (playerManualFire || (playerAutoFire && clearLos && dist < 143 * proxMult && Math.abs(diffY) < 0.61))
          : (clearLos && dist < 141 * proxMult && Math.abs(diffY) < 0.505);

        const ratePenalty = unit.parts.turret < 40 ? 1.55 : 1.0;
        const tierRate = unit.weaponTier === 3 ? 0.72 : unit.weaponTier === 2 ? 0.86 : 1.0;
        const gunRate = Math.max(0.55, 1 - unit.gunsLevel * 0.045);
        const reloadFireRate = 1 / (1 + unit.reloadLevel * 0.035);
        if (wantsMg && unit.fireCooldown <= 0) {
          const playerDist = player
            ? Math.hypot(unit.vehicle.posX - player.vehicle.posX, unit.vehicle.posZ - player.vehicle.posZ)
            : 0;
          this.fireTracer(unit, daemons, callbacks, playerDist);
          unit.fireCooldown = (isPlayer ? 0.068 : 0.12) * ratePenalty * tierRate * gunRate * reloadFireRate;
        }

        // 3-Stage Precision Lock-On System: steady buggy locks 50% faster; Magnet Core widens cone & speeds lock!
        const isStationary = !unit.vehicle.airborne && unit.vehicle.speedAbs < 1.5;
        unit.lockStationary = isStationary;
        const alignBoost = Math.max(0.82, 1.26 - Math.abs(diffY) * 0.65);
        const rangeBoost = dist < 68 ? 1.18 : dist < 115 ? 1.0 : 0.86;
        const magnetCone = 0.78 + unit.magnetLevel * 0.05;
        const magnetLockMult = 1 + unit.magnetLevel * 0.08;
        const canLock = gunnerInside && clearLos && dist < 180 * proxMult && Math.abs(diffY) < magnetCone;
        if (canLock) {
          if (unit.lockTargetId !== target.profile.id) {
            unit.lockTargetId = target.profile.id;
            unit.lockProgress = Math.max(0, unit.lockProgress * 0.2);
          }
          const rate = computeLockRate(isStationary) * alignBoost * rangeBoost * magnetLockMult;
          unit.lockProgress = Math.min(1, unit.lockProgress + rate * dt);
        } else {
          // Graceful lock retention when briefly ducking behind a dune ridge
          unit.lockProgress = Math.max(0, unit.lockProgress - dt * 0.52);
          if (unit.lockProgress <= 0) unit.lockTargetId = null;
        }

        // Visible loading rocket slides forward & glows brightly on the launcher pod while charging/locking!
        const rocketAvailable = unit.powerCooldown <= 0 || unit.superRocketCooldown <= 0;
        const showLoadingRocket = rocketAvailable && (unit.lockProgress > 0.04 || unit.lockQueuedWeapon !== null);
        unit.rig.loadingRocket.visible = showLoadingRocket;
        if (showLoadingRocket) {
          const isSuperLoad = unit.lockQueuedWeapon === 'super' || (unit.powerCooldown > 0 && unit.superRocketCooldown <= 0);
          unit.rig.loadingRocket.position.z = -0.34 + unit.lockProgress * 0.56;
          unit.rig.loadingRocket.scale.setScalar(isSuperLoad ? 1.38 : 1.0);
          unit.rig.loadingRocketGlowMat.emissive.setHex(isSuperLoad ? 0xffbb22 : unit.profile.tracerNum);
          unit.rig.loadingRocketGlowMat.emissiveIntensity = 0.6 + unit.lockProgress * 3.4;
          unit.rig.lockLedMat.color.setHex(unit.lockProgress >= 0.99 ? 0x4dff9b : isSuperLoad ? 0xffcf40 : 0xff6b35);
          unit.rig.lockLedMat.emissive.setHex(unit.lockProgress >= 0.99 ? 0x22e07a : isSuperLoad ? 0xffaa00 : 0xff4400);
          unit.rig.lockLedMat.emissiveIntensity = 1.2 + unit.lockProgress * 2.5;
        } else {
          unit.rig.lockLedMat.color.setHex(rocketAvailable ? 0x44e0a0 : 0x44505c);
          unit.rig.lockLedMat.emissive.setHex(rocketAvailable ? 0x22c87a : 0x101418);
          unit.rig.lockLedMat.emissiveIntensity = rocketAvailable ? 0.9 : 0.2;
        }

        // Auto-release queued player rocket the moment 2s lock hits 100%
        if (isPlayer && unit.lockQueuedWeapon && unit.lockProgress >= 0.99) {
          const useSuper = unit.lockQueuedWeapon === 'super' && unit.superRocketCooldown <= 0;
          const usePower = unit.lockQueuedWeapon === 'power' && unit.powerCooldown <= 0;
          if (useSuper) {
            this.fireRocket(unit, daemons, terrain, callbacks, true);
          } else if (usePower) {
            this.fireRocket(unit, daemons, terrain, callbacks, false);
          } else {
            unit.lockQueuedWeapon = null;
          }
        }

        // Auto-operated Power & Super cannons: fire at incoming enemies just like the machine gun!
        const wantsAutoCannon =
          isPlayer &&
          playerAutoFire &&
          !unit.lockQueuedWeapon &&
          clearLos &&
          dist < 143 * proxMult &&
          Math.abs(diffY) < 0.61;
        if (wantsAutoCannon) {
          if (unit.powerCooldown <= 0) {
            this.fireRocket(unit, daemons, terrain, callbacks, false);
          } else if (unit.superRocketCooldown <= 0) {
            this.fireRocket(unit, daemons, terrain, callbacks, true);
          }
        }

        // AI power weapon firing (fires after lock progresses!)
        if (!isPlayer && unit.powerCooldown <= 0 && clearLos && unit.wantFirePower && dist > 14 && dist < 104 && Math.abs(diffY) < 0.36 && unit.lockProgress >= 0.72) {
          this.fireRocket(unit, daemons, terrain, callbacks, false);
        }
        // AI Super Rocket launch every 30s when target is lined up & locked!
        if (!isPlayer && clearLos && unit.superRocketCooldown <= 0 && dist > 20 && dist < 120 && Math.abs(diffY) < 0.34 && unit.lockProgress >= 0.85) {
          this.fireRocket(unit, daemons, terrain, callbacks, true);
        }
      } else if (gunnerInside && unit.profile.id === 0 && playerManualFire && unit.fireCooldown <= 0) {
        // Player can fire straight ahead even with no target locked
        this.fireTracer(unit, daemons, callbacks, 0);
        unit.fireCooldown = 0.115;
      } else {
        unit.lockProgress = Math.max(0, unit.lockProgress - dt * 0.9);
        if (unit.lockProgress <= 0) {
          unit.lockTargetId = null;
          unit.rig.loadingRocket.visible = false;
        }
        // Slow return to forward rest pose
        unit.turretYaw = wrapAngle(unit.turretYaw + wrapAngle(-unit.turretYaw) * Math.min(1, dt * 2));
        unit.turretPitch *= Math.max(0, 1 - dt * 3);
        unit.rig.turretYawPivot.rotation.y = unit.turretYaw;
        unit.rig.turretPitchPivot.rotation.x = -unit.turretPitch;
      }

      // Silence player flag if driver ejected handled in engine
      void driverInside;
    }

    // 2. Step tracers + moving ground shadows + dust impact geysers + armor hits
    // Fast bolts cover several metres per frame, so move them in short sub-steps to keep hits
    // consistent at any frame rate
    for (const t of this.tracers) {
      if (!t.active) continue;
      const steps = Math.max(1, Math.ceil((Math.hypot(t.vx, t.vy, t.vz) * dt) / TRACER_SUBSTEP_M));
      for (let k = 0; k < steps && t.active; k++) {
        this.stepTracer(t, dt / steps, terrain, daemons, callbacks);
      }
    }

    // 3. Step rockets with rich smoke + fire variations, shadows & terrain-deforming hyper explosions!
    for (const r of this.rockets) {
      if (!r.active) continue;
      if (r.isNuke) {
        r.nukeFlightTime = (r.nukeFlightTime ?? 0) + dt;
        const dur = r.nukeFlightDuration ?? 3.2;
        const u = Math.min(1, r.nukeFlightTime / dur);
        const ox = r.nukeOriginX ?? r.x;
        const oy = r.nukeOriginY ?? r.y;
        const oz = r.nukeOriginZ ?? r.z;
        const tx = r.nukeTargetX ?? r.x;
        const ty = r.nukeTargetY ?? r.y;
        const tz = r.nukeTargetZ ?? r.z;
        const prevX = r.x;
        const prevY = r.y;
        const prevZ = r.z;
        const arcHeight = 96;
        r.x = ox + (tx - ox) * u;
        r.z = oz + (tz - oz) * u;
        r.y = oy + (ty - oy) * u + Math.sin(u * Math.PI) * arcHeight;
        r.vx = (r.x - prevX) / Math.max(0.001, dt);
        r.vy = (r.y - prevY) / Math.max(0.001, dt);
        r.vz = (r.z - prevZ) / Math.max(0.001, dt);
        r.mesh.position.set(r.x, r.y, r.z);
        _vC.set(r.x + r.vx, r.y + r.vy, r.z + r.vz);
        r.mesh.lookAt(_vC);
        r.flameMesh.scale.set(1.4 + Math.random() * 0.7, 1.5 + Math.random() * 1.1, 1.4 + Math.random() * 0.7);
        const gyN = sampleTerrainHeight(terrain, r.x, r.z);
        r.shadowMesh.position.set(r.x, gyN + 0.14, r.z);
        r.shadowMesh.rotation.y = Math.atan2(r.vx, r.vz);
        r.smokeTimer -= dt;
        if (r.smokeTimer <= 0) {
          r.smokeTimer = 0.045;
          emitCustomParticle(
            daemons, r.x, r.y, r.z,
            (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4,
            0.85, 1.0, 0.25, 3.1, 0.65, 1.6, -0.8, 5,
          );
          emitCustomParticle(
            daemons, r.x, r.y, r.z,
            (Math.random() - 0.5) * 2.0, 1.4, (Math.random() - 0.5) * 2.0,
            0.22, 0.22, 0.2, 4.2, 2.1, 1.0, -1.0, 6,
          );
        }
        if (u >= 1) {
          r.active = false;
          r.isNuke = false;
          r.mesh.visible = false;
          r.mesh.scale.setScalar(1);
          r.shadowMesh.visible = false;
          this.triggerNuclearDetonation(tx, tz, r.nukeTargetStationId ?? null, r.ownerId, daemons, terrain, callbacks);
        }
        continue;
      }
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        r.shadowMesh.visible = false;
        this.triggerHyperExplosion(r.x, r.y, r.z, r.ownerId, r.weapon, 11.5, 52, daemons, terrain, callbacks, true);
        continue;
      }

      // Smart iterative lead-intercept homing toward locked target (stationary lock flies razor-precise!)
      if (r.targetId !== null) {
        const tgt = this.units[r.targetId];
        if (tgt && tgt.alive) {
          const spd = Math.hypot(r.vx, r.vy, r.vz) || 74;
          const lead = computeLeadInterceptPoint(
            r.x, r.y, r.z, spd,
            tgt.vehicle.posX, tgt.vehicle.posY + 0.65, tgt.vehicle.posZ,
            tgt.vehicle.velX, tgt.vehicle.velY, tgt.vehicle.velZ,
            r.precisePath ? 3 : 1,
          );
          const dx = lead.x - r.x;
          const dy = lead.y - r.y;
          const dz = lead.z - r.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          const turn = Math.min(1, dt * (r.precisePath ? 4.4 : 1.75) * (r.homingBonus ?? 1.0));
          r.vx += ((dx / len) * spd - r.vx) * turn;
          r.vy += ((dy / len) * spd - r.vy) * turn;
          r.vz += ((dz / len) * spd - r.vz) * turn;
        }
      }

      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      // Stationary locked rockets compensate gravity cleanly along their guided path
      r.vy -= (r.precisePath ? 0.45 : 2.4) * dt;

      r.mesh.position.set(r.x, r.y, r.z);
      _vC.set(r.x + r.vx, r.y + r.vy, r.z + r.vz);
      r.mesh.lookAt(_vC);
      r.flameMesh.scale.set(0.85 + Math.random() * 0.45, 0.8 + Math.random() * 0.75, 0.85 + Math.random() * 0.45);

      const gy = sampleTerrainHeight(terrain, r.x, r.z);
      r.shadowMesh.position.set(r.x, gy + 0.1, r.z);
      r.shadowMesh.rotation.y = Math.atan2(r.vx, r.vz);

      // Rocket smoke & fire trail (frustum-culled + throttled & distance-culled for 60 FPS!)
      r.smokeTimer -= dt;
      const p0 = this.units[0];
      const rDistSq = p0 ? (r.x - p0.vehicle.posX) ** 2 + (r.z - p0.vehicle.posZ) ** 2 : 0;
      if (r.smokeTimer <= 0 && rDistSq < 110 * 110 && this.isPointVisible(r.x, r.y, r.z, 8)) {
        r.smokeTimer = 0.068;
        const cB = _tmpCol.setHex(r.blastColor);
        const br = cB.r, bg = cB.g, bb = cB.b;
        const cS = _tmpCol.setHex(r.blastSecondary);
        const sr = cS.r, sg = cS.g, sb = cS.b;
        // Fire core variation
        const hot = Math.random();
        emitCustomParticle(
          daemons,
          r.x, r.y, r.z,
          (Math.random() - 0.5) * 2.2,
          (Math.random() - 0.5) * 2.2,
          (Math.random() - 0.5) * 2.2,
          hot > 0.5 ? sr : br,
          hot > 0.5 ? sg : bg,
          hot > 0.5 ? sb : bb,
          1.15 + Math.random() * 0.85,
          0.22 + Math.random() * 0.14,
          2.0,
          -0.6,
          5,
        );
        // Thick multi-shade billowing smoke cloud
        const ash = 0.22 + Math.random() * 0.34;
        emitCustomParticle(
          daemons,
          r.x + (Math.random() - 0.5) * 0.4,
          r.y + (Math.random() - 0.5) * 0.4,
          r.z + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 1.4,
          1.1 + Math.random() * 1.5,
          (Math.random() - 0.5) * 1.4,
          ash, ash * 0.96, ash * 0.92,
          1.7 + Math.random() * 1.1,
          1.35 + Math.random() * 0.85,
          1.3,
          -0.8,
          6,
        );
      }

      // Check impact against ground or any enemy buggy (tight proximity airburst fuse on locked precision rockets!)
      let exploded = r.y <= gy + 0.35;
      if (!exploded) {
        const proxSq = r.precisePath ? 13.0 : 8.2;
        for (const unit of this.units) {
          if (!unit.alive || unit.profile.id === r.ownerId) continue;
          if (unit.profile.team === this.getOwnerTeam(r.ownerId)) continue; // teammates don't block rockets
          const dx = r.x - unit.vehicle.posX;
          const dy = r.y - (unit.vehicle.posY + 0.65);
          const dz = r.z - unit.vehicle.posZ;
          if (dx * dx + dz * dz < proxSq && Math.abs(dy) < (r.precisePath ? 2.65 : 2.3)) {
            exploded = true;
            break;
          }
        }
      }

      if (exploded) {
        r.active = false;
        r.mesh.visible = false;
        r.mesh.scale.setScalar(1);
        r.shadowMesh.visible = false;
        const pMult = r.powerMult ?? 1;
        const rOwnerBlast = this.units[r.ownerId];
        const blastRadMult =
          (1 + (rOwnerBlast?.blastLevel ?? 0) * 0.1 + (rOwnerBlast?.superNovaLevel ?? 0) * 0.12) *
          (rOwnerBlast ? this.getUnitMagnifier(r.ownerId).blastMultiplier : 1);
        const blastR = (r.isSuper ? 28.5 : 16.8) * pMult * blastRadMult;
        const blastD = (r.isSuper ? SUPER_ROCKET_DIRECT_DAMAGE : ROCKET_DIRECT_DAMAGE) * pMult;
        this.triggerHyperExplosion(r.x, r.y, r.z, r.ownerId, r.weapon, blastR, blastD, daemons, terrain, callbacks, true, r.isSuper);
      }
    }

    // 4. Animate photorealistic movie explosions (flash core + Mach shock dome + ground ring + dynamic light decay)
    for (const ex of this.explosions) {
      if (!ex.active) continue;
      ex.age += dt;
      const t = ex.age / ex.duration;
      if (t >= 1) {
        ex.active = false;
        ex.group.visible = false;
        if (ex.flashLight) ex.flashLight.intensity = 0;
        continue;
      }

      // Blinding white-hot flash core rising fast
      const coreScale = ex.scaleMax * (0.42 + Math.pow(t, 0.34) * 1.35);
      ex.coreBall.scale.setScalar(Math.max(0.05, coreScale * (1 - t * 0.65)));
      ex.coreBall.position.y = t * 5.2;
      (ex.coreBall.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - Math.pow(t, 0.5) * 1.25);

      // Bigger fiery outer combustion fireball bloom
      const fireScale = ex.scaleMax * (0.5 + Math.pow(t, 0.42) * 1.85);
      ex.fireBall.scale.setScalar(Math.max(0.08, fireScale * (1 - t * 0.32)));
      ex.fireBall.position.y = t * 6.8;
      (ex.fireBall.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - Math.pow(t, 0.7)) * 0.92);

      // Expanding translucent Mach condensation shockwave dome
      const domeScale = ex.scaleMax * (0.38 + t * 2.8);
      ex.shockDome.scale.setScalar(domeScale);
      (ex.shockDome.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.32 * (1 - t));

      // Expanding heated dust/fire ground shock ring
      const rScale = ex.scaleMax * (0.48 + t * 3.5);
      ex.groundRing.scale.setScalar(rScale);
      (ex.groundRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.68);

      if (ex.emberGroup.visible) {
        ex.emberGroup.scale.setScalar(ex.scaleMax * (0.65 + t * 1.5));
        ex.emberGroup.rotation.y += dt * 7.5;
        ex.emberGroup.children.forEach((c) => {
          ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 1.6);
        });
      }

      if (ex.flashLight) {
        ex.flashLight.intensity = ex.flashLight.userData.lit === false ? 0 : Math.max(0, 135 * Math.pow(1 - t, 2.5));
      }
    }

    // 5. Step bouncing 3D debris fragments
    for (const d of this.debris) {
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.vy -= 22.0 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;
      d.rz += d.vrz * dt;

      const gy = sampleTerrainHeight(terrain, d.x, d.z);
      if (d.y < gy + 0.12) {
        d.y = gy + 0.12;
        if (d.bounces < 3 && Math.abs(d.vy) > 2.2) {
          d.vy = -d.vy * 0.42;
          d.vx *= 0.68;
          d.vz *= 0.68;
          d.vrx *= 0.72;
          d.vrz *= 0.72;
          d.bounces++;
        } else {
          d.vy = 0;
          d.vx *= Math.max(0, 1 - dt * 5);
          d.vz *= Math.max(0, 1 - dt * 5);
          d.vrx *= 0.85;
          d.vry *= 0.85;
          d.vrz *= 0.85;
        }
      }

      d.mesh.position.set(d.x, d.y, d.z);
      d.mesh.rotation.set(d.rx, d.ry, d.rz);
    }

    void _up;
  }

  private repairNearbyAllies(st: ArenaStationRuntime, healPerSec: number, dt: number): void {
    const heal = healPerSec * getStationPowerScale(st.turretLevel) * dt;
    for (const u of this.units) {
      if (!u.alive || u.profile.team !== st.owner || u.hp >= u.maxHp) continue;
      if (Math.hypot(u.vehicle.posX - st.x, u.vehicle.posZ - st.z) > STATION_REPAIR_RADIUS) continue;
      u.hp = Math.min(u.maxHp, u.hp + heal);
      u.parts.hull = Math.round((u.hp / u.maxHp) * 100);
    }
  }

  /** Fires one volley of the station's own weapon type at every locked target it can see. */
  private fireStationVolley(
    st: ArenaStationRuntime,
    targets: Array<{ unit: CombatUnit; dist: number }>,
    terrain: TerrainData,
    daemons: DaemonSystemState,
    callbacks?: CombatCallbacks,
  ): void {
    const weapon = getStationWeapon(st.type);
    const isMissile = getStationWeaponClass(st.type) === 'missile';
    const damage = weapon.damage * getStationPowerScale(st.turretLevel);
    const teamHex = st.owner === 'alpha' ? 0xffa62b : 0xff3b47;
    const vScale = st.visual?.visualScale ?? 1;
    const turretCount = Math.max(1, Math.min(st.visual?.defenseTurrets.length ?? 1, st.turretLevel));
    const maxTargets = getStationTargetCount(st.turretLevel);
    let engaged = 0;

    for (const { unit: target } of targets) {
      if (engaged >= maxTargets) break;
      // Fire from a turret that is tracking this target and has swung onto it
      let turret: ArenaStationVisual['defenseTurrets'][number] | undefined;
      let trackingAny = false;
      const tlist = st.visual?.defenseTurrets ?? [];
      for (let k = 0; k < turretCount; k++) {
        const cand = tlist[(k + this.stationShotRotor) % turretCount];
        if (!cand || cand.aimTargetId !== target.profile.id) continue;
        trackingAny = true;
        if (cand.aligned) {
          turret = cand;
          break;
        }
      }
      if (st.visual && tlist.length > 0 && !turret) {
        if (trackingAny) continue; // still swinging round
        turret = tlist[(engaged + Math.floor(this.flagWaveTime * 2.2)) % turretCount];
      }
      this.stationShotRotor++;
      const gYaw = st.visual?.group.rotation.y ?? 0;
      const cg = Math.cos(gYaw);
      const sgn = Math.sin(gYaw);
      const ox = st.x + (turret ? (turret.baseLocal.x * cg + turret.baseLocal.z * sgn) * vScale : 0);
      const oy = st.y + (turret ? turret.baseLocal.y * vScale : 4.6);
      const oz = st.z + (turret ? (-turret.baseLocal.x * sgn + turret.baseLocal.z * cg) * vScale : 0);
      const v = target.vehicle;
      if (!this.hasLineOfSight(terrain, ox, oy, oz, v.posX, v.posY + 1, v.posZ)) continue;

      const lead = computeLeadInterceptPoint(
        ox, oy, oz, weapon.speed,
        v.posX, v.posY + 0.7, v.posZ,
        v.velX, v.velY, v.velZ,
        2,
      );
      const flightSec = Math.hypot(lead.x - ox, lead.z - oz) / weapon.speed;
      const dropComp = isMissile ? 0 : 4.9 * flightSec * flightSec; // tracers fall at 9.8 m/s²
      const dx = lead.x - ox;
      const dy = lead.y + dropComp - oy;
      const dz = lead.z - oz;
      const invL = 1 / (Math.hypot(dx, dy, dz) || 1);
      const nx = dx * invL;
      const ny = dy * invL;
      const nz = dz * invL;

      if (isMissile) {
        const slot = this.rockets.find((r) => !r.active);
        if (!slot) break;
        slot.active = true;
        slot.isNuke = false;
        slot.ownerId = -100 - st.id;
        slot.weapon = st.owner === 'alpha' ? 'napalm' : 'acid';
        slot.x = ox + nx * 2.2;
        slot.y = oy + 0.8;
        slot.z = oz + nz * 2.2;
        slot.vx = nx * weapon.speed;
        slot.vy = ny * weapon.speed + 2.5;
        slot.vz = nz * weapon.speed;
        slot.life = 3.2;
        slot.smokeTimer = 0;
        slot.blastColor = st.owner === 'alpha' ? 0xff7a18 : 0xff2a4d;
        slot.blastSecondary = 0xfff0cc;
        slot.scorchHex = 0x10141a;
        slot.comicWord = 'DEFENSE!';
        slot.targetId = target.profile.id;
        slot.isSuper = false;
        slot.powerMult = damage / ROCKET_DIRECT_DAMAGE;
        slot.homingBonus = 1 + st.turretLevel * 0.04;
        slot.precisePath = false;
        (slot.flameMesh.material as THREE.MeshBasicMaterial).color.setHex(slot.blastColor);
        slot.mesh.scale.setScalar(1.35);
        slot.mesh.position.set(slot.x, slot.y, slot.z);
        _vC.set(slot.x + nx, slot.y + ny, slot.z + nz);
        slot.mesh.lookAt(_vC);
        slot.mesh.visible = true;
        slot.shadowMesh.visible = true;
        st.shotsFired += 1;
      } else {
        const isRail = getStationWeaponClass(st.type) === 'rail';
        for (let i = 0; i < weapon.projectiles; i++) {
          const bolt = this.tracers.find((tr) => !tr.active);
          if (!bolt) break;
          const side = (i - (weapon.projectiles - 1) * 0.5) * 0.5;
          bolt.active = true;
          bolt.ownerId = -100 - st.id;
          bolt.x = ox - nz * side + nx * 2.4;
          bolt.y = oy + ny * 2.4;
          bolt.z = oz + nx * side + nz * 2.4;
          bolt.vx = (nx + (Math.random() - 0.5) * weapon.spread) * weapon.speed;
          bolt.vy = (ny + (Math.random() - 0.5) * weapon.spread) * weapon.speed;
          bolt.vz = (nz + (Math.random() - 0.5) * weapon.spread) * weapon.speed;
          bolt.life = 1.35;
          bolt.damage = damage;
          // Each weapon family has its own tracer: white-hot rail slugs, violet ion bolts,
          // short orange flak pellets, green repair darts and team-coloured autocannon rounds
          const cls = getStationWeaponClass(st.type);
          bolt.colorNum =
            cls === 'ion' ? 0x9b7bff : cls === 'rail' ? 0xd8f6ff : cls === 'repair' ? 0x6dffb0 : cls === 'flak' ? 0xffb347 : teamHex;
          (bolt.mesh.material as THREE.MeshBasicMaterial).color.setHex(bolt.colorNum);
          if (isRail) bolt.mesh.scale.set(2.8, 2.8, 14);
          else if (cls === 'flak') bolt.mesh.scale.set(1.15, 1.15, 2.4);
          else bolt.mesh.scale.set(1.6, 1.6, 4.6);
          bolt.mesh.position.set(bolt.x, bolt.y, bolt.z);
          _vC.set(bolt.x + nx, bolt.y + ny, bolt.z + nz);
          bolt.mesh.lookAt(_vC);
          bolt.mesh.visible = true;
          bolt.shadowMesh.visible = true;
          st.shotsFired += 1;
        }
      }
      engaged++;
      callbacks?.onStationShot?.(ox, oz, getStationWeaponClass(st.type));

      if (turret) {
        turret.recoil = 0.52;
        turret.muzzleFlashTimer = 0.095;
        turret.muzzleFlash.visible = true;
        turret.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
        turret.muzzleFlash.scale.setScalar(1.35 + Math.random() * 0.65);
      }
      if (this.isPointVisible(ox, oy, oz, 12)) {
        for (let fp = 0; fp < 4; fp++) {
          const smoke = fp >= 2;
          const spd = smoke ? 9 : 27;
          emitCustomParticle(
            daemons,
            ox + nx * 2.6, oy + ny * 2.6, oz + nz * 2.6,
            nx * spd + (Math.random() - 0.5) * 4,
            ny * spd + Math.random() * 3.5,
            nz * spd + (Math.random() - 0.5) * 4,
            smoke ? 0.36 : 1.0,
            smoke ? 0.34 : st.owner === 'alpha' ? 0.72 : 0.34,
            smoke ? 0.32 : 0.2,
            smoke ? 1.8 : 0.95,
            smoke ? 0.65 : 0.22,
            smoke ? 1.6 : 2.8,
            smoke ? -1.4 : 3.2,
            smoke ? 6 : 5,
          );
        }
      }
    }

    if (engaged === 0) {
      st.turretFireCooldown = 0.25; // nothing in view: look again shortly
      return;
    }
    // Incoming fire suppresses the gun crew, which rewards coordinated sieges
    st.turretFireCooldown = weapon.cooldownSec * (st.siegeFlash > 0.3 ? 1.35 : 1);
    st.weaponHeat += getStationHeatPerVolley(st.type, st.turretLevel);
    if (st.weaponHeat >= 1) {
      st.weaponHeat = 1;
      st.overheatTimer = STATION_OVERHEAT_SEC;
    }
  }

  private stepTracer(
    t: TracerBolt,
    dt: number,
    terrain: TerrainData,
    daemons: DaemonSystemState,
    callbacks: CombatCallbacks,
  ): void {
    t.life -= dt;
    if (t.life <= 0) {
      t.active = false;
      t.mesh.visible = false;
      t.shadowMesh.visible = false;
      return;
    }
    const px0 = t.x;
    const py0 = t.y;
    const pz0 = t.z;
    t.x += t.vx * dt;
    t.y += t.vy * dt;
    t.z += t.vz * dt;
    t.vy -= 9.8 * dt; // realistic heavy ballistic bullet drop

    // Supersonic crack when an enemy round passes close to the player
    const me = this.units[0];
    if (callbacks.onBulletFlyby && me && me.alive && t.ownerId !== 0) {
      const ownerTeam = t.ownerId >= 0 ? this.units[t.ownerId]?.profile.team : undefined;
      if (ownerTeam !== 'alpha') {
        const sx = t.x - px0;
        const sy = t.y - py0;
        const sz = t.z - pz0;
        const qx = me.vehicle.posX - px0;
        const qy = me.vehicle.posY + 1 - py0;
        const qz = me.vehicle.posZ - pz0;
        const segL2 = sx * sx + sy * sy + sz * sz || 1;
        const u = (qx * sx + qy * sy + qz * sz) / segL2;
        if (u > 0 && u <= 1) {
          const cx = qx - sx * u;
          const cy = qy - sy * u;
          const cz = qz - sz * u;
          const miss = Math.sqrt(cx * cx + cy * cy + cz * cz);
          if (miss > 1.4 && miss < 9) {
            callbacks.onBulletFlyby(1 - (miss - 1.4) / 7.6, px0 + sx * u, pz0 + sz * u);
          }
        }
      }
    }

    t.mesh.position.set(t.x, t.y, t.z);
    _vC.set(t.x + t.vx, t.y + t.vy, t.z + t.vz);
    t.mesh.lookAt(_vC);

    // Update tracer ground shadow directly beneath the bolt!
    const gy = sampleTerrainHeight(terrain, t.x, t.z);
    t.shadowMesh.position.set(t.x, gy + 0.08, t.z);
    t.shadowMesh.rotation.y = Math.atan2(t.vx, t.vz);

    // Check terrain impact -> BULLETS LIFT UP DUST!
    if (t.y <= gy + 0.12) {
      t.active = false;
      t.mesh.visible = false;
      t.shadowMesh.visible = false;
      const surf = sampleTerrain(terrain, t.x, t.z).surface;
      const sp = SURFACE_PROPS[surf];
      // Crisp vertical dust plume kicked up by bullet impact
      for (let i = 0; i < 3; i++) {
        emitCustomParticle(
          daemons,
          t.x + (Math.random() - 0.5) * 0.4,
          gy + 0.16,
          t.z + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 4.0,
          3.5 + Math.random() * 5.2,
          (Math.random() - 0.5) * 4.0,
          sp.particleColor[0], sp.particleColor[1], sp.particleColor[2],
          0.95 + Math.random() * 0.9,
          0.55 + Math.random() * 0.45,
          1.9,
          4.5,
          0,
        );
      }
      // Small spark ricochet if hitting rock
      if (surf === 'rock' && callbacks.onRicochet && Math.random() < 0.35) {
        callbacks.onRicochet(t.x, t.z);
      }
      if (surf === 'rock') {
        _tmpCol.setHex(t.colorNum);
        emitCustomParticle(
          daemons, t.x, gy + 0.25, t.z,
          (Math.random() - 0.5) * 9, 6 + Math.random() * 5, (Math.random() - 0.5) * 9,
          _tmpCol.r, _tmpCol.g, _tmpCol.b, 0.35, 0.25, 1.0, 14, 5,
        );
      }
      return;
    }

    // Check mid-air shootdown of enemy rockets by machine gun tracers!
    let hitRocket = false;
    const tOwner = this.units[t.ownerId];
    if (tOwner) {
      for (let ri = 0; ri < this.rockets.length; ri++) {
        const r = this.rockets[ri];
        if (!r.active) continue;
        if (r.isNuke) continue;
        const rTeam = this.getOwnerTeam(r.ownerId);
        if (!rTeam || rTeam === tOwner.profile.team) continue;
        const rdx = t.x - r.x;
        const rdy = t.y - r.y;
        const rdz = t.z - r.z;
        if (rdx * rdx + rdy * rdy + rdz * rdz < 3.8 * 3.8) {
          r.active = false;
          r.mesh.visible = false;
          r.mesh.scale.setScalar(1);
          r.shadowMesh.visible = false;
          t.active = false;
          t.mesh.visible = false;
          t.shadowMesh.visible = false;
          for (let p = 0; p < 12; p++) {
            emitCustomParticle(
              daemons,
              r.x, r.y, r.z,
              (Math.random() - 0.5) * 18,
              (Math.random() - 0.5) * 18,
              (Math.random() - 0.5) * 18,
              1.0, p % 2 === 0 ? 0.85 : 0.42, 0.16,
              0.9 + Math.random() * 0.7,
              0.45 + Math.random() * 0.25,
              2.0,
              4.0,
              5,
            );
          }
          this.killFeed.unshift({
            id: this.killSeq++,
            killerName: tOwner.profile.name,
            killerColor: tOwner.profile.team === 'alpha' ? '#ff8c1a' : '#ff4554',
            victimName: 'ROCKET',
            victimColor: '#ffcc55',
            weapon: 'INTERCEPT',
            assetKind: 'intercept',
            ttl: 5.0,
          });
          if (this.killFeed.length > 4) this.killFeed.pop();
          if (tOwner.profile.id === 0) {
            this.statusBanner = 'ENEMY ROCKET INTERCEPTED!';
            this.statusBannerTimer = 2.4;
          }
          callbacks.onExplosion(r.x, r.y, r.z, 0.28, r.weapon);
          hitRocket = true;
          break;
        }
      }
    }
    if (hitRocket) return;

    // Check tracer hit against enemy Power Station superstructures (must summon teammates to breach!)
    if (t.ownerId >= 0) {
      const tUnitOwner = this.units[t.ownerId];
      if (tUnitOwner) {
        let hitStation = false;
        for (const st of this.stations) {
          if (st.owner === 'neutral' || st.owner === tUnitOwner.profile.team) continue;
          const dxs = t.x - st.x;
          const dzs = t.z - st.z;
          if (dxs * dxs + dzs * dzs <= (st.radius * 0.58) ** 2 && t.y >= st.y && t.y <= st.y + 18) {
            this.damageStationSuperstructure(st, t.damage, t.ownerId, daemons, terrain, callbacks);
            t.active = false;
            t.mesh.visible = false;
            t.shadowMesh.visible = false;
            hitStation = true;
            break;
          }
        }
        if (hitStation) return;
      }
    }

    // Check hit against buggies (including lethal driver & gunner headshots!)
    for (const unit of this.units) {
      if (!unit.alive || unit.profile.id === t.ownerId) continue;
      if (t.ownerId <= -100) {
        const stOwner = this.stations[-100 - t.ownerId];
        if (stOwner && stOwner.owner === unit.profile.team) continue;
      }
      const owner = t.ownerId >= 0 ? this.units[t.ownerId] : undefined;
      if (owner && owner.profile.team === unit.profile.team) continue; // no friendly fire!

      // Check exact world-space driver & gunner helmet spheres first
      const sinU = Math.sin(unit.vehicle.yaw);
      const cosU = Math.cos(unit.vehicle.yaw);
      const driverInside = unit.crew[0].state === 'inside';
      const gunnerInside = unit.crew[1].state === 'inside';
      const dHeadX = unit.vehicle.posX + 0.24 * cosU - 0.14 * sinU;
      const dHeadY = unit.vehicle.posY + 0.87;
      const dHeadZ = unit.vehicle.posZ - 0.24 * sinU - 0.14 * cosU;
      const gHeadX = unit.vehicle.posX - 0.40 * sinU;
      const gHeadY = unit.vehicle.posY + 2.02;
      const gHeadZ = unit.vehicle.posZ - 0.40 * cosU;

      const isDriverHeadshot =
        driverInside &&
        (t.x - dHeadX) ** 2 + (t.y - dHeadY) ** 2 + (t.z - dHeadZ) ** 2 < 0.36 * 0.36;
      const isGunnerHeadshot =
        gunnerInside &&
        (t.x - gHeadX) ** 2 + (t.y - gHeadY) ** 2 + (t.z - gHeadZ) ** 2 < 0.36 * 0.36;

      if (owner && (isDriverHeadshot || isGunnerHeadshot)) {
        // Only a hand-aimed shot is an instant takedown; auto-aimed ones are a heavy critical hit
        const isAimedShot = owner.profile.id === 0 && this.manualGunner;
        if (owner.profile.id === 0) {
          this.statusBanner = isAimedShot
            ? isGunnerHeadshot ? 'HEADSHOT! GUNNER ELIMINATED' : 'HEADSHOT! DRIVER ELIMINATED'
            : 'CRITICAL HEAD HIT';
          this.statusBannerTimer = 2.8;
        } else if (unit.profile.id === 0) {
          this.statusBanner = isGunnerHeadshot ? 'GUNNER HEADSHOT!' : 'DRIVER HEADSHOT!';
          this.statusBannerTimer = 2.8;
        }
        callbacks.onHitConfirm?.(t.ownerId === 0, true);
        this.applyDamage(
          unit,
          isAimedShot ? unit.maxHp * 2.5 : t.damage * 4,
          t.x, t.y, t.z,
          t.ownerId,
          isAimedShot ? 'HEADSHOT' : 'MG',
          daemons,
          callbacks,
        );
        t.active = false;
        t.mesh.visible = false;
        t.shadowMesh.visible = false;
        break;
      }

      const dx = t.x - unit.vehicle.posX;
      const dy = t.y - (unit.vehicle.posY + 0.55);
      const dz = t.z - unit.vehicle.posZ;
      if (dx * dx + dz * dz < 4.4 && Math.abs(dy) < 1.65) {
        const hitStation = t.ownerId <= -100 ? this.stations[-100 - t.ownerId] : undefined;
      const stationWeapon = hitStation ? getStationWeapon(hitStation.type) : null;
      if (stationWeapon && stationWeapon.empSec > 0) {
        unit.empSlowTimer = Math.max(unit.empSlowTimer, stationWeapon.empSec);
        unit.lockProgress = Math.max(0, unit.lockProgress - 0.08);
      }
      if (stationWeapon && stationWeapon.tireSlowSec > 0) {
        unit.tireSlowTimer = Math.max(unit.tireSlowTimer, stationWeapon.tireSlowSec);
      }
      callbacks.onHitConfirm?.(t.ownerId === 0, t.damage >= 18);
        for (let sp = 0; sp < 4; sp++) {
          emitCustomParticle(
            daemons,
            t.x, t.y, t.z,
            (Math.random() - 0.5) * 16,
            3 + Math.random() * 9,
            (Math.random() - 0.5) * 16,
            1.0,
            0.78 + Math.random() * 0.2,
            0.28,
            0.38 + Math.random() * 0.25,
            0.22,
            1.8,
            11.0,
            5,
          );
        }
        this.applyDamage(
          unit,
          t.damage,
          t.x, t.y, t.z,
          t.ownerId,
          stationWeapon ? stationWeapon.label : 'MG',
          daemons,
          callbacks,
        );
        t.active = false;
        t.mesh.visible = false;
        t.shadowMesh.visible = false;
        break;
      }
    }
  }

  public dispose(): void {
    this.scene.remove(this.group);
    this.tracerGeo.dispose();
    this.tracerTipGeo.dispose();
    this.tracerShadowGeo.dispose();
    this.shadowMat.dispose();
    this.ringGeo.dispose();
    this.sphereGeo.dispose();
    this.debrisPlateGeo.dispose();
    this.debrisTubeGeo.dispose();
    for (const t of this.tracers) {
      (t.mesh.material as THREE.Material).dispose();
      t.mesh.children.forEach((c) => ((c as THREE.Mesh).material as THREE.Material).dispose());
    }
    for (const r of this.rockets) {
      r.mesh.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).geometry.dispose();
          const m = (o as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
          else m.dispose();
        }
      });
    }
    for (const e of this.explosions) {
      (e.coreBall.material as THREE.Material).dispose();
      (e.shockDome.material as THREE.Material).dispose();
      (e.groundRing.material as THREE.Material).dispose();
      e.emberGroup.children.forEach((c) => ((c as THREE.Mesh).material as THREE.Material).dispose());
    }
    for (const d of this.debris) (d.mesh.material as THREE.Material).dispose();
    this.nukeLockLineGeo.dispose();
    this.nukeLockLineMat.dispose();
    this.nukeTargetRing.geometry.dispose();
    this.nukeTargetRingInner.geometry.dispose();
    this.nukeTargetRingMat.dispose();
    this.nukeCloudGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = (o as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
        else m.dispose();
      }
    });
    this.nukeCloudStem.geometry.dispose();
    this.nukeCloudCap.geometry.dispose();
    this.nukeCloudRing.geometry.dispose();
    this.nukeCloudRing2.geometry.dispose();
  }
}
