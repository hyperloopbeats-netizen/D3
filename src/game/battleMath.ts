/**
 * Battle momentum: one numeric model that ties personal upgrades, power-station upgrades and
 * face-to-face fights together.
 *
 * 1. Every buggy has a Power rating. Personal upgrades (armory tier and modules) count 10 each,
 *    power-station levels count 7 each and super-station levels count 18 each, all scaled by
 *    remaining hull so a wounded buggy brings less to a fight.
 * 2. In a fight, each buggy compares the summed Power of its side against the enemies within
 *    the engagement radius. Outnumbering or outgunning the other group pushes the damage
 *    multiplier up to x1.32; being outmatched drops it to x0.68. Two evenly matched groups
 *    fight at x1.00, so lone heroes need upgrades to beat a pack and groups pay off.
 * 3. Each team also carries a Momentum meter from 0 to 100. Kills, flag captures and station
 *    captures fill it, it drains slowly, and it adds up to +15% damage on top.
 * 4. Teammate lockdown multiplies damage and systems by 3, and every extra locked teammate
 *    within the combo radius adds +25% (the group combo).
 */

export const ENGAGEMENT_RADIUS = 85;
export const MOMENTUM_MAX = 100;
export const MOMENTUM_DECAY_PER_SEC = 1.2;
export const MOMENTUM_GAIN = { kill: 14, flag: 30, station: 18 } as const;
export const MOMENTUM_MAX_BONUS = 0.15;

export const LOCKDOWN_DURATION = 12;
export const LOCKDOWN_COOLDOWN = 45;
export const LOCKDOWN_RADIUS = 160;
export const LOCKDOWN_POWER_MULT = 3;
export const LOCKDOWN_COMBO_RADIUS = 48;
export const LOCKDOWN_COMBO_STEP = 0.25;

export interface PowerInputs {
  hp: number;
  maxHp: number;
  weaponTier: number;
  upgradeLevel: number;
  moduleLevels: Record<string, number>;
  stationLevels: Record<string, number>;
}

export interface PowerBreakdown {
  personal: number;
  station: number;
  superPts: number;
  rating: number;
}

const SUPER_KEYS = ['power_super_titan', 'power_super_hyper', 'power_super_rail', 'power_super_nova'];

export function computePowerBreakdown(u: PowerInputs): PowerBreakdown {
  let modules = 0;
  for (const k in u.moduleLevels) modules += u.moduleLevels[k] || 0;
  const personal = Math.max(0, u.weaponTier - 1) + Math.max(0, u.upgradeLevel) + modules;
  let station = 0;
  let superPts = 0;
  for (const k in u.stationLevels) {
    if (k === 'upgrade' || k === 'heal') continue;
    const lv = u.stationLevels[k] || 0;
    if (SUPER_KEYS.includes(k)) superPts += lv;
    else station += lv;
  }
  const hpFrac = u.maxHp > 0 ? Math.max(0, Math.min(1, u.hp / u.maxHp)) : 0;
  const rating = Math.round((100 + personal * 10 + station * 7 + superPts * 18) * (0.4 + 0.6 * hpFrac));
  return { personal, station, superPts, rating };
}

/** Damage multiplier from the power of your group against the enemy group you are fighting. */
export function groupMomentumMultiplier(allyPower: number, enemyPower: number): number {
  if (enemyPower <= 0 || allyPower <= 0) return 1;
  const ratio = allyPower / enemyPower;
  const m = 1 + 0.32 * Math.tanh(1.2 * Math.log(ratio));
  return Math.max(0.68, Math.min(1.32, m));
}

export function teamMomentumBonus(momentum: number): number {
  return 1 + (Math.max(0, Math.min(MOMENTUM_MAX, momentum)) / MOMENTUM_MAX) * MOMENTUM_MAX_BONUS;
}

/** Combo multiplier for a locked-down buggy with `lockedNearby` other locked teammates close by. */
export function lockdownComboMultiplier(lockedNearby: number): number {
  return 1 + Math.max(0, lockedNearby) * LOCKDOWN_COMBO_STEP;
}

/** Upgrade categories shown on the holographic tags, each 0..1. */
export interface UpgradeBars {
  guns: number;
  armor: number;
  mobility: number;
  blast: number;
  tech: number;
}

export function computeUpgradeBars(stationLevels: Record<string, number>, moduleLevels: Record<string, number>): UpgradeBars {
  const g = (k: string) => stationLevels[k] || 0;
  const m = (k: string) => moduleLevels[k] || 0;
  const norm = (v: number, max: number) => Math.max(0, Math.min(1, v / max));
  return {
    guns: norm(g('power_guns') + g('power_multishot') + g('power_crit') + m('gunner'), 22),
    armor: norm(g('power_shield') + g('power_regen') + g('power_super_titan') * 2 + m('sides') + m('front') + m('back') + m('top'), 26),
    mobility: norm(g('power_wheels') + g('power_speed') + g('power_jump') + g('power_super_hyper') * 2, 22),
    blast: norm(g('power_rocket') + g('power_blast') + g('power_proximity') + g('power_super_nova') * 2, 22),
    tech: norm(g('power_emp') + g('power_magnet') + g('power_reload') + g('power_super_rail') * 2, 22),
  };
}
