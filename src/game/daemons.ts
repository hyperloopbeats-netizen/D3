import { sampleTerrain, type TerrainData } from './terrain';
import {
  SURFACE_PROPS,
  type DaemonRole,
  type DaemonSnapshot,
  type SurfaceType,
  type WeatherState,
} from './types';
import type { VehicleState } from './physics';

export interface ParticleDaemon {
  id: number; // 1..30
  name: string;
  role: DaemonRole;
  wheelIndex: number; // 0..3 for wheel daemons, -1 for global/aftermath/weather
  active: boolean;
  intensity: number; // 0..1
  flowRate: number; // particles/sec target
  accumulator: number; // fractional spawn carry
  surface: SurfaceType | 'global';
  emitted: number;
  baseSpread: number;
  baseLife: number;
  baseSize: number;
  speedScale: number;
  liftBias: number;
  colorR: number;
  colorG: number;
  colorB: number;
}

export interface TrackMark {
  x: number;
  y: number;
  z: number;
  yaw: number;
  nx: number;
  ny: number;
  nz: number;
  surface: SurfaceType;
  alpha: number;
  width: number;
  length: number;
  slip: number;
}

export interface DaemonSystemState {
  daemons: ParticleDaemon[];
  capacity: number;
  writeIdx: number;
  liveCount: number;
  // Zero-GC typed arrays for GPU upload
  positions: Float32Array;
  velocities: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  lives: Float32Array;
  maxLives: Float32Array;
  drags: Float32Array;
  gravities: Float32Array;
  kinds: Uint8Array; // 0 = dust/plume, 1 = heavy clod/rock, 2 = water/rain, 3 = snow/mote, 4 = shockwave/smoke
  rotations: Float32Array;
  rotSpeeds: Float32Array;
  // Tire track aftermath ring buffer
  trackCapacity: number;
  trackWriteIdx: number;
  trackMarks: TrackMark[];
  lastTrackX: Float32Array;
  lastTrackZ: Float32Array;
  rivalTrackPrev: Map<number, { x: Float32Array; z: Float32Array }>;
  // Adaptive budget multiplier set by Governor Daemon 29
  flowBudgetScale: number;
  // External 60fps performance governor scale (0.5..1.0)
  perfScale: number;
  // Environmental decay scalar set by Governor Daemon 30
  aftermathDecayScale: number;
  // Seeded fast PRNG state
  randState: number;
  // System 1: Thermal & Slipstream Energy Grid state
  thermalHeat: number; // 0..100
  overdrivePct: number; // 0..100
  slipstreamActive: boolean;
  // System 2: Tactical Drone Relay, Rehab Air & Portal Resonance state
  relaySignalPct: number; // 0..100
  rehabAirPct: number; // 0..100
  portalChargePct: number; // 0..100
  inGarage: boolean;
  garageX: number;
  garageY: number;
  garageZ: number;
}

const WHEEL_NAMES = ['FL', 'FR', 'RL', 'RR'] as const;

function nextRand(sys: DaemonSystemState): number {
  let x = sys.randState | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  sys.randState = x;
  return ((x >>> 0) % 100000) / 100000;
}

export function createDaemonSystem(capacity = 1800, trackCapacity = 320): DaemonSystemState {
  const daemons: ParticleDaemon[] = [];
  let id = 1;

  // Daemons 1–8: Primary fine dust/mist/snow plumes (2 layered streams per wheel)
  for (let w = 0; w < 4; w++) {
    for (let layer = 0; layer < 2; layer++) {
      daemons.push({
        id: id++,
        name: `${WHEEL_NAMES[w]} Plume ${layer === 0 ? 'Core' : 'Billow'}`,
        role: 'plume',
        wheelIndex: w,
        active: true,
        intensity: 0,
        flowRate: layer === 0 ? 34 : 22,
        accumulator: 0,
        surface: 'road',
        emitted: 0,
        baseSpread: layer === 0 ? 0.55 : 1.15,
        baseLife: layer === 0 ? 0.64 : 1.08,
        baseSize: layer === 0 ? 1.4 : 2.3,
        speedScale: layer === 0 ? 0.42 : 0.25,
        liftBias: layer === 0 ? 1.85 : 2.45,
        colorR: 0.85,
        colorG: 0.7,
        colorB: 0.48,
      });
    }
  }

  // Daemons 9–16: Heavy ballistic clods, gravel, mud chunks & water droplets (2 per wheel)
  for (let w = 0; w < 4; w++) {
    for (let layer = 0; layer < 2; layer++) {
      daemons.push({
        id: id++,
        name: `${WHEEL_NAMES[w]} ${layer === 0 ? 'Clods' : 'Gravel'}`,
        role: 'clod',
        wheelIndex: w,
        active: true,
        intensity: 0,
        flowRate: layer === 0 ? 24 : 18,
        accumulator: 0,
        surface: 'road',
        emitted: 0,
        baseSpread: layer === 0 ? 0.9 : 1.45,
        baseLife: layer === 0 ? 0.6 : 0.46,
        baseSize: layer === 0 ? 0.55 : 0.36,
        speedScale: layer === 0 ? 0.52 : 0.62,
        liftBias: layer === 0 ? 3.2 : 2.75,
        colorR: 0.42,
        colorG: 0.3,
        colorB: 0.2,
      });
    }
  }

  // Daemons 17–20: Lateral drift & skid shear spray (1 per wheel)
  for (let w = 0; w < 4; w++) {
    daemons.push({
      id: id++,
      name: `${WHEEL_NAMES[w]} Drift Shear`,
      role: 'drift',
      wheelIndex: w,
      active: true,
      intensity: 0,
      flowRate: 28,
      accumulator: 0,
      surface: 'sand',
      emitted: 0,
      baseSpread: 1.25,
      baseLife: 0.82,
      baseSize: 1.65,
      speedScale: 0.35,
      liftBias: 1.65,
      colorR: 0.88,
      colorG: 0.72,
      colorB: 0.5,
    });
  }

  // Daemons 21–24: Aftermath & ground disturbance
  daemons.push(
    {
      id: id++,
      name: 'Rut Track Ribbon',
      role: 'aftermath',
      wheelIndex: -1,
      active: true,
      intensity: 0,
      flowRate: 24,
      accumulator: 0,
      surface: 'road',
      emitted: 0,
      baseSpread: 0.2,
      baseLife: 1.0,
      baseSize: 0.5,
      speedScale: 0,
      liftBias: 0,
      colorR: 0.35,
      colorG: 0.26,
      colorB: 0.18,
    },
    {
      id: id++,
      name: 'Rooster Wake Cloud',
      role: 'aftermath',
      wheelIndex: -1,
      active: true,
      intensity: 0,
      flowRate: 16,
      accumulator: 0,
      surface: 'sand',
      emitted: 0,
      baseSpread: 2.1,
      baseLife: 1.85,
      baseSize: 3.4,
      speedScale: 0.14,
      liftBias: 1.1,
      colorR: 0.82,
      colorG: 0.68,
      colorB: 0.49,
    },
    {
      id: id++,
      name: 'Ford Splash Ring',
      role: 'aftermath',
      wheelIndex: -1,
      active: true,
      intensity: 0,
      flowRate: 44,
      accumulator: 0,
      surface: 'water',
      emitted: 0,
      baseSpread: 1.9,
      baseLife: 0.75,
      baseSize: 1.45,
      speedScale: 0.48,
      liftBias: 4.1,
      colorR: 0.86,
      colorG: 0.94,
      colorB: 1.0,
    },
    {
      id: id++,
      name: 'Impact Shockwave',
      role: 'aftermath',
      wheelIndex: -1,
      active: true,
      intensity: 0,
      flowRate: 90,
      accumulator: 0,
      surface: 'global',
      emitted: 0,
      baseSpread: 2.5,
      baseLife: 1.05,
      baseSize: 2.45,
      speedScale: 0.2,
      liftBias: 2.2,
      colorR: 0.82,
      colorG: 0.7,
      colorB: 0.56,
    },
  );

  // Daemons 25–28: Weather & atmospheric drift systems
  daemons.push(
    {
      id: id++,
      name: 'Crest Dust Devil',
      role: 'weather',
      wheelIndex: -1,
      active: true,
      intensity: 0.3,
      flowRate: 18,
      accumulator: 0,
      surface: 'global',
      emitted: 0,
      baseSpread: 18,
      baseLife: 3.1,
      baseSize: 3.1,
      speedScale: 0.1,
      liftBias: 0.45,
      colorR: 0.88,
      colorG: 0.72,
      colorB: 0.52,
    },
    {
      id: id++,
      name: 'Storm Precip Stream',
      role: 'weather',
      wheelIndex: -1,
      active: true,
      intensity: 0.15,
      flowRate: 85,
      accumulator: 0,
      surface: 'global',
      emitted: 0,
      baseSpread: 32,
      baseLife: 1.35,
      baseSize: 0.42,
      speedScale: 0,
      liftBias: -14,
      colorR: 0.85,
      colorG: 0.91,
      colorB: 0.98,
    },
    {
      id: id++,
      name: 'Stinger Exhaust Puff',
      role: 'weather',
      wheelIndex: -1,
      active: true,
      intensity: 0.25,
      flowRate: 24,
      accumulator: 0,
      surface: 'global',
      emitted: 0,
      baseSpread: 0.22,
      baseLife: 0.55,
      baseSize: 0.85,
      speedScale: 0.12,
      liftBias: 1.5,
      colorR: 0.45,
      colorG: 0.45,
      colorB: 0.47,
    },
    {
      id: id++,
      name: 'Horizon Wind Motes',
      role: 'weather',
      wheelIndex: -1,
      active: true,
      intensity: 0.25,
      flowRate: 16,
      accumulator: 0,
      surface: 'global',
      emitted: 0,
      baseSpread: 26,
      baseLife: 3.4,
      baseSize: 0.58,
      speedScale: 0,
      liftBias: 0.2,
      colorR: 0.95,
      colorG: 0.91,
      colorB: 0.82,
    },
  );

  // Daemons 29–30: Flow & Aftermath Governors
  daemons.push(
    {
      id: id++,
      name: 'Flow Budget Governor',
      role: 'governor',
      wheelIndex: -1,
      active: true,
      intensity: 1,
      flowRate: 60,
      accumulator: 0,
      surface: 'global',
      emitted: 0,
      baseSpread: 0,
      baseLife: 0,
      baseSize: 0,
      speedScale: 0,
      liftBias: 0,
      colorR: 1,
      colorG: 0.42,
      colorB: 0.17,
    },
    {
      id: id++,
      name: 'Decay & Tint Governor',
      role: 'governor',
      wheelIndex: -1,
      active: true,
      intensity: 1,
      flowRate: 60,
      accumulator: 0,
      surface: 'global',
      emitted: 0,
      baseSpread: 0,
      baseLife: 0,
      baseSize: 0,
      speedScale: 0,
      liftBias: 0,
      colorR: 0.37,
      colorG: 0.78,
      colorB: 0.91,
    },
  );

  // Daemons 31–40: System 1 — Thermal & Slipstream Energy Grid Daemons (10)
  const thermalNames = [
    'Core Heat Regulator',
    'Turbo Intercooler',
    'Radiator Vapor Vent',
    'Slipstream Wake Probe',
    'Draft Vortex Ribbon L',
    'Draft Vortex Ribbon R',
    'Overdrive Capacitor',
    'Barrel Thermal Sink',
    'Brake Glow Emitter',
    'Heat Recovery Coil',
  ];
  for (let i = 0; i < 10; i++) {
    daemons.push({
      id: id++,
      name: thermalNames[i],
      role: 'thermal',
      wheelIndex: -1,
      active: true,
      intensity: 0.32,
      flowRate: i === 3 || i === 4 || i === 5 ? 26 : 16,
      accumulator: 0,
      surface: 'global',
      emitted: 0,
      baseSpread: 1.6,
      baseLife: 0.72,
      baseSize: i === 1 || i === 2 ? 0.95 : 0.62,
      speedScale: 0.35,
      liftBias: 0.6,
      colorR: i >= 3 && i <= 5 ? 0.25 : 1.0,
      colorG: i >= 3 && i <= 5 ? 0.88 : 0.56,
      colorB: i >= 3 && i <= 5 ? 0.98 : 0.16,
    });
  }

  // Daemons 41–50: System 2 — Tactical Drone Relay, Rehab Air & Super-Map Portal Daemons (10)
  const relayNames = [
    'Garage Air Scrubber A',
    'Garage Air Scrubber B',
    'Rehab Nano-Mist',
    'Acoustic Shield Pulse',
    'Terrace Wind Vane',
    'Portal Lattice Sync',
    'Super-Map Beacon Relay',
    'Pressure Front Sensor',
    'Convoy Signal Repeater',
    'Sanctuary Light Harmonizer',
  ];
  for (let i = 0; i < 10; i++) {
    daemons.push({
      id: id++,
      name: relayNames[i],
      role: 'relay',
      wheelIndex: -1,
      active: true,
      intensity: 0.38,
      flowRate: i <= 2 ? 20 : 12,
      accumulator: 0,
      surface: 'global',
      emitted: 0,
      baseSpread: i <= 3 ? 6.5 : 14,
      baseLife: 1.85,
      baseSize: i <= 2 ? 1.15 : 0.7,
      speedScale: 0.08,
      liftBias: 0.35,
      colorR: i <= 3 ? 0.22 : 0.74,
      colorG: i <= 3 ? 0.94 : 0.52,
      colorB: i <= 3 ? 0.82 : 1.0,
    });
  }

  const positions = new Float32Array(capacity * 3);
  const velocities = new Float32Array(capacity * 3);
  const colors = new Float32Array(capacity * 3);
  const sizes = new Float32Array(capacity);
  const lives = new Float32Array(capacity);
  const maxLives = new Float32Array(capacity);
  const drags = new Float32Array(capacity);
  const gravities = new Float32Array(capacity);
  const kinds = new Uint8Array(capacity);
  const rotations = new Float32Array(capacity);
  const rotSpeeds = new Float32Array(capacity);

  for (let i = 0; i < capacity; i++) {
    positions[i * 3 + 1] = -999;
    lives[i] = 0;
    maxLives[i] = 1;
  }

  const trackMarks: TrackMark[] = Array.from({ length: trackCapacity }, () => ({
    x: 0,
    y: -999,
    z: 0,
    yaw: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    surface: 'road',
    alpha: 0,
    width: 0.56,
    length: 1.05,
    slip: 0,
  }));

  return {
    daemons,
    capacity,
    writeIdx: 0,
    liveCount: 0,
    positions,
    velocities,
    colors,
    sizes,
    lives,
    maxLives,
    drags,
    gravities,
    kinds,
    rotations,
    rotSpeeds,
    trackCapacity,
    trackWriteIdx: 0,
    trackMarks,
    lastTrackX: new Float32Array([9999, 9999, 9999, 9999]),
    lastTrackZ: new Float32Array([9999, 9999, 9999, 9999]),
    rivalTrackPrev: new Map(),
    flowBudgetScale: 1,
    perfScale: 1,
    aftermathDecayScale: 1,
    randState: 13374209,
    thermalHeat: 0,
    overdrivePct: 0,
    slipstreamActive: false,
    relaySignalPct: 86,
    rehabAirPct: 100,
    portalChargePct: 68,
    inGarage: false,
    garageX: 185,
    garageY: 36,
    garageZ: -260,
  };
}

function emitParticle(
  sys: DaemonSystemState,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  r: number,
  g: number,
  b: number,
  size: number,
  life: number,
  drag: number,
  gravity: number,
  kind: number,
): void {
  const i = sys.writeIdx;
  const i3 = i * 3;
  sys.positions[i3] = x;
  sys.positions[i3 + 1] = y;
  sys.positions[i3 + 2] = z;
  sys.velocities[i3] = vx;
  sys.velocities[i3 + 1] = vy;
  sys.velocities[i3 + 2] = vz;
  sys.colors[i3] = Math.min(1, Math.max(0, r));
  sys.colors[i3 + 1] = Math.min(1, Math.max(0, g));
  sys.colors[i3 + 2] = Math.min(1, Math.max(0, b));
  sys.sizes[i] = size;
  sys.lives[i] = life;
  sys.maxLives[i] = Math.max(0.05, life);
  sys.drags[i] = drag;
  sys.gravities[i] = gravity;
  sys.kinds[i] = kind;
  sys.rotations[i] = nextRand(sys) * Math.PI * 2;
  const spinMag = kind === 0 || kind === 4 || kind === 6 ? 1.8 : 0.7;
  sys.rotSpeeds[i] = (nextRand(sys) - 0.5) * spinMag;
  sys.writeIdx = (i + 1) % sys.capacity;
}

/**
 * Public zero-GC particle emitter for combat effects:
 * bullets lifting dust, sparks, rocket fire/smoke variations, and hyper explosions.
 * kind: 0 = dust/plume, 1 = clod/spark, 2 = water, 3 = snow/mote, 4 = shockwave/smoke,
 *       5 = fiery ember/plasma, 6 = heavy dark billowing smoke
 */
type CustomParticleSink = (
  x: number, y: number, z: number,
  vx: number, vy: number, vz: number,
  r: number, g: number, b: number,
  size: number, life: number, drag: number, gravity: number, kind: number,
) => void;

let customParticleSink: CustomParticleSink | null = null;

/**
 * Route combat particles (explosions, sparks, smoke) to a GPU-simulated sink instead of the
 * CPU pool. Pass null to fall back to the CPU pool.
 */
export function setCustomParticleSink(sink: CustomParticleSink | null): void {
  customParticleSink = sink;
}

export function emitCustomParticle(
  sys: DaemonSystemState,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  r: number,
  g: number,
  b: number,
  size: number,
  life: number,
  drag: number,
  gravity: number,
  kind: number,
): void {
  if (customParticleSink) {
    customParticleSink(x, y, z, vx, vy, vz, r, g, b, size, life, drag, gravity, kind);
    return;
  }
  emitParticle(sys, x, y, z, vx, vy, vz, r, g, b, size, life, drag, gravity, kind);
}

function pushTrackMark(
  sys: DaemonSystemState,
  x: number,
  y: number,
  z: number,
  yaw: number,
  surface: SurfaceType,
  alpha: number,
  width: number,
  nx = 0,
  ny = 1,
  nz = 0,
  length = 1.05,
  slip = 0,
): void {
  const m = sys.trackMarks[sys.trackWriteIdx];
  m.x = x;
  m.y = y;
  m.z = z;
  m.yaw = yaw;
  m.nx = nx;
  m.ny = ny;
  m.nz = nz;
  m.surface = surface;
  m.alpha = alpha;
  m.width = width;
  m.length = length;
  m.slip = slip;
  sys.trackWriteIdx = (sys.trackWriteIdx + 1) % sys.trackCapacity;
}

/**
 * Seeds graceful continuous curved chevron sand ruts winding ahead toward Gate 0,
 * aligned to the terrain normal so they hug every dune contour without dashing.
 */
export function seedApproachTracks(sys: DaemonSystemState, terrain: TerrainData): void {
  const g0 = terrain.gates[0];
  const endZ = g0 ? g0.z + 8 : 54;
  const endX = g0 ? g0.x : 2;
  const steps = 104;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const z = -8 + t * (endZ + 8);
    const sway = Math.sin(t * Math.PI * 1.4) * 3.4 + t * endX * 0.75;
    const nextZ = -8 + ((i + 1) / (steps - 1)) * (endZ + 8);
    const nextSway =
      Math.sin(((i + 1) / (steps - 1)) * Math.PI * 1.4) * 3.4 +
      ((i + 1) / (steps - 1)) * endX * 0.75;
    const yaw = Math.atan2(nextSway - sway, nextZ - z);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    [-1.14, 1.14].forEach((offset) => {
      const tx = sway + rx * offset;
      const tz = z + rz * offset;
      const s = sampleTerrain(terrain, tx, tz);
      pushTrackMark(
        sys,
        tx,
        s.height + 0.08,
        tz,
        yaw,
        'sand',
        0.7,
        0.62,
        s.normalX,
        s.normalY,
        s.normalZ,
        1.12,
        0,
      );
    });
  }
}

export function stepDaemonSystem(
  sys: DaemonSystemState,
  vehicle: VehicleState,
  weather: WeatherState,
  dt: number,
): void {
  const safeDt = Math.min(0.05, Math.max(0.0001, dt));
  const fwdX = Math.sin(vehicle.yaw);
  const fwdZ = Math.cos(vehicle.yaw);
  const rightX = Math.cos(vehicle.yaw);
  const rightZ = -Math.sin(vehicle.yaw);
  const speed = Math.hypot(vehicle.velX, vehicle.velZ);

  // Daemon 29: Adaptive flow budget governor keeps particle density rich at 60 FPS
  const govFlow = sys.daemons[28];
  const loadRatio = sys.liveCount / sys.capacity;
  sys.flowBudgetScale = Math.max(0.24, Math.min(1.0, 1.0 - loadRatio * 0.78)) * sys.perfScale;
  govFlow.intensity = sys.flowBudgetScale;
  govFlow.flowRate = Math.round(sys.liveCount);

  // Daemon 30: Color/buoyancy/decay aftermath regulator reacts to weather wetness
  const govDecay = sys.daemons[29];
  sys.aftermathDecayScale = 0.98 + weather.wetness * 0.35 + (weather.active === 'snow' ? 0.25 : 0);
  govDecay.intensity = Math.min(1, 0.45 + weather.intensity * 0.55);
  govDecay.flowRate = Math.round(sys.aftermathDecayScale * 100);

  // Step all 28 emitter daemons
  for (let dIdx = 0; dIdx < 28; dIdx++) {
    const d = sys.daemons[dIdx];
    if (!d.active) {
      d.intensity = 0;
      continue;
    }

    if (d.role === 'plume' || d.role === 'clod' || d.role === 'drift') {
      const w = vehicle.wheels[d.wheelIndex];
      const sp = SURFACE_PROPS[w.surface];
      d.surface = w.surface;

      if (!w.grounded) {
        d.intensity *= Math.max(0, 1 - safeDt * 6);
        continue;
      }

      const rearBoost = d.wheelIndex >= 2 ? 1.38 : 0.72;
      const slipFactor = Math.min(1.5, w.slipRatio * 1.15 + 0.1);
      const speedFactor = Math.min(1.3, speed / 14);
      let rawIntensity = speedFactor * slipFactor * sp.sprayIntensity * rearBoost;

      if (d.role === 'drift') {
        rawIntensity =
          w.slipAngle > 1.4
            ? Math.min(1.4, ((w.slipAngle - 1.4) / 6.5) * sp.sprayIntensity * rearBoost)
            : 0;
      } else if (d.role === 'clod') {
        rawIntensity *= w.surface === 'mud' || w.surface === 'water' || w.surface === 'rock' ? 1.3 : 0.72;
      }

      d.intensity = Math.max(0, Math.min(1, rawIntensity));

      // Blend particle tint with snow coverage & rain darkening
      const wetDark = w.surface === 'water' || w.surface === 'snow' ? 1 : 1 - weather.wetness * 0.28;
      const baseCol = d.role === 'clod' ? sp.clodColor : sp.particleColor;
      const snowMix = w.surface === 'water' ? 0 : weather.snowCoverage * 0.55;
      d.colorR = baseCol[0] * wetDark * (1 - snowMix) + 0.94 * snowMix;
      d.colorG = baseCol[1] * wetDark * (1 - snowMix) + 0.96 * snowMix;
      d.colorB = baseCol[2] * wetDark * (1 - snowMix) + 1.0 * snowMix;

      if (d.intensity > 0.05) {
        const rate = d.flowRate * d.intensity * sys.flowBudgetScale;
        d.accumulator += rate * safeDt;
        const count = Math.min(8, Math.floor(d.accumulator));
        d.accumulator -= count;

        for (let k = 0; k < count; k++) {
          const rx = (nextRand(sys) - 0.5) * d.baseSpread;
          const rz = (nextRand(sys) - 0.5) * d.baseSpread;
          const sideKick = d.role === 'drift' ? Math.sign(vehicle.speedLat || 1) * rightX * 3.8 : 0;
          const sideKickZ = d.role === 'drift' ? Math.sign(vehicle.speedLat || 1) * rightZ * 3.8 : 0;
          const eject = (2.6 + speed * d.speedScale + w.slipRatio * 4.2) * (0.75 + nextRand(sys) * 0.5);
          const vx =
            -fwdX * eject +
            sideKick +
            (nextRand(sys) - 0.5) * (d.baseSpread * 2.2) +
            weather.windX * 0.14;
          const vy =
            (d.liftBias + w.slipRatio * 1.9 + speed * 0.05) * (0.7 + nextRand(sys) * 0.65);
          const vz =
            -fwdZ * eject +
            sideKickZ +
            (nextRand(sys) - 0.5) * (d.baseSpread * 2.2) +
            weather.windZ * 0.14;

          const gravity = d.role === 'clod' ? 14.5 : Math.abs(sp.particleBuoyancy) + 0.4;
          const drag = d.role === 'clod' ? 0.45 : 1.75;
          const kind =
            w.surface === 'water'
              ? 2
              : w.surface === 'snow'
                ? 3
                : d.role === 'clod'
                  ? 1
                  : 0;
          const jitter = 0.88 + nextRand(sys) * 0.24;
          emitParticle(
            sys,
            w.worldX + rx * 0.45,
            w.contactY + 0.12 + nextRand(sys) * 0.22,
            w.worldZ + rz * 0.45,
            vx,
            vy,
            vz,
            d.colorR * jitter,
            d.colorG * jitter,
            d.colorB * jitter,
            d.baseSize * (0.75 + nextRand(sys) * 0.55) * (0.7 + d.intensity * 0.5),
            d.baseLife * (0.75 + nextRand(sys) * 0.5),
            drag,
            gravity,
            kind,
          );
          d.emitted++;
        }
      }
      continue;
    }

    // Daemons 21–24: Aftermath
    if (d.id === 21) {
      // Persistent continuous tire track rut ribbon aligned along real travel vector
      d.surface = vehicle.dominantSurface;
      let laid = 0;
      for (let wIdx = 0; wIdx < 4; wIdx++) {
        const w = vehicle.wheels[wIdx];
        if (!w.grounded || w.surface === 'water') continue;
        const prevX = sys.lastTrackX[wIdx];
        const prevZ = sys.lastTrackZ[wIdx];
        if (prevX > 9000) {
          sys.lastTrackX[wIdx] = w.worldX;
          sys.lastTrackZ[wIdx] = w.worldZ;
          continue;
        }
        const dx = w.worldX - prevX;
        const dz = w.worldZ - prevZ;
        const distSq = dx * dx + dz * dz;
        if (distSq > 0.46 * 0.46) {
          const dist = Math.sqrt(distSq);
          // Snap cleanly if vehicle teleported / respawned
          if (dist > 8) {
            sys.lastTrackX[wIdx] = w.worldX;
            sys.lastTrackZ[wIdx] = w.worldZ;
            continue;
          }
          const segYaw = Math.atan2(dx, dz);
          const slipNorm = Math.min(1, Math.max(0, (w.slipAngle - 1.2) / 7.5));
          const isRock = w.surface === 'rock';
          const baseWidth = wIdx >= 2 ? 0.62 : 0.44;
          const baseAlpha =
            w.surface === 'mud'
              ? 0.88
              : w.surface === 'snow'
                ? 0.72
                : w.surface === 'sand'
                  ? 0.68
                  : isRock
                    ? slipNorm * 0.48
                    : 0.52;
          const finalAlpha = Math.min(0.95, baseAlpha + slipNorm * 0.24);
          if (finalAlpha > 0.14) {
            pushTrackMark(
              sys,
              (w.worldX + prevX) * 0.5,
              w.contactY + 0.065,
              (w.worldZ + prevZ) * 0.5,
              segYaw,
              w.surface,
              finalAlpha,
              baseWidth + slipNorm * 0.28,
              w.normalX,
              w.normalY,
              w.normalZ,
              Math.max(0.86, Math.min(2.3, dist * 1.38)),
              slipNorm,
            );
            d.emitted++;
            laid++;
          }
          sys.lastTrackX[wIdx] = w.worldX;
          sys.lastTrackZ[wIdx] = w.worldZ;
        }
      }
      d.intensity = laid > 0 ? Math.min(1, speed / 11) : d.intensity * Math.max(0, 1 - safeDt * 4);
    } else if (d.id === 22) {
      // Rooster Wake Cloud hanging behind rear axle + ground-skimming swirl dust
      const sp = SURFACE_PROPS[vehicle.dominantSurface];
      d.surface = vehicle.dominantSurface;
      const grounded = vehicle.wheels[2].grounded || vehicle.wheels[3].grounded;
      d.intensity = grounded && speed > 3.8 ? Math.min(1, ((speed - 3.8) / 20) * sp.sprayIntensity * 1.15) : 0;
      if (d.intensity > 0.05) {
        d.accumulator += d.flowRate * 1.35 * d.intensity * sys.flowBudgetScale * safeDt;
        const count = Math.min(5, Math.floor(d.accumulator));
        d.accumulator -= count;
        for (let k = 0; k < count; k++) {
          const sx = vehicle.posX - fwdX * 2.15 + (nextRand(sys) - 0.5) * 2.3;
          const sz = vehicle.posZ - fwdZ * 2.15 + (nextRand(sys) - 0.5) * 2.3;
          const swirlSide = (k % 2 === 0 ? 1 : -1) * (0.9 + nextRand(sys) * 1.4);
          emitParticle(
            sys,
            sx,
            vehicle.posY - 0.42 + nextRand(sys) * 0.55,
            sz,
            -fwdX * (1.8 + speed * 0.08) + rightX * swirlSide + weather.windX * 0.5 + (nextRand(sys) - 0.5) * 1.6,
            0.85 + nextRand(sys) * 1.45,
            -fwdZ * (1.8 + speed * 0.08) + rightZ * swirlSide + weather.windZ * 0.5 + (nextRand(sys) - 0.5) * 1.6,
            Math.min(1, sp.particleColor[0] * 1.04),
            Math.min(1, sp.particleColor[1] * 1.02),
            Math.min(1, sp.particleColor[2] * 0.98),
            d.baseSize * (0.85 + nextRand(sys) * 0.72),
            d.baseLife * (0.9 + nextRand(sys) * 0.65),
            1.75,
            0.22,
            0,
          );
          d.emitted++;
        }
        // Suspended dry-terrain micro-dust cloud lingering gently in the air after vehicles pass
        const isDrySurface =
          weather.wetness < 0.45 &&
          (vehicle.dominantSurface === 'sand' ||
            vehicle.dominantSurface === 'road' ||
            vehicle.dominantSurface === 'rock' ||
            vehicle.dominantSurface === 'grass');
        if (isDrySurface && speed > 4.5 && nextRand(sys) < 0.72) {
          emitParticle(
            sys,
            vehicle.posX - fwdX * (2.5 + nextRand(sys) * 2.0) + (nextRand(sys) - 0.5) * 3.0,
            vehicle.posY + 0.12 + nextRand(sys) * 1.25,
            vehicle.posZ - fwdZ * (2.5 + nextRand(sys) * 2.0) + (nextRand(sys) - 0.5) * 3.0,
            weather.windX * 0.6 + (nextRand(sys) - 0.5) * 0.7,
            0.08 + nextRand(sys) * 0.22,
            weather.windZ * 0.6 + (nextRand(sys) - 0.5) * 0.7,
            Math.min(1, sp.particleColor[0] * 1.06),
            Math.min(1, sp.particleColor[1] * 1.04),
            Math.min(1, sp.particleColor[2] * 0.96),
            0.46 + nextRand(sys) * 0.62,
            4.8 + nextRand(sys) * 3.2,
            0.32,
            0.06,
            0,
          );
          d.emitted++;
        }
      }
    } else if (d.id === 23) {
      // Water Ford Splash Ring
      const inWater = vehicle.wheels.some((w) => w.grounded && w.surface === 'water');
      d.intensity = inWater && speed > 1.5 ? Math.min(1, speed / 12) : 0;
      if (d.intensity > 0.05) {
        d.accumulator += d.flowRate * d.intensity * sys.flowBudgetScale * safeDt;
        const count = Math.min(6, Math.floor(d.accumulator));
        d.accumulator -= count;
        for (let k = 0; k < count; k++) {
          const side = nextRand(sys) < 0.5 ? -1 : 1;
          emitParticle(
            sys,
            vehicle.posX + rightX * side * (1.2 + nextRand(sys) * 0.6) + fwdX * (nextRand(sys) - 0.3) * 1.8,
            vehicle.posY - 0.55,
            vehicle.posZ + rightZ * side * (1.2 + nextRand(sys) * 0.6) + fwdZ * (nextRand(sys) - 0.3) * 1.8,
            rightX * side * (3.6 + speed * 0.25) + (nextRand(sys) - 0.5) * 1.8,
            3.2 + nextRand(sys) * 2.8,
            rightZ * side * (3.6 + speed * 0.25) + (nextRand(sys) - 0.5) * 1.8,
            0.84,
            0.93,
            1.0,
            d.baseSize * (0.65 + nextRand(sys) * 0.65),
            d.baseLife * (0.65 + nextRand(sys) * 0.45),
            0.9,
            12.5,
            2,
          );
          d.emitted++;
        }
      }
    } else if (d.id === 24) {
      // Landing Impact Shockwave Burst + Roll-Cage Scrape Dust & Sparks
      d.intensity = Math.max(vehicle.landingImpact, vehicle.cageScrape);
      if (vehicle.landingImpact > 0.25) {
        const sp = SURFACE_PROPS[vehicle.dominantSurface];
        const burst = Math.round(vehicle.landingImpact * 16);
        for (let k = 0; k < burst; k++) {
          const a = (k / burst) * Math.PI * 2 + nextRand(sys) * 0.4;
          const out = 4.4 + nextRand(sys) * 5.6 * vehicle.landingImpact;
          emitParticle(
            sys,
            vehicle.posX + Math.cos(a) * 1.25,
            vehicle.posY - 0.6,
            vehicle.posZ + Math.sin(a) * 1.25,
            Math.cos(a) * out,
            1.4 + nextRand(sys) * 2.5,
            Math.sin(a) * out,
            sp.particleColor[0],
            sp.particleColor[1],
            sp.particleColor[2],
            d.baseSize * (0.75 + nextRand(sys) * 0.55),
            d.baseLife * (0.7 + nextRand(sys) * 0.45),
            2.2,
            2.1,
            4,
          );
          d.emitted++;
        }
        vehicle.landingImpact = 0;
      }
      if (vehicle.cageScrape > 0.1) {
        const scrapeCount = Math.min(5, Math.ceil(vehicle.cageScrape * 5));
        for (let k = 0; k < scrapeCount; k++) {
          const isSpark = nextRand(sys) < 0.42;
          emitParticle(
            sys,
            vehicle.posX + (nextRand(sys) - 0.5) * 1.5,
            vehicle.posY - 0.18,
            vehicle.posZ + (nextRand(sys) - 0.5) * 1.8,
            -vehicle.velX * 0.35 + (nextRand(sys) - 0.5) * 6.5,
            1.8 + nextRand(sys) * 3.8,
            -vehicle.velZ * 0.35 + (nextRand(sys) - 0.5) * 6.5,
            isSpark ? 1.0 : 0.85,
            isSpark ? 0.72 : 0.68,
            isSpark ? 0.25 : 0.46,
            isSpark ? 0.34 : 1.75,
            isSpark ? 0.32 : 0.9,
            isSpark ? 0.8 : 2.1,
            isSpark ? 11.0 : 0.8,
            isSpark ? 1 : 0,
          );
          d.emitted++;
        }
      }
    } else if (d.id === 25) {
      // Blowing crest dust devil
      d.intensity = weather.active === 'dust' ? 0.95 : weather.active === 'clear' ? 0.28 : 0.08;
      d.accumulator += d.flowRate * d.intensity * sys.flowBudgetScale * safeDt;
      const count = Math.min(3, Math.floor(d.accumulator));
      d.accumulator -= count;
      for (let k = 0; k < count; k++) {
        emitParticle(
          sys,
          vehicle.posX + (nextRand(sys) - 0.5) * 38,
          vehicle.posY + nextRand(sys) * 3.5 - 0.8,
          vehicle.posZ + (nextRand(sys) - 0.5) * 38,
          weather.windX * 1.15,
          0.3 + nextRand(sys) * 0.9,
          weather.windZ * 1.15,
          0.89,
          0.72,
          0.5,
          weather.active === 'dust' ? 4.4 : 2.2,
          d.baseLife,
          0.6,
          0.0,
          0,
        );
        d.emitted++;
      }
    } else if (d.id === 26) {
      // Active rain / snow / dust storm precipitation
      d.intensity = weather.active === 'clear' ? 0 : weather.intensity;
      if (d.intensity > 0.05) {
        const rate =
          weather.active === 'rain'
            ? 104
            : weather.active === 'snow'
              ? 64
              : 46;
        d.accumulator += rate * d.intensity * sys.flowBudgetScale * safeDt;
        const count = Math.min(9, Math.floor(d.accumulator));
        d.accumulator -= count;
        for (let k = 0; k < count; k++) {
          const isRain = weather.active === 'rain';
          const isSnow = weather.active === 'snow';
          emitParticle(
            sys,
            vehicle.posX + (nextRand(sys) - 0.5) * 52 + vehicle.velX * 0.35,
            vehicle.posY + 13 + nextRand(sys) * 8,
            vehicle.posZ + (nextRand(sys) - 0.5) * 52 + vehicle.velZ * 0.35,
            weather.windX * (isSnow ? 0.65 : 1.0),
            isRain ? -24 : isSnow ? -4.2 : -2.2,
            weather.windZ * (isSnow ? 0.65 : 1.0),
            isRain ? 0.72 : isSnow ? 0.96 : 0.87,
            isRain ? 0.84 : isSnow ? 0.98 : 0.68,
            isRain ? 0.95 : isSnow ? 1.0 : 0.46,
            isRain ? 0.36 : isSnow ? 0.52 : 2.4,
            isRain ? 0.95 : isSnow ? 3.2 : 1.9,
            isSnow ? 0.5 : 0.1,
            isRain ? 4 : 0,
            isRain ? 2 : 3,
          );
          d.emitted++;
        }
      }
    } else if (d.id === 27) {
      // Stinger exhaust puffs (sparks/smoke on gear shift & throttle)
      d.intensity = Math.min(1, vehicle.rpmNorm * 0.65 + vehicle.shiftFlash * 0.85);
      d.accumulator += d.flowRate * d.intensity * sys.flowBudgetScale * safeDt;
      const count = Math.min(3, Math.floor(d.accumulator));
      d.accumulator -= count;
      for (let k = 0; k < count; k++) {
        const ex = vehicle.posX - fwdX * 2.02;
        const ez = vehicle.posZ - fwdZ * 2.02;
        const isBackfire = vehicle.shiftFlash > 0.35;
        emitParticle(
          sys,
          ex,
          vehicle.posY + 0.88,
          ez,
          -fwdX * (2.8 + nextRand(sys) * 2.0) + weather.windX * 0.15,
          1.4 + nextRand(sys) * 1.1,
          -fwdZ * (2.8 + nextRand(sys) * 2.0) + weather.windZ * 0.15,
          isBackfire ? 1.0 : 0.46,
          isBackfire ? 0.52 : 0.46,
          isBackfire ? 0.18 : 0.48,
          isBackfire ? 1.05 : 0.65,
          isBackfire ? 0.25 : 0.58,
          2.2,
          -0.6,
          4,
        );
        d.emitted++;
      }
    } else if (d.id === 28) {
      // Ambient horizon wind motes / canyon flurries
      d.intensity = 0.42;
      d.accumulator += d.flowRate * d.intensity * sys.flowBudgetScale * safeDt;
      const count = Math.min(2, Math.floor(d.accumulator));
      d.accumulator -= count;
      for (let k = 0; k < count; k++) {
        const snow = weather.active === 'snow';
        emitParticle(
          sys,
          vehicle.posX + (nextRand(sys) - 0.5) * 44,
          vehicle.posY + 1 + nextRand(sys) * 8,
          vehicle.posZ + (nextRand(sys) - 0.5) * 44,
          weather.windX * 0.55,
          (nextRand(sys) - 0.5) * 0.8,
          weather.windZ * 0.55,
          snow ? 0.96 : 0.95,
          snow ? 0.98 : 0.88,
          snow ? 1.0 : 0.72,
          snow ? 0.42 : 0.46,
          d.baseLife,
          0.35,
          0.0,
          3,
        );
        d.emitted++;
      }
    } else if (d.role === 'thermal') {
      // System 1: Thermal & Slipstream Energy Grid Daemons (ids 31..40)
      const heatNorm = Math.min(1, Math.max(0, (sys.thermalHeat ?? 0) / 100));
      const odNorm = Math.min(1, Math.max(0, (sys.overdrivePct ?? 0) / 100));
      const draftBoost = sys.slipstreamActive ? 1.0 : 0.0;
      const isWake = d.id >= 34 && d.id <= 36;
      d.intensity = Math.min(
        1,
        Math.max(0.12, isWake ? draftBoost * 0.95 + vehicle.speedAbs * 0.012 : heatNorm * 0.85 + odNorm * 0.35),
      );
      d.accumulator += d.flowRate * d.intensity * sys.flowBudgetScale * safeDt;
      const count = Math.min(2, Math.floor(d.accumulator));
      d.accumulator -= count;
      for (let k = 0; k < count; k++) {
        if (isWake && (sys.slipstreamActive || vehicle.speedAbs > 16)) {
          const sideSign = d.id === 34 ? 0 : d.id === 35 ? -1 : 1;
          emitParticle(
            sys,
            vehicle.posX + rightX * (sideSign * 1.15) - fwdX * 1.85,
            vehicle.posY + 0.95 + (nextRand(sys) - 0.5) * 0.45,
            vehicle.posZ + rightZ * (sideSign * 1.15) - fwdZ * 1.85,
            -fwdX * (5.5 + nextRand(sys) * 3.0) + weather.windX * 0.15,
            0.3 + (nextRand(sys) - 0.5) * 0.6,
            -fwdZ * (5.5 + nextRand(sys) * 3.0) + weather.windZ * 0.15,
            0.22,
            0.9,
            1.0,
            sys.slipstreamActive ? 0.72 : 0.44,
            0.55,
            1.4,
            -0.1,
            3,
          );
          d.emitted++;
        } else if (!isWake && heatNorm > 0.38) {
          emitParticle(
            sys,
            vehicle.posX + fwdX * 0.85 + (nextRand(sys) - 0.5) * 0.9,
            vehicle.posY + 1.02,
            vehicle.posZ + fwdZ * 0.85 + (nextRand(sys) - 0.5) * 0.9,
            -fwdX * 1.6 + weather.windX * 0.15,
            1.8 + heatNorm * 2.2,
            -fwdZ * 1.6 + weather.windZ * 0.15,
            1.0,
            0.48 + (1 - heatNorm) * 0.35,
            0.16,
            0.55 + heatNorm * 0.55,
            0.48,
            1.9,
            -0.45,
            heatNorm > 0.72 ? 5 : 4,
          );
          d.emitted++;
        }
      }
    } else if (d.role === 'relay') {
      // System 2: Tactical Drone Relay, Rehab Air & Portal Daemons (ids 41..50)
      const inG = !!sys.inGarage;
      const isRehab = d.id <= 44;
      d.intensity = inG
        ? isRehab
          ? 0.96
          : 0.72
        : isRehab
          ? 0.24
          : Math.min(1, 0.38 + (sys.portalChargePct ?? 50) * 0.005);
      d.accumulator += d.flowRate * d.intensity * sys.flowBudgetScale * safeDt;
      const count = Math.min(2, Math.floor(d.accumulator));
      d.accumulator -= count;
      for (let k = 0; k < count; k++) {
        if (inG && isRehab) {
          emitParticle(
            sys,
            (sys.garageX || vehicle.posX) + (nextRand(sys) - 0.5) * 14,
            (sys.garageY || vehicle.posY) + 0.6 + nextRand(sys) * 3.8,
            (sys.garageZ || vehicle.posZ) + (nextRand(sys) - 0.5) * 14,
            (nextRand(sys) - 0.5) * 0.7,
            0.45 + nextRand(sys) * 0.55,
            (nextRand(sys) - 0.5) * 0.7,
            0.22,
            0.94,
            0.84,
            0.58,
            1.45,
            0.45,
            -0.08,
            3,
          );
          d.emitted++;
        } else if (!isRehab && nextRand(sys) < 0.38) {
          emitParticle(
            sys,
            vehicle.posX + (nextRand(sys) - 0.5) * 28,
            vehicle.posY + 2.2 + nextRand(sys) * 7.5,
            vehicle.posZ + (nextRand(sys) - 0.5) * 28,
            weather.windX * 0.25,
            0.25 + (nextRand(sys) - 0.5) * 0.35,
            weather.windZ * 0.25,
            0.66,
            0.48,
            1.0,
            0.42,
            1.65,
            0.35,
            0.0,
            3,
          );
          d.emitted++;
        }
      }
    }
  }

  // Advance every pooled particle in-place (zero allocations)
  let live = 0;
  for (let i = 0; i < sys.capacity; i++) {
    const life = sys.lives[i];
    if (life <= 0) continue;
    const newLife = life - safeDt * sys.aftermathDecayScale;
    const i3 = i * 3;
    if (newLife <= 0) {
      sys.lives[i] = 0;
      sys.positions[i3 + 1] = -999;
      continue;
    }
    sys.lives[i] = newLife;
    const damp = Math.max(0, 1 - sys.drags[i] * safeDt);
    sys.velocities[i3] *= damp;
    sys.velocities[i3 + 1] = sys.velocities[i3 + 1] * damp - sys.gravities[i] * safeDt;
    sys.velocities[i3 + 2] *= damp;

    sys.positions[i3] += sys.velocities[i3] * safeDt;
    sys.positions[i3 + 1] += sys.velocities[i3 + 1] * safeDt;
    sys.positions[i3 + 2] += sys.velocities[i3 + 2] * safeDt;
    sys.rotations[i] += sys.rotSpeeds[i] * safeDt;

    // Gentle expansion on dust/smoke plumes as they age; glowing embers shrink gently
    if (sys.kinds[i] === 0) {
      sys.sizes[i] += safeDt * 1.48;
    } else if (sys.kinds[i] === 4) {
      sys.sizes[i] += safeDt * 1.85;
    } else if (sys.kinds[i] === 6) {
      sys.sizes[i] += safeDt * 2.6;
    } else if (sys.kinds[i] === 5) {
      sys.sizes[i] = Math.max(0.18, sys.sizes[i] - safeDt * 0.65);
    }
    live++;
  }
  sys.liveCount = live;
}

export function emitRivalTracks(
  sys: DaemonSystemState,
  rivalId: number,
  rival: VehicleState,
): void {
  let prev = sys.rivalTrackPrev.get(rivalId);
  if (!prev) {
    prev = {
      x: new Float32Array([9999, 9999]),
      z: new Float32Array([9999, 9999]),
    };
    sys.rivalTrackPrev.set(rivalId, prev);
  }
  for (let i = 0; i < 2; i++) {
    const w = rival.wheels[i + 2]; // rear wheels leave crisp continuous rival trails
    if (!w.grounded || w.surface === 'water') continue;
    const px = prev.x[i];
    const pz = prev.z[i];
    if (px > 9000) {
      prev.x[i] = w.worldX;
      prev.z[i] = w.worldZ;
      continue;
    }
    const dx = w.worldX - px;
    const dz = w.worldZ - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 > 0.72 * 0.72) {
      const dist = Math.sqrt(d2);
      if (dist > 9) {
        prev.x[i] = w.worldX;
        prev.z[i] = w.worldZ;
        continue;
      }
      const slipNorm = Math.min(1, Math.max(0, (w.slipAngle - 1.2) / 7.5));
      if (w.surface !== 'rock' || slipNorm > 0.25) {
        pushTrackMark(
          sys,
          (w.worldX + px) * 0.5,
          w.contactY + 0.065,
          (w.worldZ + pz) * 0.5,
          Math.atan2(dx, dz),
          w.surface,
          w.surface === 'mud' ? 0.74 : w.surface === 'snow' ? 0.6 : 0.54,
          0.56 + slipNorm * 0.22,
          w.normalX,
          w.normalY,
          w.normalZ,
          Math.max(0.95, Math.min(2.4, dist * 1.32)),
          slipNorm,
        );
      }
      prev.x[i] = w.worldX;
      prev.z[i] = w.worldZ;
    }
  }
}

export function emitRivalSpray(
  sys: DaemonSystemState,
  rival: VehicleState,
  weather: WeatherState,
  dt: number,
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const speed = Math.hypot(rival.velX, rival.velZ);
  if (speed < 2.6) return;

  const fwdX = Math.sin(rival.yaw);
  const fwdZ = Math.cos(rival.yaw);
  const rightX = Math.cos(rival.yaw);
  const rightZ = -Math.sin(rival.yaw);
  // Richer rear-tire rival roostertails visible across the desert basin
  for (let wIdx = 2; wIdx < 4; wIdx++) {
    const w = rival.wheels[wIdx];
    if (!w.grounded) continue;
    const sp = SURFACE_PROPS[w.surface];
    const chance = Math.min(1, (speed / 12) * sp.sprayIntensity * sys.flowBudgetScale * safeDt * 14.5);
    if (nextRand(sys) < chance) {
      const wetDark = w.surface === 'water' || w.surface === 'snow' ? 1 : 1 - weather.wetness * 0.25;
      const eject = 2.6 + speed * 0.36;
      const kind = w.surface === 'water' ? 2 : w.surface === 'snow' ? 3 : 0;
      const sideJitter = (nextRand(sys) - 0.5) * 2.2;
      emitParticle(
        sys,
        w.worldX + (nextRand(sys) - 0.5) * 0.55,
        w.contactY + 0.16,
        w.worldZ + (nextRand(sys) - 0.5) * 0.55,
        -fwdX * eject + rightX * sideJitter + weather.windX * 0.18,
        1.75 + nextRand(sys) * 2.1 + (w.surface === 'water' ? 1.5 : 0),
        -fwdZ * eject + rightZ * sideJitter + weather.windZ * 0.18,
        sp.particleColor[0] * wetDark,
        sp.particleColor[1] * wetDark,
        sp.particleColor[2] * wetDark,
        (w.surface === 'water' ? 1.55 : 2.55) * (0.8 + nextRand(sys) * 0.55),
        w.surface === 'water' ? 0.72 : 1.55,
        1.65,
        Math.abs(sp.particleBuoyancy) + 0.22,
        kind,
      );
    }
  }
}

export function snapshotDaemons(sys: DaemonSystemState): DaemonSnapshot[] {
  return sys.daemons.map((d) => ({
    id: d.id,
    name: d.name,
    role: d.role,
    active: d.active,
    intensity: d.intensity,
    flowRate: Math.round(d.flowRate * d.intensity),
    surface: d.surface,
    emitted: d.emitted,
  }));
}
