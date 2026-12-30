import type { StationLevels, StationType } from './types';

export type DoomColorId = 'crimson' | 'solar' | 'venom' | 'cyan' | 'cobalt' | 'violet';

export interface DoomColorFamily {
  id: DoomColorId;
  label: string;
  short: string;
  hex: string;
  stations: Array<keyof StationLevels>;
  domain: string;
}

export const DOOM_COLOR_FAMILIES: DoomColorFamily[] = [
  {
    id: 'crimson',
    label: 'Crimson Fury',
    short: 'CRM',
    hex: '#ff385c',
    stations: ['power_guns', 'power_rocket', 'power_blast'],
    domain: 'Ballistics & Blast',
  },
  {
    id: 'solar',
    label: 'Solar Core',
    short: 'SLR',
    hex: '#ffaa00',
    stations: ['upgrade', 'power_reload', 'power_super_nova'],
    domain: 'Ignition & Overclock',
  },
  {
    id: 'venom',
    label: 'Venom Drive',
    short: 'VNM',
    hex: '#a3ff12',
    stations: ['power_speed', 'power_wheels', 'power_regen'],
    domain: 'Velocity & Bio-Repair',
  },
  {
    id: 'cyan',
    label: 'Cyan Optics',
    short: 'CYN',
    hex: '#00e5ff',
    stations: ['power_proximity', 'power_jump', 'power_super_hyper'],
    domain: 'Precision & Vector',
  },
  {
    id: 'cobalt',
    label: 'Cobalt Aegis',
    short: 'CBL',
    hex: '#3b82f6',
    stations: ['power_shield', 'power_emp', 'power_super_titan'],
    domain: 'Bastion & EMP',
  },
  {
    id: 'violet',
    label: 'Violet Void',
    short: 'VLT',
    hex: '#d946ef',
    stations: ['power_multishot', 'power_magnet', 'power_crit', 'power_super_rail'],
    domain: 'Salvo & Rail Arcana',
  },
];

const STATION_TO_COLOR = new Map<StationType, DoomColorFamily>();
for (const fam of DOOM_COLOR_FAMILIES) {
  for (const st of fam.stations) {
    STATION_TO_COLOR.set(st, fam);
  }
}

export function getStationDoomColor(type: StationType): DoomColorFamily {
  return STATION_TO_COLOR.get(type) ?? DOOM_COLOR_FAMILIES[1];
}

export interface SuperSkillRecipe {
  id: string;
  name: string;
  colorA: DoomColorId;
  colorB: DoomColorId;
  bonusLabel: string;
  dmgPctPerLv: number;
  siegePctPerLv: number;
  blastPctPerLv: number;
  cooldownPctPerLv: number;
}

export const SUPER_SKILL_RECIPES: SuperSkillRecipe[] = [
  {
    id: 'hellfire',
    name: 'Hellfire Cataclysm',
    colorA: 'crimson',
    colorB: 'solar',
    bonusLabel: 'DMG + SPLASH',
    dmgPctPerLv: 9,
    siegePctPerLv: 6,
    blastPctPerLv: 8,
    cooldownPctPerLv: 2,
  },
  {
    id: 'railshard',
    name: 'Rail-Shard Obliterator',
    colorA: 'crimson',
    colorB: 'violet',
    bonusLabel: 'CRIT + BARRAGE',
    dmgPctPerLv: 11,
    siegePctPerLv: 5,
    blastPctPerLv: 3,
    cooldownPctPerLv: 3,
  },
  {
    id: 'siegebreaker',
    name: 'Siegebreaker Aegis',
    colorA: 'crimson',
    colorB: 'cobalt',
    bonusLabel: 'ANTI-TURRET',
    dmgPctPerLv: 6,
    siegePctPerLv: 16,
    blastPctPerLv: 5,
    cooldownPctPerLv: 2,
  },
  {
    id: 'blitzkrieg',
    name: 'Blitzkrieg Barrage',
    colorA: 'crimson',
    colorB: 'venom',
    bonusLabel: 'MOMENTUM DMG',
    dmgPctPerLv: 8,
    siegePctPerLv: 5,
    blastPctPerLv: 4,
    cooldownPctPerLv: 4,
  },
  {
    id: 'ionflare',
    name: 'Ion-Flare Vector',
    colorA: 'crimson',
    colorB: 'cyan',
    bonusLabel: 'PINPOINT BLAST',
    dmgPctPerLv: 8,
    siegePctPerLv: 8,
    blastPctPerLv: 6,
    cooldownPctPerLv: 3,
  },
  {
    id: 'plasmapulse',
    name: 'Plasma Pulse Overdrive',
    colorA: 'solar',
    colorB: 'cyan',
    bonusLabel: 'OVERCLOCK',
    dmgPctPerLv: 6,
    siegePctPerLv: 6,
    blastPctPerLv: 4,
    cooldownPctPerLv: 8,
  },
  {
    id: 'sunforged',
    name: 'Sunforged Bastion',
    colorA: 'solar',
    colorB: 'cobalt',
    bonusLabel: 'SIEGE CORE',
    dmgPctPerLv: 5,
    siegePctPerLv: 12,
    blastPctPerLv: 6,
    cooldownPctPerLv: 5,
  },
  {
    id: 'starburn',
    name: 'Starburn Accelerator',
    colorA: 'solar',
    colorB: 'venom',
    bonusLabel: 'HASTE NOVA',
    dmgPctPerLv: 7,
    siegePctPerLv: 5,
    blastPctPerLv: 7,
    cooldownPctPerLv: 6,
  },
  {
    id: 'solstice',
    name: 'Solstice Beam Array',
    colorA: 'solar',
    colorB: 'violet',
    bonusLabel: 'HYPER SALVO',
    dmgPctPerLv: 10,
    siegePctPerLv: 8,
    blastPctPerLv: 6,
    cooldownPctPerLv: 4,
  },
  {
    id: 'quantum',
    name: 'Quantum Homing Lance',
    colorA: 'cyan',
    colorB: 'violet',
    bonusLabel: 'LOCK BREACH',
    dmgPctPerLv: 10,
    siegePctPerLv: 7,
    blastPctPerLv: 2,
    cooldownPctPerLv: 5,
  },
  {
    id: 'cryoshield',
    name: 'EMP Frost Matrix',
    colorA: 'cyan',
    colorB: 'cobalt',
    bonusLabel: 'DISRUPTOR',
    dmgPctPerLv: 5,
    siegePctPerLv: 11,
    blastPctPerLv: 3,
    cooldownPctPerLv: 6,
  },
  {
    id: 'slipburst',
    name: 'Slipstream Surge',
    colorA: 'cyan',
    colorB: 'venom',
    bonusLabel: 'VECTOR FORCE',
    dmgPctPerLv: 6,
    siegePctPerLv: 4,
    blastPctPerLv: 3,
    cooldownPctPerLv: 7,
  },
  {
    id: 'juggernaut',
    name: 'Juggernaut Dynamo',
    colorA: 'cobalt',
    colorB: 'venom',
    bonusLabel: 'RAM & REGEN',
    dmgPctPerLv: 5,
    siegePctPerLv: 10,
    blastPctPerLv: 4,
    cooldownPctPerLv: 5,
  },
  {
    id: 'voidshield',
    name: 'Void-Mirror Ward',
    colorA: 'cobalt',
    colorB: 'violet',
    bonusLabel: 'EMP ANNIHILATE',
    dmgPctPerLv: 9,
    siegePctPerLv: 13,
    blastPctPerLv: 5,
    cooldownPctPerLv: 4,
  },
  {
    id: 'phantomsalvo',
    name: 'Phantom Storm Salvo',
    colorA: 'venom',
    colorB: 'violet',
    bonusLabel: 'RAPID VOID',
    dmgPctPerLv: 9,
    siegePctPerLv: 6,
    blastPctPerLv: 4,
    cooldownPctPerLv: 6,
  },
];

export type MagnifierTier = 'SOLO' | 'DUAL' | 'TRIAD' | 'NEXUS' | 'OMEGA' | 'DOOM';

export interface ActiveBlendedSkill {
  id: string;
  name: string;
  colorA: DoomColorId;
  colorB: DoomColorId;
  hexA: string;
  hexB: string;
  level: number; // 1..10
  bonusLabel: string;
  powerPct: number;
}

export interface WeaponsMagnifierSnapshot {
  multiplier: number; // 1.0 .. 18.5 exponential multiplier
  siegeMultiplier: number; // Extra multiplier against station superstructures
  blastMultiplier: number;
  cooldownFactor: number; // 0.45 .. 1.0
  tier: MagnifierTier;
  linkedCount: number; // 1 = solo, 2+ = exponential teammate link!
  colorLevels: Record<DoomColorId, number>; // 0..10 per color family
  combinedColorLevels: Record<DoomColorId, number>; // sum across linked squad
  totalColorLevels: number; // 0..60 personal
  combinedTotalLevels: number; // combined team sum
  blendedSkills: ActiveBlendedSkill[];
  prismaticDoomActive: boolean;
  resonanceBonusPct: number;
  formulaLabel: string;
}

/**
 * Computes a 0..10 mastery level for each of the 6 color-coded Wheel of Doom families.
 */
export function computeDoomColorLevels(stationLevels: StationLevels): Record<DoomColorId, number> {
  const out: Record<DoomColorId, number> = {
    crimson: 0,
    solar: 0,
    venom: 0,
    cyan: 0,
    cobalt: 0,
    violet: 0,
  };
  for (const fam of DOOM_COLOR_FAMILIES) {
    let sum = 0;
    for (const key of fam.stations) {
      sum += Math.max(0, Math.min(10, stationLevels[key] ?? 0));
    }
    // Smooth 1..10 color ramp: every 1 station level raises color level early on, scaling up to LV 10 mastery.
    const maxPossible = fam.stations.length * 10;
    const raw = sum <= 0 ? 0 : Math.min(10, Math.ceil((sum / (maxPossible * 0.65)) * 10));
    out[fam.id] = Math.max(0, Math.min(10, Math.max(raw, Math.min(10, sum >= 10 ? 10 : Math.ceil(sum * 0.85)))));
  }
  return out;
}

export const TEAMWORK_POWER_BOOST = 3.0; // +200% teamwork weapon power boost

/** Exponential station superstructure HP scaling with turret/skill level (1..10). */
export function computeStationMaxHp(turretLevel: number): number {
  const lv = Math.max(0, Math.min(10, turretLevel));
  return Math.round(700 * Math.pow(1.28, lv));
}

/** Armor damage multiplier that makes higher-skill power station turrets progressively harder to kill. */
export function computeStationArmorMult(turretLevel: number): number {
  const lv = Math.max(0, Math.min(10, turretLevel));
  return Math.max(0.28, 1 / (1 + lv * 0.14));
}

/** Smart turret projectile damage scaling exponentially with power station skill level. */
export function computeStationTurretDamage(turretLevel: number): number {
  const lv = Math.max(1, Math.min(10, turretLevel));
  return Math.round((24 + lv * 10) * Math.pow(1.13, lv));
}

/** Smart turret proximity detection envelope scaling with power station skill level. */
export function computeStationRange(turretLevel: number): number {
  const lv = Math.max(0, Math.min(10, turretLevel));
  return 130 + lv * 18;
}

/**
 * Computes the exponential Weapons Magnifier combining the skills of 2+ linked users
 * plus all color-coded Super Skill blends from the Color Wheel of Doom.
 * Teamwork weapon power is boosted by +200% (3.0x) with true exponential growth.
 */
export function computeWeaponsMagnifier(
  playerStations: StationLevels,
  linkedTeammateStations: StationLevels[],
): WeaponsMagnifierSnapshot {
  const personalColors = computeDoomColorLevels(playerStations);
  const combined: Record<DoomColorId, number> = { ...personalColors };

  let linkedColorSum = 0;
  let sharedColorsCount = 0;

  const mateColorSets = linkedTeammateStations.map((st) => computeDoomColorLevels(st));
  for (const mc of mateColorSets) {
    for (const fam of DOOM_COLOR_FAMILIES) {
      const lv = mc[fam.id];
      combined[fam.id] += lv;
      linkedColorSum += lv;
      if (lv > 0 && personalColors[fam.id] > 0) {
        sharedColorsCount += 1;
      }
    }
  }

  // Also allow raw level synergy when teammates have base combat kits (even before visiting stations)
  const linkedCount = 1 + linkedTeammateStations.length;
  const totalColorLevels = DOOM_COLOR_FAMILIES.reduce((acc, f) => acc + personalColors[f.id], 0);
  const combinedTotalLevels = DOOM_COLOR_FAMILIES.reduce((acc, f) => acc + combined[f.id], 0);
  const teamBoost = linkedCount >= 2 ? TEAMWORK_POWER_BOOST : 1.0;

  // Evaluate blended Super Skills (both personal OR combined across teammates!)
  const colorHexMap = new Map<DoomColorId, string>(DOOM_COLOR_FAMILIES.map((f) => [f.id, f.hex]));
  const blendedSkills: ActiveBlendedSkill[] = [];
  let blendDmgPct = 0;
  let blendSiegePct = 0;
  let blendBlastPct = 0;
  let blendCdPct = 0;

  for (const rec of SUPER_SKILL_RECIPES) {
    const lvA = combined[rec.colorA];
    const lvB = combined[rec.colorB];
    const threshold = linkedCount >= 2 ? 2 : 3;
    if (lvA >= threshold && lvB >= threshold) {
      const blendLv = Math.max(1, Math.min(10, Math.floor(Math.min(lvA, lvB) * 0.85 + Math.max(lvA, lvB) * 0.15)));
      const powerPct = Math.round(blendLv * rec.dmgPctPerLv * teamBoost);
      blendedSkills.push({
        id: rec.id,
        name: rec.name,
        colorA: rec.colorA,
        colorB: rec.colorB,
        hexA: colorHexMap.get(rec.colorA) ?? '#ffffff',
        hexB: colorHexMap.get(rec.colorB) ?? '#ffffff',
        level: blendLv,
        bonusLabel: rec.bonusLabel,
        powerPct,
      });
      blendDmgPct += blendLv * rec.dmgPctPerLv * teamBoost;
      blendSiegePct += blendLv * rec.siegePctPerLv * teamBoost;
      blendBlastPct += blendLv * rec.blastPctPerLv * (linkedCount >= 2 ? 2.2 : 1.0);
      blendCdPct += blendLv * rec.cooldownPctPerLv * (linkedCount >= 2 ? 1.8 : 1.0);
    }
  }
  blendedSkills.sort((a, b) => b.level - a.level || b.powerPct - a.powerPct);

  const highColors = DOOM_COLOR_FAMILIES.filter((f) => combined[f.id] >= 3).length;
  const prismaticDoomActive = highColors >= 4 && linkedCount >= 2;

  // Exponential growth formula when 2+ users link skills (+200% / 3x base teamwork power!)
  const crossColorPairs = blendedSkills.length;
  const resonanceBonusPct = Math.round(
    (sharedColorsCount * 9 + crossColorPairs * 14 + (prismaticDoomActive ? 65 : 0)) * teamBoost,
  );

  let rawMultiplier = 1.0;
  let formulaLabel = 'SOLO';

  if (linkedCount <= 1) {
    rawMultiplier = 1.0 + totalColorLevels * 0.045 + blendDmgPct * 0.004;
    formulaLabel = `1 + ${totalColorLevels}×0.045`;
  } else {
    // True +200% (3x) exponential combined growth: DUAL -> TRIAD -> NEXUS -> OMEGA -> DOOM (60x max!)
    const baseExp = 1.65 + (linkedCount - 1) * 1.45;
    const skillExp = (combinedTotalLevels + linkedColorSum * 0.24 + sharedColorsCount * 1.15) * 0.115;
    const totalExp = Math.min(26.0, baseExp + skillExp + crossColorPairs * 0.26);
    rawMultiplier =
      TEAMWORK_POWER_BOOST *
      Math.pow(1.165, totalExp) *
      (1 + blendDmgPct * 0.0012) *
      (prismaticDoomActive ? 1.65 : 1.0);
    formulaLabel = `3×1.165^${totalExp.toFixed(1)} (${linkedCount}U·${crossColorPairs}B)`;
  }

  const multiplier = Number(Math.max(1.0, Math.min(60.0, rawMultiplier)).toFixed(2));
  const siegeMultiplier = Number(
    Math.max(1.0, Math.min(75.0, multiplier * (1 + blendSiegePct * 0.0055))).toFixed(2),
  );
  const blastMultiplier = Number(Math.max(1.0, Math.min(4.2, 1 + blendBlastPct * 0.0045)).toFixed(2));
  const cooldownFactor = Number(Math.max(0.3, 1 - Math.min(70, blendCdPct * 0.35) / 100).toFixed(2));

  let tier: MagnifierTier = 'SOLO';
  if (linkedCount >= 2) {
    if (prismaticDoomActive || multiplier >= 28) tier = 'DOOM';
    else if (multiplier >= 16.0) tier = 'OMEGA';
    else if (multiplier >= 9.0) tier = 'NEXUS';
    else if (linkedCount >= 3 || multiplier >= 5.0) tier = 'TRIAD';
    else tier = 'DUAL';
  }

  return {
    multiplier,
    siegeMultiplier,
    blastMultiplier,
    cooldownFactor,
    tier,
    linkedCount,
    colorLevels: personalColors,
    combinedColorLevels: combined,
    totalColorLevels,
    combinedTotalLevels,
    blendedSkills: blendedSkills.slice(0, 8),
    prismaticDoomActive,
    resonanceBonusPct,
    formulaLabel,
  };
}

/**
 * Computes how much damage passes through an enemy power station's armored superstructure.
 * Solo attackers hit a heavy Aegis barrier (12% damage) and must summon teammates to breach it!
 * Coordinated squads gain +200% (3x) exponential siege breach scaling.
 */
export function computeSuperstructureSiegeDamage(
  rawDamage: number,
  allySiegeCount: number,
  siegeMultiplier: number,
): { finalDamage: number; shieldedSolo: boolean } {
  if (allySiegeCount <= 1) {
    return {
      finalDamage: rawDamage * 0.12,
      shieldedSolo: true,
    };
  }
  const teamFactor = TEAMWORK_POWER_BOOST * Math.pow(1.65, allySiegeCount - 1);
  return {
    finalDamage: rawDamage * teamFactor * Math.min(18.0, siegeMultiplier * 0.85 + 0.55),
    shieldedSolo: false,
  };
}
