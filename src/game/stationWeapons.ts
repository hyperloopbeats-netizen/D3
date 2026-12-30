import type { StationType } from './types';

/**
 * Power station weapon doctrines.
 *
 * Each station family fights differently, so every one has a strength and a way to beat it:
 * - autocannon: steady mid-range fire; overheats, so bait it and push while it vents
 * - missile:    splash damage; rockets are slow enough to shoot down
 * - rail:       heavy long-range shot with a slow aim; blind up close, so rush it
 * - ion:        light damage, slows vehicles and breaks rocket locks
 * - flak:       lethal up close and shreds tyres; out-range it
 * - repair:     weak gun, but heals friendly vehicles nearby
 */
export type StationWeaponClass = 'autocannon' | 'missile' | 'rail' | 'ion' | 'flak' | 'repair';

export interface StationWeaponSpec {
  label: string;
  baseRange: number;
  rangePerLevel: number;
  /** Targets closer than this cannot be hit. */
  minRange: number;
  /** Damage of a single projectile at level 1. */
  damage: number;
  projectiles: number;
  cooldownSec: number;
  /** How long a target must be tracked before the first shot. */
  aimSec: number;
  speed: number;
  spread: number;
  /** Seconds of continuous fire before overheating, at level 1. */
  sustainSec: number;
  empSec: number;
  tireSlowSec: number;
  healPerSec: number;
}

const base = { minRange: 0, empSec: 0, tireSlowSec: 0, healPerSec: 0 };

export const STATION_WEAPONS: Record<StationWeaponClass, StationWeaponSpec> = {
  autocannon: { ...base, label: 'AUTOCANNON', baseRange: 90, rangePerLevel: 3, damage: 7, projectiles: 2, cooldownSec: 0.32, aimSec: 0.6, speed: 215, spread: 0.018, sustainSec: 6 },
  missile: { ...base, label: 'MISSILE BATTERY', baseRange: 112, rangePerLevel: 3, damage: 70, projectiles: 1, cooldownSec: 3.2, aimSec: 1.0, speed: 72, spread: 0, sustainSec: 14 },
  rail: { ...base, label: 'RAIL CANNON', baseRange: 145, rangePerLevel: 4, minRange: 36, damage: 85, projectiles: 1, cooldownSec: 3.6, aimSec: 1.4, speed: 340, spread: 0.004, sustainSec: 15 },
  ion: { ...base, label: 'ION PROJECTOR', baseRange: 85, rangePerLevel: 3, damage: 5, projectiles: 2, cooldownSec: 0.5, aimSec: 0.5, speed: 200, spread: 0.014, sustainSec: 7, empSec: 1.4 },
  flak: { ...base, label: 'FLAK SHREDDER', baseRange: 54, rangePerLevel: 2, damage: 8, projectiles: 6, cooldownSec: 0.9, aimSec: 0.35, speed: 180, spread: 0.07, sustainSec: 6, tireSlowSec: 2.5 },
  repair: { ...base, label: 'REPAIR BEACON', baseRange: 70, rangePerLevel: 2, damage: 5, projectiles: 1, cooldownSec: 0.4, aimSec: 0.6, speed: 200, spread: 0.02, sustainSec: 6, healPerSec: 7 },
};

export const STATION_OVERHEAT_SEC = 4;
export const STATION_REPAIR_RADIUS = 48;

const CLASS_BY_TYPE: Record<StationType, StationWeaponClass> = {
  heal: 'repair',
  upgrade: 'autocannon',
  power_guns: 'autocannon',
  power_multishot: 'autocannon',
  power_reload: 'autocannon',
  power_rocket: 'missile',
  power_blast: 'missile',
  power_super_nova: 'missile',
  power_proximity: 'rail',
  power_crit: 'rail',
  power_super_rail: 'rail',
  power_emp: 'ion',
  power_magnet: 'ion',
  power_shield: 'ion',
  power_speed: 'flak',
  power_wheels: 'flak',
  power_jump: 'flak',
  power_super_hyper: 'flak',
  power_regen: 'repair',
  power_super_titan: 'autocannon',
};

const clampLevel = (level: number): number => Math.max(1, Math.min(10, level));

export function getStationWeaponClass(type: StationType): StationWeaponClass {
  return CLASS_BY_TYPE[type];
}

export function getStationWeapon(type: StationType): StationWeaponSpec {
  return STATION_WEAPONS[CLASS_BY_TYPE[type]];
}

export function getStationWeaponRange(type: StationType, level: number): number {
  const w = getStationWeapon(type);
  return w.baseRange + w.rangePerLevel * clampLevel(level);
}

/** Linear growth, x1 at level 1 to x2.44 at level 10, so no station can one-shot a healthy buggy. */
export function getStationPowerScale(level: number): number {
  return 1 + (clampLevel(level) - 1) * 0.16;
}

/** Higher levels cover more attackers at once instead of stacking every barrel on one. */
export function getStationTargetCount(level: number): number {
  const lv = clampLevel(level);
  return lv >= 8 ? 3 : lv >= 4 ? 2 : 1;
}

/** Heat (0..1) added by one volley. */
export function getStationHeatPerVolley(type: StationType, level: number): number {
  const w = getStationWeapon(type);
  return w.cooldownSec / (w.sustainSec + (clampLevel(level) - 1) * 0.4);
}

/** Distance a siege squad should hold to exploit this weapon's weakness. */
export function getSiegeStandoff(type: StationType, level: number): number {
  switch (getStationWeaponClass(type)) {
    case 'rail':
      return 28;
    case 'flak':
      return getStationWeaponRange(type, level) + 8;
    default:
      return 58;
  }
}

/** Turret turn rate in radians per second: light guns snap round, heavy guns swing slowly. */
const SLEW_BY_CLASS: Record<StationWeaponClass, number> = {
  autocannon: 2.6,
  missile: 1.7,
  rail: 0.95,
  ion: 2.2,
  flak: 3.2,
  repair: 2.2,
};

export function getStationTurretSlew(type: StationType): number {
  return SLEW_BY_CLASS[CLASS_BY_TYPE[type]];
}
