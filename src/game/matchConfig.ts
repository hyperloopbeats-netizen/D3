import { DEFAULT_TERRAIN_OPTIONS, type StationDensity, type TerrainGenOptions } from './terrain';

/** Largest supported battle: the original AIM DUNE 6 vs 6 arena. */
export const MATCH_MAX_TEAM_SIZE = 6;

export type MatchMode = 'battle' | 'drive';

/** Free drive allows the player plus up to three other buggies. */
export const MAX_DRIVE_COMPANIONS = 3;

export interface MatchConfig {
  /** 'battle' is the full game; 'drive' has no weapons, turrets or power stations. */
  mode: MatchMode;
  /** Other buggies in free drive, 0 to 3. */
  driveCompanions: number;
  /** Buggies per team, 1 (1v1) up to 6 (the original 6v6). */
  teamSize: number;
  seed: number;
  terrain: TerrainGenOptions;
}

export const DEFAULT_MATCH_CONFIG: MatchConfig = {
  mode: 'battle',
  driveCompanions: 2,
  teamSize: MATCH_MAX_TEAM_SIZE,
  seed: 202607,
  terrain: { ...DEFAULT_TERRAIN_OPTIONS },
};

/**
 * Map size follows the team size: 1v1 fights on an 880m arena and every extra buggy per team
 * adds 88m, so 6v6 keeps the original 1320m world.
 */
export function worldSizeForTeamSize(teamSize: number): number {
  const n = clampTeamSize(teamSize);
  return 880 + (n - 1) * 88;
}

export function clampTeamSize(teamSize: number): number {
  return Math.max(1, Math.min(MATCH_MAX_TEAM_SIZE, Math.round(teamSize || MATCH_MAX_TEAM_SIZE)));
}

export function clampDriveCompanions(n: number): number {
  return Math.max(0, Math.min(MAX_DRIVE_COMPANIONS, Math.round(Number.isFinite(n) ? n : 2)));
}

export const STATION_DENSITY_LABELS: Record<Exclude<StationDensity, 'none'>, string> = {
  few: 'Few',
  mid: 'Mid',
  lots: 'Lots',
};

/** Knob ranges for the world editor sliders. */
export const TERRAIN_KNOBS: Array<{
  key: Exclude<keyof TerrainGenOptions, 'stationDensity'>;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: 'relief', label: 'Hills and ridges', min: 0.2, max: 2, step: 0.05 },
  { key: 'dunes', label: 'Dune waves', min: 0, max: 2.5, step: 0.05 },
  { key: 'mountains', label: 'Mountain height', min: 0, max: 2, step: 0.05 },
  { key: 'mesas', label: 'Mesa buttes', min: 0, max: 2, step: 0.05 },
  { key: 'warp', label: 'Ridge twist', min: 0, max: 2.5, step: 0.05 },
  { key: 'erosion', label: 'Erosion', min: 0, max: 1.6, step: 0.05 },
  { key: 'lakes', label: 'Lake depth', min: 0, max: 2, step: 0.05 },
  { key: 'waterShift', label: 'Water level (m)', min: -3, max: 4, step: 0.1 },
  { key: 'rocks', label: 'Boulders', min: 0, max: 2.5, step: 0.05 },
  { key: 'flora', label: 'Plants and trees', min: 0, max: 2.5, step: 0.05 },
];

export interface SavedSeedSystem {
  name: string;
  seed: number;
  terrain: TerrainGenOptions;
}

const STORE_KEY = 'aim_dune_seed_systems_v1';

export function loadSeedSystems(): SavedSeedSystem[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x) => x && typeof x.name === 'string' && Number.isFinite(x.seed))
      .map((x) => ({
        name: String(x.name).slice(0, 40),
        seed: Math.floor(x.seed),
        terrain: { ...DEFAULT_TERRAIN_OPTIONS, ...(x.terrain ?? {}) },
      }));
  } catch {
    return [];
  }
}

export function saveSeedSystems(list: SavedSeedSystem[]): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(0, 40)));
  } catch {
    // storage may be unavailable in a sandboxed frame
  }
}

/** Compact shareable code for a seed system, e.g. "AD1-202607-..." */
export function encodeSeedCode(seed: number, t: TerrainGenOptions): string {
  const nums = TERRAIN_KNOBS.map((k) => Math.round(t[k.key] * 100).toString(36));
  const dens = t.stationDensity[0];
  return ['AD1', seed.toString(36), dens, ...nums].join('-').toUpperCase();
}

export function decodeSeedCode(code: string): { seed: number; terrain: TerrainGenOptions } | null {
  const parts = code.trim().toLowerCase().split('-');
  if (parts.length !== 3 + TERRAIN_KNOBS.length || parts[0] !== 'ad1') return null;
  const seed = parseInt(parts[1], 36);
  if (!Number.isFinite(seed) || seed <= 0) return null;
  const densMap: Record<string, StationDensity> = { f: 'few', m: 'mid', l: 'lots' };
  const stationDensity = densMap[parts[2]];
  if (!stationDensity) return null;
  const terrain: TerrainGenOptions = { ...DEFAULT_TERRAIN_OPTIONS, stationDensity };
  for (let i = 0; i < TERRAIN_KNOBS.length; i++) {
    const k = TERRAIN_KNOBS[i];
    const v = parseInt(parts[3 + i], 36) / 100;
    if (!Number.isFinite(v)) return null;
    terrain[k.key] = Math.max(k.min, Math.min(k.max, v));
  }
  return { seed, terrain };
}
