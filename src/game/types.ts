export type SurfaceType =
  | 'road'
  | 'sand'
  | 'grass'
  | 'mud'
  | 'water'
  | 'rock'
  | 'snow';

export type WeatherMode = 'auto' | 'clear' | 'dust' | 'rain' | 'snow';
export type ActiveWeather = 'clear' | 'dust' | 'rain' | 'snow';

export type CameraMode = 'chase' | 'cockpit' | 'hood' | 'orbit';

export type GameState = 'title' | 'playing' | 'paused';

export type TimeOfDayMode = 'auto' | 'dawn' | 'noon' | 'sunset' | 'night';

export interface SurfaceProperties {
  id: SurfaceType;
  label: string;
  gripLongitudinal: number; // forward acceleration/braking traction multiplier
  gripLateral: number; // cornering stability multiplier
  rollingResistance: number; // passive drag
  sinkDepth: number; // visual/physical tire sink into soft ground (m)
  bounciness: number; // restitution scale
  slipPeak: number; // optimal slip ratio before losing peak grip
  particleColor: [number, number, number]; // linear-ish sRGB 0..1
  clodColor: [number, number, number];
  particleBuoyancy: number; // negative = falls fast, positive/near 0 = lingers
  sprayIntensity: number; // base emission factor
  accentHex: string;
}

export const SURFACE_PROPS: Record<SurfaceType, SurfaceProperties> = {
  road: {
    id: 'road',
    label: 'Packed Dirt',
    gripLongitudinal: 1.05,
    gripLateral: 1.08,
    rollingResistance: 0.42,
    sinkDepth: 0.01,
    bounciness: 0.14,
    slipPeak: 0.22,
    particleColor: [0.76, 0.56, 0.37],
    clodColor: [0.46, 0.31, 0.19],
    particleBuoyancy: -2.2,
    sprayIntensity: 0.85,
    accentHex: '#d49458',
  },
  sand: {
    id: 'sand',
    label: 'Soft Sand',
    gripLongitudinal: 0.72,
    gripLateral: 0.68,
    rollingResistance: 0.78,
    sinkDepth: 0.08,
    bounciness: 0.06,
    slipPeak: 0.36,
    particleColor: [0.89, 0.72, 0.49],
    clodColor: [0.72, 0.52, 0.31],
    particleBuoyancy: -1.6,
    sprayIntensity: 1.35,
    accentHex: '#e6b87d',
  },
  grass: {
    id: 'grass',
    label: 'Alpine Grass',
    gripLongitudinal: 0.86,
    gripLateral: 0.84,
    rollingResistance: 0.58,
    sinkDepth: 0.03,
    bounciness: 0.1,
    slipPeak: 0.28,
    particleColor: [0.56, 0.58, 0.34],
    clodColor: [0.32, 0.38, 0.19],
    particleBuoyancy: -3.2,
    sprayIntensity: 0.7,
    accentHex: '#8fa65a',
  },
  mud: {
    id: 'mud',
    label: 'Deep Mud',
    gripLongitudinal: 0.46,
    gripLateral: 0.42,
    rollingResistance: 1.25,
    sinkDepth: 0.14,
    bounciness: 0.02,
    slipPeak: 0.48,
    particleColor: [0.34, 0.24, 0.16],
    clodColor: [0.22, 0.15, 0.1],
    particleBuoyancy: -6.8,
    sprayIntensity: 1.5,
    accentHex: '#8b6342',
  },
  water: {
    id: 'water',
    label: 'Water Ford',
    gripLongitudinal: 0.54,
    gripLateral: 0.48,
    rollingResistance: 1.55,
    sinkDepth: 0.16,
    bounciness: 0.04,
    slipPeak: 0.44,
    particleColor: [0.84, 0.92, 0.98],
    clodColor: [0.56, 0.76, 0.88],
    particleBuoyancy: -5.4,
    sprayIntensity: 1.75,
    accentHex: '#5ec8e8',
  },
  rock: {
    id: 'rock',
    label: 'Bedrock',
    gripLongitudinal: 1.14,
    gripLateral: 1.12,
    rollingResistance: 0.34,
    sinkDepth: 0.0,
    bounciness: 0.26,
    slipPeak: 0.18,
    particleColor: [0.62, 0.58, 0.54],
    clodColor: [0.42, 0.39, 0.36],
    particleBuoyancy: -8.5,
    sprayIntensity: 0.55,
    accentHex: '#a3998f',
  },
  snow: {
    id: 'snow',
    label: 'Snow Pack',
    gripLongitudinal: 0.56,
    gripLateral: 0.5,
    rollingResistance: 0.86,
    sinkDepth: 0.1,
    bounciness: 0.05,
    slipPeak: 0.42,
    particleColor: [0.94, 0.97, 1.0],
    clodColor: [0.82, 0.88, 0.95],
    particleBuoyancy: -1.1,
    sprayIntensity: 1.45,
    accentHex: '#d9ecff',
  },
};

export interface InputState {
  gas: number; // 0..1
  brake: number; // 0..1
  left: number; // 0..1
  right: number; // 0..1
  handbrake: number; // 0..1
  jump?: number; // 0..1
}

export interface WheelSpec {
  id: 'fl' | 'fr' | 'rl' | 'rr';
  x: number;
  z: number;
  radius: number;
  width: number;
  isFront: boolean;
  restLength: number;
  shockTop: [number, number, number];
  armBase: [number, number, number];
}

export const WHEEL_SPECS: WheelSpec[] = [
  {
    id: 'fl',
    x: -1.06,
    z: 1.2,
    radius: 0.42,
    width: 0.29,
    isFront: true,
    restLength: 0.62,
    shockTop: [-0.56, 0.74, 1.12],
    armBase: [-0.46, 0.14, 0.78],
  },
  {
    id: 'fr',
    x: 1.06,
    z: 1.2,
    radius: 0.42,
    width: 0.29,
    isFront: true,
    restLength: 0.62,
    shockTop: [0.56, 0.74, 1.12],
    armBase: [0.46, 0.14, 0.78],
  },
  {
    id: 'rl',
    x: -1.16,
    z: -1.1,
    radius: 0.55,
    width: 0.46,
    isFront: false,
    restLength: 0.68,
    shockTop: [-0.58, 0.94, -1.02],
    armBase: [-0.36, 0.16, -0.78],
  },
  {
    id: 'rr',
    x: 1.16,
    z: -1.1,
    radius: 0.55,
    width: 0.46,
    isFront: false,
    restLength: 0.68,
    shockTop: [0.58, 0.94, -1.02],
    armBase: [0.36, 0.16, -0.78],
  },
];

export interface WheelRuntime {
  id: 'fl' | 'fr' | 'rl' | 'rr';
  compression: number; // 0..1
  grounded: boolean;
  localY: number;
  surface: SurfaceType;
  slipRatio: number; // longitudinal slip 0..1+
  slipAngle: number; // lateral slip speed magnitude
  traction: number; // effective 0..1 grip ratio
  load: number; // approximate vertical contact force 0..2
  worldX: number;
  worldY: number;
  worldZ: number;
  contactY: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  spinSpeed: number;
}

export interface WeatherState {
  mode: WeatherMode;
  active: ActiveWeather;
  intensity: number; // 0..1
  wetness: number; // 0..1 surface wetness
  windX: number; // m/s
  windZ: number; // m/s
  snowCoverage: number; // 0..1 extra snow dust coverage
  cycleTimer: number;
  stormPulse?: number; // 0..1 dynamic rolling squall/gust front wave
  lightningFlash?: number; // 0..1 brief thunderstorm illumination pulse
  windGustKmh?: number; // instantaneous gust speed
}

export type DaemonRole =
  | 'plume'
  | 'clod'
  | 'drift'
  | 'aftermath'
  | 'weather'
  | 'governor'
  | 'thermal'
  | 'relay';

export interface DaemonSnapshot {
  id: number;
  name: string;
  role: DaemonRole;
  active: boolean;
  intensity: number; // 0..1
  flowRate: number; // particles/sec
  surface: SurfaceType | 'global';
  emitted: number;
}

export type TeamId = 'alpha' | 'bravo';

export type PowerWeaponType = 'napalm' | 'emp' | 'acid' | 'nova';

export type TeamRole = 'runner' | 'cover' | 'roam';

export type SupportOrder = 'free' | 'cover' | 'attack' | 'circle';

export type CombatAiMode =
  | 'cruise'
  | 'hunt'
  | 'strafe'
  | 'flank'
  | 'evade'
  | 'ram'
  | 'charge'
  | 'attack'
  | 'long_route'
  | 'power_up'
  | 'capture'
  | 'defend'
  | 'siege'
  | 'fetch_flag'
  | 'return_flag'
  | 'escort'
  | 'intercept'
  | 'wait_crew'
  | 'cover_pos'
  | 'attack_pos'
  | 'circle_lock'
  | 'lockdown'
  | 'decode'
  | 'guard'
  | 'garage';

export type CarPartKey =
  | 'frontBumper'
  | 'hood'
  | 'windshield'
  | 'roofCage'
  | 'rearBumper'
  | 'leftDoor'
  | 'rightDoor'
  | 'leftFender'
  | 'rightFender'
  | 'engine'
  | 'radiator'
  | 'transmission'
  | 'fuelTank'
  | 'exhaust'
  | 'turret'
  | 'ammoRack'
  | 'tireFL'
  | 'tireFR'
  | 'tireRL'
  | 'tireRR';

export const CAR_PART_KEYS: CarPartKey[] = [
  'frontBumper',
  'hood',
  'windshield',
  'roofCage',
  'rearBumper',
  'leftDoor',
  'rightDoor',
  'leftFender',
  'rightFender',
  'engine',
  'radiator',
  'transmission',
  'fuelTank',
  'exhaust',
  'turret',
  'ammoRack',
  'tireFL',
  'tireFR',
  'tireRL',
  'tireRR',
];

export const CAR_PART_LABELS: Record<CarPartKey, string> = {
  frontBumper: 'Front Ram',
  hood: 'Hood',
  windshield: 'Louver Glass',
  roofCage: 'Roll Cage',
  rearBumper: 'Rear Bash',
  leftDoor: 'L Armor',
  rightDoor: 'R Armor',
  leftFender: 'L Fender',
  rightFender: 'R Fender',
  engine: 'V8 Block',
  radiator: 'Radiator',
  transmission: 'Gearbox',
  fuelTank: 'Fuel Cell',
  exhaust: 'Exhausts',
  turret: 'Turret',
  ammoRack: 'Ammo Rack',
  tireFL: 'Tire FL',
  tireFR: 'Tire FR',
  tireRL: 'Tire RL',
  tireRR: 'Tire RR',
};

export interface PartDamageState {
  hull: number; // 0..100 overall armor
  hood: number; // 0..100 detaches at 0
  turret: number; // 0..100 jams/sparks when low
  engine: number; // 0..100 smokes/burns below 50/25
  leftSide: number; // 0..100 side armor detaches at 0
  rightSide: number; // 0..100 side armor detaches at 0
  wheels: number; // 0..100 wobble/sparks
  spareTire: boolean; // true = attached
  flagAttached: boolean; // true = attached
  // Full 20 damageable car components (each 0..100)
  detailed: Record<CarPartKey, number>;
}

export type KillAssetKind =
  | 'mg'
  | 'headshot'
  | 'rocket'
  | 'napalm'
  | 'emp'
  | 'acid'
  | 'nova'
  | 'intercept'
  | 'other';

export interface KillFeedItem {
  id: number;
  killerName: string;
  killerColor: string;
  victimName: string;
  victimColor: string;
  weapon: string;
  assetKind?: KillAssetKind;
  flagDrop?: boolean;
  ttl: number;
}

export type StationType =
  | 'heal'
  | 'upgrade'
  | 'power_proximity'
  | 'power_rocket'
  | 'power_speed'
  | 'power_guns'
  | 'power_wheels'
  | 'power_multishot'
  | 'power_jump'
  | 'power_shield'
  | 'power_reload'
  | 'power_magnet'
  | 'power_regen'
  | 'power_emp'
  | 'power_crit'
  | 'power_blast'
  | 'power_super_titan'
  | 'power_super_hyper'
  | 'power_super_rail'
  | 'power_super_nova';

export type WheelActionMode = 'skills' | 'decode';
export type TurretThreatColor = 'green' | 'blue' | 'red';
export type NukeState = 'ready' | 'locking' | 'armed' | 'in_flight' | 'spent';

export interface StationSnapshot {
  id: number;
  name: string;
  type: StationType;
  x: number;
  z: number;
  radius: number;
  ready: boolean;
  cooldownPct: number; // 0 = ready, 1 = just used
  owner: TeamId | 'neutral';
  captureProgress: number; // -1 (bravo) .. 0 (neutral) .. +1 (alpha)
  contested: boolean;
  turretLevel?: number; // 0..10 active defense turrets upgraded with player levels
  structureHp?: number;
  maxStructureHp?: number;
  siegeAllies?: number;
  shieldedSolo?: boolean;
  threatLevel?: TurretThreatColor;
  decodedCooldownSec?: number;
}

export interface PowerUpEvent {
  type: StationType;
  name: string;
  colorHex: string;
  level: number;
  gainLabel: string;
  summary: string;
  seq: number;
}

export interface GunnerTargetMarker {
  id: number;
  name: string;
  team: TeamId;
  screenX: number;
  screenY: number;
  leadX: number;
  leadY: number;
  leadSec: number;
  distM: number;
  speedKmh: number;
  hpPct: number;
  weakZone: 'front' | 'rear' | 'side';
  isLocked: boolean;
  lockPct: number;
  hasLineOfSight: boolean;
  alignedOnLead: boolean;
}

export interface ScreenFlagIndicator {
  side: TeamId;
  label: string;
  state: CtfFlagState;
  carrierTeam: TeamId | null;
  carrierName: string | null;
  x: number; // 0..1 screen fraction
  y: number; // 0..1 screen fraction
  onScreen: boolean;
  dist: number;
  angleDeg: number;
  color: string;
  isPrimaryTarget?: boolean;
  actionLabel?: string;
}

export interface ScreenWaypointIndicator {
  type: StationType;
  label: string;
  stationName: string;
  x: number; // 0..1 screen fraction
  y: number; // 0..1 screen fraction
  onScreen: boolean;
  dist: number;
  angleDeg: number;
  color: string;
  visited: boolean;
}

export type CtfFlagState = 'home' | 'carried';

export interface CtfBaseInfo {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  flagX: number;
  flagZ: number;
  radius: number;
}

export interface CtfFieldFlagInfo {
  side: TeamId; // 'alpha' = south field flag (Bravo attacks), 'bravo' = north field flag (Alpha attacks)
  state: CtfFlagState;
  carrierId: number | null;
  carrierName: string | null;
  carrierTeam: TeamId | null;
  padX: number;
  padY: number;
  padZ: number;
  x: number;
  z: number;
}

export interface CtfSnapshot {
  flagState: 'center' | 'carried'; // kept for legacy checks (carried if either flag is carried)
  carrierId: number | null;
  carrierName: string | null;
  carrierTeam: TeamId | null;
  flagX: number;
  flagZ: number;
  alphaFieldFlag: CtfFieldFlagInfo;
  bravoFieldFlag: CtfFieldFlagInfo;
  alphaBase: CtfBaseInfo;
  bravoBase: CtfBaseInfo;
  centerX: number;
  centerZ: number;
}

export interface HealingGarageInfo {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  deckY: number;
  bayStartZ: number;
  bayEndZ: number;
  terraceStartZ: number;
  terraceEndZ: number;
  rampStartX: number;
  rampStartZ: number;
  rampEndX: number;
  rampEndZ: number;
  rampWidth: number;
  rampStartY: number;
  radius: number;
  // Secondary West drive-up/exit ramp for free 360-degree compound driving
  ramp2StartX?: number;
  ramp2StartZ?: number;
  ramp2EndX?: number;
  ramp2EndZ?: number;
  ramp2Width?: number;
  ramp2StartY?: number;
  // South ramp (Fame side) running along Z from the ground up to the deck's south edge
  rampSouthStartZ?: number;
  rampSouthEndZ?: number;
  rampSouthStartY?: number;
  /** Individual parking spots that upgrade a parked buggy's skills */
  parkingSpots?: Array<{ x: number; z: number; yaw: number }>;
}

export interface ScoreboardEntry {
  id: number;
  name: string;
  team: TeamId;
  colorHex: string;
  role: TeamRole;
  aiMode: CombatAiMode | 'player';
  kills: number;
  deaths: number;
  captures: number;
  points: number;
  aimPct: number;
  aimPenaltyPct: number;
  alive: boolean;
  isPlayer: boolean;
  carryingFlag: boolean;
  upgradeLevel?: number;
}

export interface AiRivalSnapshot {
  id: number;
  name: string;
  team: TeamId;
  colorHex: string;
  tracerHex: string;
  weapon: PowerWeaponType;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  aiMode: CombatAiMode;
  role: TeamRole;
  ejected: boolean;
  weaponTier: number;
  kills: number;
  deaths: number;
  captures: number;
  points: number;
  aimPct: number;
  aimPenaltyPct: number;
  upgradeLevel?: number;
}

export interface ModuleLevels {
  sides: number; // 0..10 (speed station)
  front: number; // 0..10 (rocket station)
  back: number; // 0..10 (armory station)
  top: number; // 0..10 (armory station)
  gunner: number; // 0..10 (proximity station)
}

export interface StationLevels {
  upgrade: number; // 0..10
  power_proximity: number; // 0..10
  power_rocket: number; // 0..10
  power_speed: number; // 0..10
  power_guns: number; // 0..10
  power_wheels: number; // 0..10
  power_multishot: number; // 0..10
  power_jump: number; // 0..10
  power_shield: number; // 0..10
  power_reload: number; // 0..10
  power_magnet: number; // 0..10
  power_regen: number; // 0..10
  power_emp: number; // 0..10
  power_crit: number; // 0..10
  power_blast: number; // 0..10
  power_super_titan: number; // 0..10
  power_super_hyper: number; // 0..10
  power_super_rail: number; // 0..10
  power_super_nova: number; // 0..10
}

export interface TelemetrySnapshot {
  speedKmh: number;
  gear: string;
  rpm: number;
  rpmNorm: number;
  gates: number;
  totalGates: number;
  elapsed: number;
  airHeight: number;
  maxAir: number;
  altitude: number;
  headingDeg: number;
  surface: SurfaceType;
  surfaceLabel: string;
  tractionPct: number;
  slipPct: number;
  wetnessPct: number;
  weather: ActiveWeather;
  weatherMode: WeatherMode;
  windKmh: number;
  cameraMode: CameraMode;
  seed: number;
  suspension: [number, number, number, number]; // FL, FR, RL, RR %
  wheelSurfaces: [SurfaceType, SurfaceType, SurfaceType, SurfaceType];
  activeDaemons: number;
  liveParticles: number;
  daemons: DaemonSnapshot[];
  playerX: number;
  playerZ: number;
  playerYaw: number;
  gateX: number;
  gateZ: number;
  gateDist: number;
  trajectoryDropDist: number;
  airborne: boolean;
  inverted: boolean;
  rollDeg: number;
  slopeDeg: number;
  dustSplat: number; // 0..1 screen lens dust film & grit intensity
  mudSplat: number; // 0..1 screen lens mud intensity
  waterSplat: number; // 0..1 screen lens water droplets
  snowSplat: number; // 0..1 screen lens snow flecks
  timeHour: number; // 0..24 continuous solar clock
  timeMode: TimeOfDayMode;
  isNight: boolean;
  lightsOn: boolean;
  rivals: AiRivalSnapshot[];
  // Combat & 4v4 CTF telemetry
  playerTeam: TeamId;
  teamScores: { alpha: number; bravo: number };
  teamStations: { alpha: number; bravo: number };
  teamTargetScore: number;
  winnerTeam: TeamId | null;
  hp: number;
  maxHp: number;
  kills: number;
  deaths: number;
  playerCaptures: number;
  playerPoints: number;
  aliveCount: number;
  powerCooldown: number; // 0 = ready, >0 seconds remaining
  powerMaxCooldown: number;
  powerWeaponName: string;
  superRocketCooldown: number; // 0 = ready, recharges every 30s for all drivers
  superRocketMaxCooldown: number;
  autoFire: boolean;
  ejected: boolean;
  crewReturningCount: number;
  parts: PartDamageState;
  cratersCount: number;
  killFeed: KillFeedItem[];
  lastKilledBy?: string | null;
  lastKillAssetKind?: KillAssetKind | null;
  weaponTier: number; // 1..3
  upgradeLevel: number; // 0..6 (6 = full gunner protection dome snapped in)
  moduleLevels: ModuleLevels;
  stationLevels: StationLevels;
  domeProtected: boolean;
  stationaryArmorActive: boolean;
  stations: StationSnapshot[];
  statusBanner: string | null;
  ctf: CtfSnapshot;
  screenFlags: ScreenFlagIndicator[];
  droneActive: boolean;
  droneTimeLeft: number;
  tireSlowLeft: number;
  rolloverRecoveryLeft: number;
  gunnerBoostPct: number;
  rocketBoostPct: number;
  speedBoostPct: number;
  gunsLevel: number;
  wheelsLevel: number;
  multishotLevel: number;
  jumpLevel: number;
  gunsBoostPct: number;
  wheelsBoostPct: number;
  multishotCount: number;
  jumpBoostPct: number;
  shieldLevel: number;
  reloadLevel: number;
  magnetLevel: number;
  regenLevel: number;
  shieldReducePct: number;
  reloadBoostPct: number;
  magnetBoostPct: number;
  regenPerSec: number;
  empLevel: number;
  critLevel: number;
  blastLevel: number;
  empDisruptPct: number;
  critBoostPct: number;
  blastBoostPct: number;
  superTitanLevel: number;
  superHyperLevel: number;
  superRailLevel: number;
  superNovaLevel: number;
  supportOrder: SupportOrder;
  supportCount: number;
  totalUnits: number;
  circleLockActive: boolean;
  activeWaypoints: StationType[];
  screenWaypoints: ScreenWaypointIndicator[];
  baseHealing: boolean;
  chargingStationType: StationType | null;
  chargingStationName: string | null;
  chargingStationPct: number;
  chargingTargetLevel: number;
  chargingDurationSec: number;
  lastPowerUp: PowerUpEvent | null;
  aimAccuracyPct: number;
  aimPenaltyPct: number;
  aimStationary: boolean;
  lockTargetName: string | null;
  lockProgress: number; // 0..1 (2.0s steady lock, slower moving)
  lockSecondsLeft: number;
  lockStationary: boolean;
  lockPrecisionPct: number;
  lockQueuedWeapon: 'power' | 'super' | null;
  lockScreenX: number;
  lockScreenY: number;
  lockOnScreen: boolean;
  lockStage: 'acquiring' | 'tracking' | 'locked';
  lockRangeM: number;
  lockTargetHpPct: number;
  lockTargetWeakZone: 'front' | 'rear' | 'side' | 'roof' | null;
  incomingMissileLock: boolean;
  lastHitZone: 'front' | 'rear' | 'side' | 'roof' | null;
  lastHitZoneTimer: number;
  lockTargetId?: number | null;
  gunnerMode: boolean;
  gunnerZoom: number;
  gunnerTrackLock: boolean;
  gunnerWorldYawDeg: number;
  gunnerTurretRelDeg: number;
  gunnerPitchDeg: number;
  gunnerLeadReady: boolean;
  gunnerTargets: GunnerTargetMarker[];
  scoreboard: ScoreboardEntry[];
  /** Central garage parking-spot upgrades for the player */
  /** Free drive: no weapons, turrets, stations or flags */
  driveMode?: boolean;
  garage?: {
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
  };
  /** Battle momentum and teammate lockdown (see battleMath.ts) */
  battle?: BattleTelemetry;
  /** Full stats of the power station under the gunner sight, if any */
  gunnerStation?: GunnerStationStats | null;
  // Super Maps (20 Worlds), Elevated Healing Garage, Thermal/Slipstream & Relay/Rehab telemetry
  currentWorldId?: number;
  currentWorldCode?: string;
  currentWorldName?: string;
  superCarName?: string;
  superCarWeapon?: string;
  superCarAccentHex?: string;
  inHealingGarage?: boolean;
  inTerraceView?: boolean;
  thermalHeatPct?: number;
  overdrivePct?: number;
  slipstreamActive?: boolean;
  relaySignalPct?: number;
  rehabAirPct?: number;
  portalChargePct?: number;
  // Super View & Layered 60FPS Video Graphics Governor
  superView?: boolean;
  gfxFps?: number;
  gfxTier?: number;
  gfxTierLabel?: string;
  gfxAuto?: boolean;
  gfxDpr?: number;
  gfxLayers?: {
    background: boolean;
    terrain: boolean;
    vehicles: boolean;
    explosions: boolean;
    lighting: boolean;
  };
  fullStopLock?: boolean;
  garageLiftHeight?: number;
  magnifier?: {
    multiplier: number;
    siegeMultiplier: number;
    tier: 'SOLO' | 'DUAL' | 'TRIAD' | 'NEXUS' | 'OMEGA' | 'DOOM';
    linkedCount: number;
    colorLevels: Record<'crimson' | 'solar' | 'venom' | 'cyan' | 'cobalt' | 'violet', number>;
    combinedColorLevels: Record<'crimson' | 'solar' | 'venom' | 'cyan' | 'cobalt' | 'violet', number>;
    totalColorLevels: number;
    combinedTotalLevels: number;
    blendedSkills: Array<{
      id: string;
      name: string;
      colorA: 'crimson' | 'solar' | 'venom' | 'cyan' | 'cobalt' | 'violet';
      colorB: 'crimson' | 'solar' | 'venom' | 'cyan' | 'cobalt' | 'violet';
      hexA: string;
      hexB: string;
      level: number;
      bonusLabel: string;
      powerPct: number;
    }>;
    prismaticDoomActive: boolean;
    resonanceBonusPct: number;
    formulaLabel: string;
  };
  stationTurretsTotal?: number;
  targetStationSiege?: {
    name: string;
    owner: TeamId;
    turretLevel: number;
    hp: number;
    maxHp: number;
    allyCount: number;
    shieldedSolo: boolean;
    distM: number;
    armorPct?: number;
    damageDealt?: number;
    damageTaken?: number;
    activeLocks?: number;
    kills?: number;
    weaponLabel?: string;
    overheated?: boolean;
  } | null;
  powerStationReport?: {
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
    threatLevel?: TurretThreatColor;
    decodedCooldownSec?: number;
    weaponLabel?: string;
    overheated?: boolean;
    heatPct?: number;
  } | null;
  wheelMode?: WheelActionMode;
  decodingActive?: boolean;
  decodingTargetName?: string | null;
  decodingTargetOwner?: TeamId | 'neutral' | null;
  decodingTargetLevel?: number;
  decodingPct?: number;
  decodingDurationSec?: number;
  decodingHasTarget?: boolean;
  decodingDouble?: boolean;
  // Once-per-vehicle-lifetime Tactical Nuclear Warhead (10s manual lock, 1/4 map range, manual fire)
  nukeState?: NukeState;
  nukeTargetStationId?: number | null;
  nukeTargetName?: string | null;
  nukeTargetOwner?: TeamId | 'neutral' | null;
  nukeTargetDistM?: number;
  nukeRangeM?: number;
  nukeLockPct?: number;
  nukeLockSec?: number;
  nukeLockDurationSec?: number;
  nukeStationsInRange?: number;
  nukeTargetScreenX?: number;
  nukeTargetScreenY?: number;
  nukeTargetOnScreen?: boolean;
  nukeTargetAngleDeg?: number;
  nukeFlashPct?: number;
}

export interface TerrainStats {
  landscape?: string;
  seed: number;
  erosionDroplets: number;
  minHeight: number;
  maxHeight: number;
  waterLevel: number;
  roadLength: number;
  peakX: number;
  peakZ: number;
}

export interface BattleTelemetry {
  alphaMomentum: number;
  bravoMomentum: number;
  playerPower: number;
  groupAllies: number;
  groupEnemies: number;
  allyPower: number;
  enemyPower: number;
  attackMult: number;
  lockdownCooldown: number;
  lockdownCooldownMax: number;
  lockdownActive: number;
  lockdownCombo: number;
  teamSize: number;
  postures: Record<TeamId, string>;
}

export interface GunnerStationStats {
  id: number;
  name: string;
  type: StationType;
  owner: TeamId | 'neutral';
  rangeM: number;
  structureHp: number;
  maxStructureHp: number;
  turretLevel: number;
  turretCount: number;
  weaponName: string;
  weaponRangeM: number;
  damagePerShot: number;
  shotsPerVolley: number;
  heatPct: number;
  overheated: boolean;
  threat: TurretThreatColor;
  shotsFired: number;
  hitsLanded: number;
  accuracyPct: number;
  damageDealt: number;
  damageTaken: number;
  kills: number;
  activeLocks: number;
  lastTarget: string | null;
  captureProgress: number;
  contested: boolean;
  siegeAllies: number;
  decodeDisabledSec: number;
  cooldownPct: number;
  shieldedSolo: boolean;
  bonusSummary: string;
  screenX: number;
  screenY: number;
}
