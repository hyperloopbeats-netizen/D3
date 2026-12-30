import type { HealingGarageInfo } from './types';

/**
 * Geometry of the central garage: the raised deck and its North and South ramps.
 * Used by vehicle physics (to drive on it), the no-fire zone and the bots' route planning.
 */

export type GarageZone = 'deck' | 'rampN' | 'rampS';

export interface GarageSurface {
  y: number;
  zone: GarageZone;
  nx: number;
  ny: number;
  nz: number;
}

/** Surface height of the deck or a ramp at (x, z), if any, ignoring height. */
export function garageSurfaceAt(g: HealingGarageInfo, x: number, z: number): GarageSurface | null {
  const halfW = g.width * 0.5 - 0.6;
  if (Math.abs(x - g.x) <= halfW && z >= g.bayStartZ && z <= g.terraceEndZ) {
    return { y: g.deckY, zone: 'deck', nx: 0, ny: 1, nz: 0 };
  }
  const rampHalf = g.rampWidth * 0.5 - 0.3;
  if (Math.abs(x - g.rampStartX) <= rampHalf && z >= g.rampStartZ && z < g.rampEndZ) {
    const run = g.rampEndZ - g.rampStartZ;
    const rise = g.deckY - g.rampStartY;
    const t = (z - g.rampStartZ) / run;
    const len = Math.hypot(run, rise) || 1;
    // Ramp climbs toward +Z: normal tilts toward -Z
    return { y: g.rampStartY + t * rise, zone: 'rampN', nx: 0, ny: run / len, nz: -rise / len };
  }
  if (
    g.rampSouthStartZ !== undefined &&
    g.rampSouthEndZ !== undefined &&
    g.rampSouthStartY !== undefined &&
    Math.abs(x - g.x) <= rampHalf &&
    z > g.rampSouthEndZ &&
    z <= g.rampSouthStartZ
  ) {
    const run = g.rampSouthStartZ - g.rampSouthEndZ;
    const rise = g.deckY - g.rampSouthStartY;
    const t = (g.rampSouthStartZ - z) / run;
    const len = Math.hypot(run, rise) || 1;
    return { y: g.rampSouthStartY + t * rise, zone: 'rampS', nx: 0, ny: run / len, nz: rise / len };
  }
  return null;
}

/** Surface under a vehicle at height refY (only when the vehicle is on it, not below it). */
export function garageSurfaceUnder(g: HealingGarageInfo, x: number, z: number, refY: number): GarageSurface | null {
  const s = garageSurfaceAt(g, x, z);
  if (!s) return null;
  return refY >= s.y - 3.2 && refY <= s.y + 6 ? s : null;
}

/** True on the deck or either ramp: nobody there may shoot or be shot. */
export function isInGarageSafeZone(g: HealingGarageInfo, x: number, y: number, z: number): boolean {
  return garageSurfaceUnder(g, x, z, y) !== null;
}

/** Ground-level foot of the ramp a team uses, and the top of that ramp on the deck. */
export function getGarageRampPoints(g: HealingGarageInfo, team: 'alpha' | 'bravo'): {
  footX: number;
  footZ: number;
  topZ: number;
} {
  // Alpha's base is at -Z, so it uses the North ramp; Fame uses the South ramp
  if (team === 'alpha' || g.rampSouthStartZ === undefined || g.rampSouthEndZ === undefined) {
    return { footX: g.rampStartX, footZ: g.rampStartZ - 14, topZ: g.rampEndZ + 6 };
  }
  return { footX: g.x, footZ: g.rampSouthStartZ + 14, topZ: g.rampSouthEndZ - 6 };
}
