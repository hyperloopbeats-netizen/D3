export type GraphicsLayerKey =
  | 'background'
  | 'terrain'
  | 'vehicles'
  | 'explosions'
  | 'lighting';

export interface GraphicsLayerToggles {
  background: boolean;
  terrain: boolean;
  vehicles: boolean;
  explosions: boolean;
  lighting: boolean;
}

export interface GraphicsTierSpec {
  tier: number; // 0..5
  label: string;
  targetDpr: number;
  maxParticlesRatio: number; // 0.12 .. 1.0
  trackMarksEnabled: boolean;
  shadowsEnabled: boolean;
  pointLightsEnabled: boolean;
  liveReflectionsEnabled: boolean;
  reflectionsIntervalSec: number;
  grassVisible: boolean;
  shrubsVisible: boolean;
  foliageFarVisible: boolean; // palms, cacti, agaves, posts
  rocksVisible: boolean;
  waterVisible: boolean;
  farClip: number;
  fogScale: number; // >1 trims horizon smoothly to save GPU overdraw
  rivalCullDist: number; // meters beyond which distant rivals hide
  superCarVisible: boolean;
  rimLightEnabled: boolean;
}

export const GRAPHICS_TIERS: GraphicsTierSpec[] = [
  {
    tier: 0,
    label: 'SURVIVAL',
    targetDpr: 0.55,
    maxParticlesRatio: 0.12,
    trackMarksEnabled: false,
    shadowsEnabled: false,
    pointLightsEnabled: false,
    liveReflectionsEnabled: false,
    reflectionsIntervalSec: 999,
    grassVisible: false,
    shrubsVisible: false,
    foliageFarVisible: false,
    rocksVisible: false,
    waterVisible: false,
    farClip: 3600,
    fogScale: 1.25,
    rivalCullDist: 280,
    superCarVisible: true,
    rimLightEnabled: false,
  },
  {
    tier: 1,
    label: 'LOW',
    targetDpr: 0.68,
    maxParticlesRatio: 0.28,
    trackMarksEnabled: false,
    shadowsEnabled: false,
    pointLightsEnabled: false,
    liveReflectionsEnabled: false,
    reflectionsIntervalSec: 999,
    grassVisible: false,
    shrubsVisible: false,
    foliageFarVisible: false,
    rocksVisible: true,
    waterVisible: true,
    farClip: 4200,
    fogScale: 1.15,
    rivalCullDist: 480,
    superCarVisible: true,
    rimLightEnabled: false,
  },
  {
    tier: 2,
    label: 'PERF',
    targetDpr: 0.78,
    maxParticlesRatio: 0.45,
    trackMarksEnabled: false,
    shadowsEnabled: false,
    pointLightsEnabled: false,
    liveReflectionsEnabled: false,
    reflectionsIntervalSec: 999,
    grassVisible: false,
    shrubsVisible: false,
    foliageFarVisible: true,
    rocksVisible: true,
    waterVisible: true,
    farClip: 5000,
    fogScale: 1.08,
    rivalCullDist: 820,
    superCarVisible: true,
    rimLightEnabled: true,
  },
  {
    tier: 3,
    label: 'BALANCED',
    targetDpr: 0.9,
    maxParticlesRatio: 0.65,
    trackMarksEnabled: true,
    shadowsEnabled: true,
    pointLightsEnabled: false,
    liveReflectionsEnabled: false,
    reflectionsIntervalSec: 999,
    grassVisible: false,
    shrubsVisible: true,
    foliageFarVisible: true,
    rocksVisible: true,
    waterVisible: true,
    farClip: 6000,
    fogScale: 1.0,
    rivalCullDist: 1400,
    superCarVisible: true,
    rimLightEnabled: true,
  },
  {
    tier: 4,
    label: 'HIGH',
    targetDpr: 1.02,
    maxParticlesRatio: 0.85,
    trackMarksEnabled: true,
    shadowsEnabled: true,
    pointLightsEnabled: true,
    liveReflectionsEnabled: false,
    reflectionsIntervalSec: 999,
    grassVisible: true,
    shrubsVisible: true,
    foliageFarVisible: true,
    rocksVisible: true,
    waterVisible: true,
    farClip: 7600,
    fogScale: 0.96,
    rivalCullDist: 2200,
    superCarVisible: true,
    rimLightEnabled: true,
  },
  {
    tier: 5,
    label: 'ULTRA',
    targetDpr: 1.15,
    maxParticlesRatio: 1.0,
    trackMarksEnabled: true,
    shadowsEnabled: true,
    pointLightsEnabled: true,
    liveReflectionsEnabled: true,
    reflectionsIntervalSec: 18,
    grassVisible: true,
    shrubsVisible: true,
    foliageFarVisible: true,
    rocksVisible: true,
    waterVisible: true,
    farClip: 9500,
    fogScale: 0.92,
    rivalCullDist: 3600,
    superCarVisible: true,
    rimLightEnabled: true,
  },
];

export interface GraphicsGovernorSnapshot {
  fps: number;
  frameMs: number;
  tier: number;
  tierLabel: string;
  auto: boolean;
  dpr: number;
  layers: GraphicsLayerToggles;
}

/**
 * Real-time Layered Video Graphics Governor:
 * Monitors smoothed frame times and automatically scales individual 3D render layers
 * (background, terrain, vehicles, explosions, lighting, resolution) to hold a smooth
 * 60 FPS and prevent WebGL context loss / GPU crashes, while HUD & menus stay crisp.
 */
export class GraphicsGovernor {
  public auto = true;
  public tier: number;
  public avgFrameMs = 16.6;
  public layers: GraphicsLayerToggles = {
    background: true,
    terrain: true,
    vehicles: true,
    explosions: true,
    lighting: true,
  };

  private slowAccum = 0;
  private fastAccum = 0;
  private cooldown = 1.2;
  private upgradeHoldSec = 5;
  private sinceUpgradeSec = Infinity;
  private readonly maxTier: number;

  constructor(isSoftwareGl: boolean) {
    // Start conservatively so weak/mobile GPUs never crash on frame 1!
    const deviceMem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
    const isSmallOrTouch =
      typeof window !== 'undefined' &&
      (window.innerWidth < 900 || window.matchMedia?.('(pointer: coarse)').matches);

    if (isSoftwareGl) {
      this.tier = 1;
      this.maxTier = 2;
    } else if (isSmallOrTouch || deviceMem <= 4) {
      this.tier = 2;
      this.maxTier = 4;
    } else {
      this.tier = 3;
      this.maxTier = 5;
    }
  }

  public getSpec(): GraphicsTierSpec {
    return GRAPHICS_TIERS[Math.max(0, Math.min(GRAPHICS_TIERS.length - 1, this.tier))];
  }

  public setAuto(auto: boolean): void {
    this.auto = auto;
    this.slowAccum = 0;
    this.fastAccum = 0;
  }

  public setTier(tier: number): void {
    this.auto = false;
    this.tier = Math.max(0, Math.min(GRAPHICS_TIERS.length - 1, Math.floor(tier)));
    this.slowAccum = 0;
    this.fastAccum = 0;
  }

  /** Lowers the tier after a GPU reset without switching automatic scaling off. */
  public dropToTier(tier: number): void {
    this.tier = Math.min(this.tier, tier);
    this.cooldown = 3.0;
    this.slowAccum = 0;
    this.fastAccum = 0;
  }

  public setLayer(key: GraphicsLayerKey, enabled: boolean): void {
    this.layers[key] = enabled;
  }

  public forceEmergencyDrop(): boolean {
    if (this.tier <= 0) return false;
    this.tier = Math.max(0, this.tier - 2);
    this.cooldown = 3.0;
    this.slowAccum = 0;
    this.fastAccum = 0;
    return true;
  }

  /**
   * Advances frame-time smoothing and returns true if the active graphics tier changed.
   */
  public step(rawDtSec: number, active: boolean): boolean {
    if (!active || rawDtSec <= 0) return false;
    const clampedMs = Math.min(180, Math.max(2, rawDtSec * 1000));
    this.avgFrameMs += (clampedMs - this.avgFrameMs) * 0.1;

    if (!this.auto) return false;

    const dt = Math.min(0.1, rawDtSec);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.sinceUpgradeSec += dt;

    // Emergency instant step-down on severe stutter spikes (> 52ms)
    if (clampedMs > 52 && this.tier > 0 && this.cooldown <= 0.35) {
      this.tier = Math.max(0, this.tier - 1);
      this.noteDowngrade();
      this.cooldown = 1.4;
      this.slowAccum = 0;
      this.fastAccum = 0;
      return true;
    }

    if (this.avgFrameMs > 18.2) {
      this.slowAccum += dt;
      this.fastAccum = 0;
      if (this.slowAccum >= 0.7 && this.cooldown <= 0 && this.tier > 0) {
        this.tier = Math.max(0, this.tier - 1);
        this.slowAccum = 0;
        this.noteDowngrade();
        this.cooldown = 1.5;
        return true;
      }
    } else if (this.avgFrameMs < 17.2) {
      // 17.2 ms rather than something faster: a 60 Hz screen never reports under ~16.7 ms
      this.fastAccum += dt;
      this.slowAccum = 0;
      if (this.fastAccum >= this.upgradeHoldSec && this.cooldown <= 0 && this.tier < this.maxTier) {
        this.tier = Math.min(this.maxTier, this.tier + 1);
        this.fastAccum = 0;
        this.sinceUpgradeSec = 0;
        this.cooldown = 5.0;
        return true;
      }
    } else {
      this.slowAccum = Math.max(0, this.slowAccum - dt * 0.5);
      this.fastAccum = Math.max(0, this.fastAccum - dt * 0.5);
    }

    return false;
  }

  /** If an upgrade didn't hold, wait longer before trying again so quality doesn't bounce. */
  private noteDowngrade(): void {
    if (this.sinceUpgradeSec < 12) this.upgradeHoldSec = Math.min(80, this.upgradeHoldSec * 2);
    this.sinceUpgradeSec = Infinity;
  }

  public snapshot(activeDpr: number): GraphicsGovernorSnapshot {
    const spec = this.getSpec();
    return {
      fps: Math.max(1, Math.min(144, Math.round(1000 / Math.max(6, this.avgFrameMs)))),
      frameMs: Math.round(this.avgFrameMs * 10) / 10,
      tier: spec.tier,
      tierLabel: spec.label,
      auto: this.auto,
      dpr: Math.round(activeDpr * 100) / 100,
      layers: { ...this.layers },
    };
  }
}
