import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createAiRivals,
  setAiGarage,
  setAiDriveMode,
  getTeamPostures,
  placeVehicleAtSpawn,
  resolveBuggyCollisions,
  snapshotRivals,
  stepAiRivals,
  type AiRivalState,
  type SupportDirective,
} from './ai';
import { DuneAudioEngine, type SoundSpot } from './audio';
import {
  applyBuggyEnvMap,
  buildBuggyModel,
  syncBuggyVisuals,
  type BuggyRig,
} from './buggyModel';
import {
  COMBAT_PROFILES,
  CombatSystem,
  SUPER_ROCKET_COOLDOWN,
  TEAM_TARGET_SCORE,
  computeLeadInterceptPoint,
  computeLockPrecisionPct,
  createInitialParts,
  type CombatCallbacks,
} from './combat';
import {
  createDaemonSystem,
  emitCustomParticle,
  emitRivalSpray,
  emitRivalTracks,
  seedApproachTracks,
  snapshotDaemons,
  stepDaemonSystem,
  setCustomParticleSink,
  type DaemonSystemState,
} from './daemons';
import { GpuBurstSystem } from './gpuBursts';
import { garageSurfaceUnder, getGarageRampPoints, isInGarageSafeZone } from './garageZone';
import { UnitOverlays } from './unitOverlays';
import {
  createInitialWeather,
  createVehicleState,
  flipVehicleRight,
  setPlatformSampler,
  stepVehiclePhysics,
  stepWeather,
  type VehicleState,
} from './physics';
import { generateTerrain, sampleTerrainHeight, type TerrainData } from './terrain';
import {
  DEFAULT_MATCH_CONFIG,
  MATCH_MAX_TEAM_SIZE,
  clampDriveCompanions,
  clampTeamSize,
  worldSizeForTeamSize,
  type MatchConfig,
} from './matchConfig';
import { getWorldById } from './superWorlds';
import {
  GraphicsGovernor,
  type GraphicsLayerKey,
} from './graphicsGovernor';
import { createProceduralTextures, type ProceduralTextures } from './textures';
import {
  SURFACE_PROPS,
  type CameraMode,
  type GameState,
  type GunnerTargetMarker,
  type InputState,
  type ScreenFlagIndicator,
  type ScreenWaypointIndicator,
  type StationType,
  type SupportOrder,
  type TelemetrySnapshot,
  type TimeOfDayMode,
  type WeatherMode,
  type WeatherState,
  type WheelActionMode,
} from './types';
import {
  buildWorldMeshes,
  applyCraterVisuals,
  computeSolarState,
  knockDownFoliage,
  type FoliageKnockHit,
  type WorldObjects,
} from './worldBuilder';

export interface EngineCallbacks {
  onTelemetry: (snap: TelemetrySnapshot) => void;
  onGameStateChange: (state: GameState) => void;
  onContextLost: () => void;
  onContextRestored?: () => void;
}

const CAMERA_ORDER: CameraMode[] = ['chase', 'cockpit', 'hood', 'orbit'];

// Pre-allocated scratch helpers (zero GC inside render loop)
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _localCam = new THREE.Vector3();
const _localLook = new THREE.Vector3();
const _tmpCol = new THREE.Color();
const _trackMat4 = new THREE.Matrix4();
const _trackPos = new THREE.Vector3();
const _trackQuat = new THREE.Quaternion();
const _trackYawQuat = new THREE.Quaternion();
const _trackNormal = new THREE.Vector3();
const _trackUp = new THREE.Vector3(0, 1, 0);
const _trackScale = new THREE.Vector3();
const _lockOrigin = new THREE.Vector3();
const _lockTarget = new THREE.Vector3();

let cachedSoftwareGl: boolean | null = null;

function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

export class AimDuneEngine {
  private matchConfig: MatchConfig = { ...DEFAULT_MATCH_CONFIG };
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private textures: ProceduralTextures;
  private terrain: TerrainData;
  private world: WorldObjects;
  private buggy: BuggyRig;
  private rivalStates: AiRivalState[];
  private rivalRigs: BuggyRig[];
  private vehicle: VehicleState;
  private weather: WeatherState;
  private daemons: DaemonSystemState;
  private combat: CombatSystem;
  private combatCallbacks: CombatCallbacks;
  private audio = new DuneAudioEngine();
  private autoFire = true;
  private mouseFire = false;

  // Live CubeCamera for real sky, cloud, cliff, dune & water reflections on metallic buggy parts
  private cubeRT: THREE.WebGLCubeRenderTarget;
  private cubeCamera: THREE.CubeCamera;
  private envTimer = 0;
  private basePixelRatio = 1;
  private activePixelRatio = 1;
  private avgFrameMs = 16.6;
  private perfScale = 1.0;
  private dprCooldown = 0;

  // GPU Particle pool for the 30 Daemons
  private particleGeo: THREE.BufferGeometry;
  private particleMat: THREE.ShaderMaterial;
  private particlePoints: THREE.Points;
  private gpuBursts!: GpuBurstSystem;
  private unitOverlays!: UnitOverlays;
  private particleAlphas: Float32Array;

  // Persistent aftermath tire track instanced mesh
  private trackMesh: THREE.InstancedMesh;
  private trackGeo: THREE.PlaneGeometry;
  private trackMat: THREE.MeshBasicMaterial;

  // State & Loop
  private gameState: GameState = 'title';
  private cameraMode: CameraMode = 'chase';
  private input: InputState = { gas: 0, brake: 0, left: 0, right: 0, handbrake: 0, jump: 0 };
  private keys = new Set<string>();
  private touchInput: InputState = { gas: 0, brake: 0, left: 0, right: 0, handbrake: 0, jump: 0 };
  private lastTime = 0;
  private titleTime = 0;
  private droneTimer = 0;
  private readonly droneDuration = 9.5;
  private telemetryTimer = 0;
  private frameId = 0;
  private disposed = false;
  private lastResizeW = 0;
  private lastResizeH = 0;
  private shadowFrameCounter = 0;
  private contextLostTimer: number | null = null;
  private lastGateCount = 0;
  private lastShiftGear = '1';
  private trauma = 0;
  private upgradePulse = 0;
  private gunnerMode = false;
  private gunnerZoom: 1 | 2 | 4 | 6 = 1;
  private gunnerZoomFov = 58;
  private gunnerTrackLock = false;
  private gunnerWorldYaw = 0;
  private gunnerPitch = 0;
  private gunnerRecoilKick = 0;
  private gunnerManualFireBtn = false;
  private gunnerDragPointerId: number | null = null;
  private gunnerLastPtrX = 0;
  private gunnerLastPtrY = 0;
  private gunnerHoverLastX: number | null = null;
  private gunnerHoverLastY: number | null = null;
  private camVel = new THREE.Vector3();
  private camInit = false;

  // Camera lens splatters (0..1)
  private dustSplat = 0;
  private mudSplat = 0;
  private waterSplat = 0;
  private snowSplat = 0;

  // Dynamic daylight clock (0..24h) — starts in crisp sunlit morning desert matching previous ground/sky look
  private timeMode: TimeOfDayMode = 'auto';
  private timeHour = 10.6;
  private lightsManual: boolean | null = null;
  private lastSolarSnap = true;
  private foliageHits: FoliageKnockHit[] = [];
  private activeVehiclesBuf: VehicleState[] = [];
  private supportOrder: SupportOrder = 'free';
  private supportTargetX = 0;
  private supportTargetZ = 0;
  private escortIds = new Set<number>();
  private activeWaypoints = new Map<StationType, { visited: boolean; colorHex: string; label: string }>();
  // Super Maps (20 linked worlds) & Massive Super Car flagship
  private currentWorldId = 0;
  private superCarRig: BuggyRig | null = null;
  private superCarHalo: THREE.Mesh | null = null;
  private superCarHaloGeo: THREE.RingGeometry | null = null;
  private superCarHaloMat: THREE.MeshBasicMaterial | null = null;
  private superCarAngle = 0;
  // Elevated Bulletproof & Soundproof Healing Garage state
  private inHealingGarage = false;
  private inTerraceView = false;
  private preGarageReturn: { x: number; y: number; z: number; yaw: number } | null = null;
  private savedSfxVol = 0.85;
  private garageAudioDucked = false;
  // System 1: Thermal & Slipstream Energy Grid
  private thermalHeat = 0;
  private overdrivePct = 18;
  private slipstreamActive = false;
  // System 2: Tactical Drone Relay, Rehab Air & Super-Map Portal Resonance
  private relaySignalPct = 88;
  private rehabAirPct = 100;
  private portalChargePct = 72;
  // Layered 60 FPS Video Graphics Governor & Panoramic Super View
  private gfx: GraphicsGovernor;
  private superView = false;
  private superViewOrbit = 0;
  // Full Stop Lock: locks vehicle in place, raises glowing energy shield & boosts weapons 2x
  private fullStopLock = false;
  private fullStopShieldMesh: THREE.Mesh | null = null;
  private fullStopShieldGeo: THREE.IcosahedronGeometry | null = null;
  private fullStopShieldMat: THREE.MeshBasicMaterial | null = null;
  private garageLiftHeight = 0;
  private garageConsoleTimer = 0;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, initialSeed: number, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.gfx = new GraphicsGovernor(this.isSoftwareGl);

    const isCoarseMobile =
      window.innerWidth < 900 || Boolean(window.matchMedia?.('(pointer: coarse)').matches);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !isCoarseMobile,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    this.basePixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.15);
    this.activePixelRatio = Math.min(this.basePixelRatio, this.gfx.getSpec().targetDpr);
    this.renderer.setPixelRatio(this.activePixelRatio);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.gfx.getSpec().shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.lastResizeW = Math.max(1, container.clientWidth);
    this.lastResizeH = Math.max(1, container.clientHeight);
    this.renderer.setSize(this.lastResizeW, this.lastResizeH);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // WebGL context-lost & context-restored safety
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    // Scene & Fog (warm golden desert haze matching canyon reference)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe0ccb0);
    this.fog = new THREE.FogExp2(0xe0ccb0, 0.00125);
    this.scene.fog = this.fog;

    // Studio Environment Reflections (RoomEnvironment PMREM) on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.renderer.setRenderTarget(null);
    this.renderer.setViewport(
      0,
      0,
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight),
    );
    pmrem.dispose();

    // Camera (far plane comfortably exceeds sky dome radius from any arena edge)
    const aspect = Math.max(0.1, container.clientWidth / Math.max(1, container.clientHeight));
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.16, 9500);

    // Warm/cool 2-part outdoor lighting rig (single high-res shadow caster for crisp depth)
    this.sunLight = new THREE.DirectionalLight(0xffe6c4, 2.65);
    this.sunLight.position.set(56, 48, 58);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(isCoarseMobile ? 512 : 1024, isCoarseMobile ? 512 : 1024);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.radius = 2.0;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const d = 48;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x7ca2c8, 0x452d16, 0.42);
    this.scene.add(this.hemiLight);

    // Subtle cool steel-blue back rim light to separate ironwork/camo armor from shadows
    this.rimLight = new THREE.DirectionalLight(0x6e98cc, 0.48);
    this.rimLight.position.set(-48, 26, -54);
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);

    // Procedural Textures
    this.textures = createProceduralTextures(
      this.isSoftwareGl ? 1 : Math.min(4, this.renderer.capabilities.getMaxAnisotropy()),
    );

    // Generate Open-World Terrain, Player Buggy, 3 AI Rival Buggies, Weather & 30 Daemons
    this.matchConfig = { ...DEFAULT_MATCH_CONFIG, seed: initialSeed, terrain: { ...DEFAULT_MATCH_CONFIG.terrain } };
    this.terrain = this.buildTerrain(initialSeed);
    this.world = buildWorldMeshes(this.terrain, this.textures, !this.isSoftwareGl);
    this.scene.add(this.world.group);

    this.buggy = buildBuggyModel(
      this.textures,
      !this.isSoftwareGl,
      COMBAT_PROFILES[0].liveryNum,
      COMBAT_PROFILES[0].tracerNum,
      true,
      {
        secondaryHex: COMBAT_PROFILES[0].secondaryHex,
        accentHex: COMBAT_PROFILES[0].accentHex,
        camoPattern: COMBAT_PROFILES[0].camoPattern,
      },
    );
    this.scene.add(this.buggy.root);
    this.scene.add(this.buggy.contactShadow);

    this.vehicle = createVehicleState(this.terrain);
    placeVehicleAtSpawn(this.vehicle, this.terrain, 0);
    this.rivalStates = this.createRivalsForMode();
    this.rivalRigs = this.rivalStates.map((r) => {
      const rig = buildBuggyModel(
        this.textures,
        !this.isSoftwareGl,
        r.hexNum,
        r.tracerNum,
        false,
        {
          secondaryHex: r.secondaryHex,
          accentHex: r.accentHex,
          camoPattern: r.camoPattern,
        },
      );
      this.scene.add(rig.root);
      this.scene.add(rig.contactShadow);
      syncBuggyVisuals(rig, r.vehicle, false, false, false);
      return rig;
    });

    // Combat system: turrets, gunners, tracers with shadows, rockets, comic hyper explosions & crew ejection
    this.combat = new CombatSystem(this.scene, !this.isSoftwareGl);
    this.spawnSuperCar();

    // Glowing translucent geodesic energy shield dome for Full Stop Lock (2x weapon power)
    this.fullStopShieldGeo = new THREE.IcosahedronGeometry(3.45, 1);
    this.fullStopShieldMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.fullStopShieldMesh = new THREE.Mesh(this.fullStopShieldGeo, this.fullStopShieldMat);
    this.fullStopShieldMesh.visible = false;
    this.scene.add(this.fullStopShieldMesh);
    this.combat.registerUnits(
      this.vehicle,
      this.buggy,
      this.rivalStates.map((rs, i) => ({ vehicle: rs.vehicle, rig: this.rivalRigs[i], profileId: rs.id })),
    );
    this.combat.registerStations(this.world.stations);
    this.combat.registerCtfVisuals(this.world.ctf);
    this.combat.setGarageInfo(this.world.garage);
    setAiGarage(this.world.garage);
    this.applyDriveMode();
    this.combatCallbacks = {
      onCrater: (bounds, scorchHex) => {
        applyCraterVisuals(this.world, this.terrain, bounds, scorchHex);
      },
      onExplosion: (x, _y, z, strength, weapon) => {
        const d = Math.hypot(x - this.vehicle.posX, z - this.vehicle.posZ);
        const fall = Math.max(0, 1 - d / 110);
        if (fall > 0.05) {
          this.trauma = Math.min(1, this.trauma + strength * fall * 0.95);
        }
        if (d < 1400) this.audio.playExplosion(strength, weapon, this.soundSpot(x, z));
      },
      onGunshot: (isPlayer, _dist, tier, x, z) => {
        this.audio.playGunshot(tier, isPlayer ? { dist: 0, pan: 0, own: true } : this.soundSpot(x, z));
        if (isPlayer && this.gunnerMode) {
          this.gunnerRecoilKick = Math.min(1, this.gunnerRecoilKick + 0.55);
        }
      },
      onHeal: (isPlayer) => {
        if (isPlayer) this.audio.playHealStation();
      },
      onUpgrade: (isPlayer) => {
        if (isPlayer) {
          this.audio.playUpgradeStation();
          this.upgradePulse = 1.0;
          this.trauma = Math.min(1, this.trauma + 0.14);
        }
      },
      onRocketLaunch: (isPlayer, _dist, x, z) => {
        this.audio.playRocketLaunch(isPlayer ? { dist: 0, pan: 0, own: true } : this.soundSpot(x, z));
      },
      onStationShot: (x, z, cls) => {
        const sp = this.soundSpot(x, z);
        if (sp.dist < 600) this.audio.playStationShot(cls, sp);
      },
      onBulletFlyby: (closeness, x, z) => {
        this.audio.playFlyby(closeness, this.soundSpot(x, z).pan);
      },
      onRicochet: (x, z) => {
        const sp = this.soundSpot(x, z);
        if (sp.dist < 60) this.audio.playRicochet(sp);
      },
      onArmorHit: (isPlayer, strength) => {
        if (isPlayer) {
          this.trauma = Math.min(1, this.trauma + strength * 0.25);
          this.audio.playArmorHit(strength);
        }
      },
      onPartBreak: (isPlayer) => {
        if (isPlayer) {
          this.trauma = Math.min(1, this.trauma + 0.45);
        }
        this.audio.playPartBreak();
      },
      onKill: () => {
        this.trauma = Math.min(1, this.trauma + 0.55);
      },
      onCapture: (owner) => {
        this.audio.playCapture(owner === 'alpha');
      },
      onSuperRocket: (isPlayer, _dist, x, z) => {
        this.audio.playSuperRocket(isPlayer ? { dist: 0, pan: 0, own: true } : this.soundSpot(x, z));
        if (isPlayer) {
          this.trauma = Math.min(1, this.trauma + 0.42);
        }
      },
      onFlagPickup: (isFriendly) => {
        this.audio.playFlagPickup(isFriendly);
      },
      onFlagScore: (isFriendly) => {
        this.audio.playFlagScore(isFriendly);
        this.trauma = Math.min(1, this.trauma + 0.35);
      },
      onFlagReset: () => {
        this.audio.playFlagReset();
      },
      onHitConfirm: (isPlayer, isCrit) => {
        if (isPlayer) {
          this.audio.playHitConfirm(isCrit);
        }
      },
      onNukeLockTick: (progress) => {
        this.audio.playNukeLockTick(progress);
      },
      onNukeArmed: () => {
        this.audio.playNukeArmed();
      },
      onNukeLaunch: () => {
        this.audio.playNukeLaunch();
        this.trauma = Math.min(1, this.trauma + 0.65);
      },
      onNukeDetonation: () => {
        this.audio.playNukeDetonation();
        this.trauma = Math.min(1, this.trauma + 1.0);
      },
    };

    // Live CubeCamera for genuine desert sky, cloud, cliff, dune & water reflections on all chrome/metallic parts
    this.cubeRT = new THREE.WebGLCubeRenderTarget(64, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.cubeCamera = new THREE.CubeCamera(0.5, 1500, this.cubeRT);
    this.scene.add(this.cubeCamera);

    this.weather = createInitialWeather('auto');
    this.daemons = createDaemonSystem(this.isSoftwareGl ? 1400 : 2200, 640);
    seedApproachTracks(this.daemons, this.terrain);

    // Particle Points ShaderMaterial for crisp rotated, sunlit size-attenuated dust/mud/water/snow plumes
    this.particleAlphas = new Float32Array(this.daemons.capacity);
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.daemons.positions, 3),
    );
    this.particleGeo.setAttribute(
      'aColor',
      new THREE.BufferAttribute(this.daemons.colors, 3),
    );
    this.particleGeo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(this.daemons.sizes, 1),
    );
    this.particleGeo.setAttribute(
      'aAlpha',
      new THREE.BufferAttribute(this.particleAlphas, 1),
    );
    this.particleGeo.setAttribute(
      'aRot',
      new THREE.BufferAttribute(this.daemons.rotations, 1),
    );
    this.particleGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2600);

    this.particleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: this.textures.particleSoft },
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uLightLevel: { value: 1.0 },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aRot;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vRot;
        void main() {
          if (aAlpha <= 0.01) {
            vAlpha = 0.0;
            vRot = 0.0;
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          vColor = aColor;
          vAlpha = aAlpha;
          vRot = aRot;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPos.z);
          gl_PointSize = clamp(aSize * 265.0 * uPixelRatio / dist, 2.0, 118.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uLightLevel;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vRot;
        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 p = gl_PointCoord - 0.5;
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 rUv = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + 0.5;
          if (rUv.x < 0.0 || rUv.x > 1.0 || rUv.y < 0.0 || rUv.y > 1.0) discard;
          vec4 tex = texture2D(uMap, rUv);
          float alpha = tex.a * vAlpha;
          if (alpha <= 0.01) discard;
          // Warm sunlit crest on upper lobe & subtle grounded shadow on bottom lobe
          float sunGrad = mix(0.84, 1.12, clamp(1.0 - gl_PointCoord.y, 0.0, 1.0));
          gl_FragColor = vec4(vColor * sunGrad * uLightLevel, alpha);
        }
      `,
    });
    this.particlePoints = new THREE.Points(this.particleGeo, this.particleMat);
    this.particlePoints.frustumCulled = false;
    this.particlePoints.renderOrder = 3;
    this.scene.add(this.particlePoints);

    // GPU-simulated burst particles for every combat effect (explosions, sparks, smoke)
    this.gpuBursts = new GpuBurstSystem(this.textures.particleSoft, this.renderer.getPixelRatio(), this.isSoftwareGl ? 2048 : 6144);
    this.gpuBursts.budgetPerFrame = this.isSoftwareGl ? 160 : 420;
    this.scene.add(this.gpuBursts.points);
    this.unitOverlays = new UnitOverlays(this.scene);
    // Every buggy can drive on the central garage deck and ramps
    setPlatformSampler((x, z, refY) => {
      const gs = garageSurfaceUnder(this.world.garage, x, z, refY);
      return gs ? { height: gs.y, nx: gs.nx, ny: gs.ny, nz: gs.nz } : null;
    });
    this.combat.setSafeZoneTest((x, y, z) => isInGarageSafeZone(this.world.garage, x, y, z));
    setCustomParticleSink((x, y, z, vx, vy, vz, r, g, b, size, life, drag, gravity, kind) =>
      this.gpuBursts.emit(x, y, z, vx, vy, vz, r, g, b, size, life, drag, gravity, kind),
    );

    // Persistent Aftermath Tire Track InstancedMesh (Daemon 21)
    this.trackGeo = new THREE.PlaneGeometry(0.6, 1.38);
    this.trackGeo.rotateX(-Math.PI / 2);
    this.trackMat = new THREE.MeshBasicMaterial({
      map: this.textures.tireTrack,
      color: 0xffffff,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.trackMesh = new THREE.InstancedMesh(
      this.trackGeo,
      this.trackMat,
      this.daemons.trackCapacity,
    );
    this.trackMesh.frustumCulled = false;
    this.trackMesh.renderOrder = 1;
    this.scene.add(this.trackMesh);
    this.syncTrackMarks();

    // Sync initial visual frame, bake real CubeCamera reflections once, and apply layered graphics tier
    syncBuggyVisuals(this.buggy, this.vehicle, false, false, false);
    this.applyGraphicsLayers();
    if (!this.isSoftwareGl) {
      this.refreshReflections();
    }
    this.updateTitleCamera();

    // Listeners
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.clearHeldInputs);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Pre-warm shaders on GPU devices only
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.world.skyMesh.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
    this.emitTelemetry();
    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private refreshReflections(): void {
    // Temporarily hide buggies so the CubeCamera captures pure sky, clouds, cliffs, dunes & water
    this.buggy.root.visible = false;
    this.buggy.contactShadow.visible = false;
    for (let i = 0; i < this.rivalRigs.length; i++) {
      this.rivalRigs[i].root.visible = false;
      this.rivalRigs[i].contactShadow.visible = false;
    }

    this.cubeCamera.position.set(
      this.vehicle.posX,
      this.vehicle.posY + 1.4,
      this.vehicle.posZ,
    );
    this.cubeCamera.update(this.renderer, this.scene);

    // ALWAYS restore default framebuffer & viewport after offscreen CubeCamera render
    this.renderer.setRenderTarget(null);
    this.renderer.setViewport(
      0,
      0,
      Math.max(1, this.container.clientWidth),
      Math.max(1, this.container.clientHeight),
    );

    this.buggy.root.visible = true;
    this.buggy.contactShadow.visible = true;
    for (let i = 0; i < this.rivalRigs.length; i++) {
      this.rivalRigs[i].root.visible = true;
      this.rivalRigs[i].contactShadow.visible = true;
    }

    applyBuggyEnvMap(this.buggy, this.cubeRT.texture);
    for (let i = 0; i < this.rivalRigs.length; i++) {
      applyBuggyEnvMap(this.rivalRigs[i], this.cubeRT.texture);
    }
  }

  public getTerrainData(): TerrainData {
    return this.terrain;
  }

  public setGameState(next: GameState): void {
    this.gameState = next;
    document.body.dataset.state = next;
    this.clearHeldInputs();
    if (next === 'paused' || next === 'title') {
      this.audio.setEnabled(false);
    }
    this.callbacks.onGameStateChange(next);
    this.emitTelemetry();
  }

  public startGame(enableAudio = true): void {
    this.droneTimer = enableAudio ? this.droneDuration : 0;
    this.camInit = false;
    this.setGameState('playing');
    if (enableAudio) this.audio.setEnabled(true);
    this.lastTime = performance.now();
  }

  public skipDrone(): void {
    if (this.droneTimer > 0) {
      this.droneTimer = 0;
      this.camInit = false;
      this.emitTelemetry();
    }
  }

  public togglePause(): void {
    if (this.gameState === 'playing') {
      this.setGameState('paused');
    } else if (this.gameState === 'paused') {
      this.setGameState('playing');
      this.audio.setEnabled(true);
      this.lastTime = performance.now();
    }
  }

  public cycleCamera(): CameraMode {
    const idx = CAMERA_ORDER.indexOf(this.cameraMode);
    this.cameraMode = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    this.emitTelemetry();
    return this.cameraMode;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.emitTelemetry();
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.weather.mode = mode;
    if (mode !== 'auto') {
      this.weather.active = mode;
      this.weather.intensity = mode === 'clear' ? 0.1 : 0.85;
    }
    this.lastSolarSnap = true;
    this.envTimer = 10; // trigger reflection refresh next frame on weather change
    this.emitTelemetry();
  }

  public setTimeMode(mode: TimeOfDayMode): void {
    this.timeMode = mode;
    if (mode === 'dawn') this.timeHour = 6.2;
    else if (mode === 'noon') this.timeHour = 12.5;
    else if (mode === 'sunset') this.timeHour = 17.9;
    else if (mode === 'night') this.timeHour = 22.8;
    this.lastSolarSnap = true;
    this.envTimer = 10;
    // Clear manual light override when jumping to daytime/night preset so defaults feel intuitive
    this.lightsManual = null;
    this.emitTelemetry();
  }

  public toggleLights(): void {
    const solar = computeSolarState(this.timeHour, this.weather.active);
    const current = this.areLightsOn(solar.nightAmount);
    this.lightsManual = !current;
    this.emitTelemetry();
  }

  private areLightsOn(nightAmount: number): boolean {
    if (this.lightsManual !== null) return this.lightsManual;
    return nightAmount > 0.3 || this.weather.active === 'rain';
  }

  public setAudioEnabled(on: boolean): void {
    this.audio.setEnabled(on);
  }

  public isAudioEnabled(): boolean {
    return this.audio.isEnabled();
  }

  public setMasterVolume(v: number): void {
    this.audio.setMasterVolume(v);
  }

  public setSfxVolume(v: number): void {
    this.audio.setSfxVolume(v);
  }

  public setDaemonActive(id: number, active: boolean): void {
    const d = this.daemons.daemons.find((item) => item.id === id);
    if (d) {
      d.active = active;
      this.emitTelemetry();
    }
  }

  public setTouchInput(key: keyof InputState, value: number): void {
    this.touchInput[key] = value;
  }

  public firePowerWeapon(): void {
    if (this.gameState !== 'playing') return;
    this.combat.triggerPlayerPowerWeapon(this.daemons, this.terrain, this.combatCallbacks);
    this.emitTelemetry();
  }

  public fireSuperRocket(): void {
    if (this.gameState !== 'playing') return;
    this.combat.triggerPlayerSuperRocket(this.daemons, this.terrain, this.combatCallbacks);
    this.emitTelemetry();
  }

  public triggerNuke(): void {
    if (this.gameState !== 'playing') return;
    const aimYaw = this.gunnerMode ? this.gunnerWorldYaw : this.vehicle.yaw;
    this.combat.triggerPlayerNukeAction(this.terrain, this.daemons, this.combatCallbacks, aimYaw);
    this.emitTelemetry();
  }

  public cycleNukeTarget(dir: 1 | -1 = 1): void {
    if (this.gameState !== 'playing') return;
    this.combat.cyclePlayerNukeTarget(this.terrain, dir);
    this.emitTelemetry();
  }

  public cancelNukeLock(): void {
    if (this.gameState !== 'playing') return;
    this.combat.cancelPlayerNukeLock();
    this.emitTelemetry();
  }

  public toggleAutoFire(): void {
    this.autoFire = !this.autoFire;
    this.emitTelemetry();
  }

  public toggleGunnerMode(): void {
    if (this.gameState !== 'playing') return;
    this.gunnerMode = !this.gunnerMode;
    this.gunnerDragPointerId = null;
    this.gunnerHoverLastX = null;
    this.gunnerHoverLastY = null;
    this.gunnerManualFireBtn = false;
    this.mouseFire = false;
    if (this.gunnerMode) {
      const playerUnit = this.combat.getUnit(0);
      this.gunnerWorldYaw = playerUnit
        ? this.vehicle.yaw + playerUnit.turretYaw
        : this.vehicle.yaw;
      this.gunnerPitch = playerUnit ? Math.max(-0.2, Math.min(0.55, playerUnit.turretPitch)) : 0.02;
      this.gunnerZoom = 1;
      this.gunnerZoomFov = 58;
      this.gunnerTrackLock = false;
      this.combat.setPlayerManualGunner(true, this.gunnerWorldYaw, this.gunnerPitch, false);
    } else {
      this.gunnerTrackLock = false;
      this.combat.setPlayerManualGunner(false, 0, 0, false);
      this.camInit = false;
    }
    this.emitTelemetry();
  }

  public cycleGunnerZoom(dir: 1 | -1 = 1): void {
    const steps: Array<1 | 2 | 4 | 6> = [1, 2, 4, 6];
    const idx = steps.indexOf(this.gunnerZoom);
    const nextIdx = (idx + dir + steps.length) % steps.length;
    this.gunnerZoom = steps[nextIdx];
    this.emitTelemetry();
  }

  public setGunnerZoom(zoom: 1 | 2 | 4 | 6): void {
    this.gunnerZoom = zoom;
    this.emitTelemetry();
  }

  public toggleGunnerTrackLock(): void {
    if (!this.gunnerMode) return;
    this.gunnerTrackLock = !this.gunnerTrackLock;
    this.combat.setPlayerManualGunner(true, this.gunnerWorldYaw, this.gunnerPitch, this.gunnerTrackLock);
    this.emitTelemetry();
  }

  public setGunnerManualFire(active: boolean): void {
    this.gunnerManualFireBtn = active;
  }

  public resetVehicle(): void {
    if (this.vehicle.inverted) {
      flipVehicleRight(this.vehicle, this.terrain);
    } else {
      placeVehicleAtSpawn(this.vehicle, this.terrain, 0);
      const u0 = this.combat.getUnit(0);
      if (u0) this.combat.resetUnitVisuals(u0);
      this.camInit = false;
    }
    this.trauma = 0;
    this.emitTelemetry();
  }

  public hardResetVehicle(): void {
    placeVehicleAtSpawn(this.vehicle, this.terrain, 0);
    const u0 = this.combat.getUnit(0);
    if (u0) this.combat.resetUnitVisuals(u0);
    this.camInit = false;
    this.trauma = 0;
    this.emitTelemetry();
  }

  public callSupport(): void {
    const units = this.combat.getUnits();
    const alphaAllies = this.rivalStates.filter((r) => r.team === 'alpha');
    const totalAlpha = alphaAllies.length;
    if (totalAlpha === 0) return;

    const uncalled = alphaAllies
      .filter((r) => {
        if (this.escortIds.has(r.id)) return false;
        const u = units.find((unit) => unit.profile.id === r.id);
        return !u || u.alive;
      })
      .sort((a, b) => {
        const da = (a.vehicle.posX - this.vehicle.posX) ** 2 + (a.vehicle.posZ - this.vehicle.posZ) ** 2;
        const db = (b.vehicle.posX - this.vehicle.posX) ** 2 + (b.vehicle.posZ - this.vehicle.posZ) ** 2;
        return da - db;
      });

    this.audio.playRadioSquelch();

    if (uncalled.length > 0) {
      const picked = uncalled[0];
      this.escortIds.add(picked.id);
      const u = units.find((unit) => unit.profile.id === picked.id);
      const callName = u ? u.profile.name : picked.name;
      this.combat.setBanner(
        `${callName.toUpperCase()} JOINING CONVOY (${this.escortIds.size}/${totalAlpha})`,
        2.5,
      );
    } else {
      // Fallback: check if any dead teammates aren't yet in escortIds
      const remaining = alphaAllies.filter((r) => !this.escortIds.has(r.id));
      if (remaining.length > 0) {
        const picked = remaining[0];
        this.escortIds.add(picked.id);
        const u = units.find((unit) => unit.profile.id === picked.id);
        const callName = u ? u.profile.name : picked.name;
        this.combat.setBanner(
          `${callName.toUpperCase()} ASSIGNED TO CONVOY (${this.escortIds.size}/${totalAlpha})`,
          2.5,
        );
      } else if (this.escortIds.size > 0) {
        this.escortIds.clear();
        this.supportOrder = 'free';
        this.combat.setCircleLockActive(false);
        this.combat.setBanner('SQUAD RELEASED — FREE AUTONOMY', 2.4);
      }
    }
    this.combat.setLinkedEscortIds(Array.from(this.escortIds));
    this.emitTelemetry();
  }

  public setSupportOrder(order: SupportOrder): void {
    this.audio.playRadioSquelch();
    if (order !== 'free' && this.supportOrder === order) {
      this.supportOrder = 'free';
      this.combat.setCircleLockActive(false);
      this.combat.setBanner('CONVOY RESUMED — TRAVELING TOGETHER', 2.2);
      this.emitTelemetry();
      return;
    }
    if (order !== 'free' && this.escortIds.size === 0) {
      const units = this.combat.getUnits();
      for (const r of this.rivalStates) {
        if (r.team !== 'alpha') continue;
        const u = units.find((unit) => unit.profile.id === r.id);
        if (!u || u.alive) this.escortIds.add(r.id);
      }
    }
    this.supportOrder = order;
    if (order === 'cover') {
      this.supportTargetX = this.vehicle.posX;
      this.supportTargetZ = this.vehicle.posZ;
      this.combat.setCircleLockActive(false);
      this.combat.setBanner('SQUAD: STAY & COVER POSITION', 2.8);
    } else if (order === 'attack') {
      const lockId = this.combat.getUnit(0)?.lockTargetId ?? null;
      const lockUnit = lockId !== null ? this.combat.getUnit(lockId) : undefined;
      const nearEnemySt = this.combat.getNearestEnemyStationSiege();
      if (lockUnit && lockUnit.alive) {
        this.supportTargetX = lockUnit.vehicle.posX;
        this.supportTargetZ = lockUnit.vehicle.posZ;
        this.combat.setBanner(`SQUAD: ATTACK ${lockUnit.profile.name.toUpperCase()}`, 2.8);
      } else if (nearEnemySt) {
        const stInfo = this.combat.getStationSnapshots().find((s) => s.name === nearEnemySt.name);
        this.supportTargetX = stInfo?.x ?? this.vehicle.posX + Math.sin(this.vehicle.yaw) * 140;
        this.supportTargetZ = stInfo?.z ?? this.vehicle.posZ + Math.cos(this.vehicle.yaw) * 140;
        this.combat.setBanner(`SQUAD: SIEGE ${nearEnemySt.name.toUpperCase()} SUPERSTRUCTURE!`, 3.2);
      } else {
        this.supportTargetX = this.vehicle.posX + Math.sin(this.vehicle.yaw) * 140;
        this.supportTargetZ = this.vehicle.posZ + Math.cos(this.vehicle.yaw) * 140;
        this.combat.setBanner('SQUAD: ATTACK FORWARD POSITION', 2.8);
      }
      this.combat.setCircleLockActive(false);
    } else if (order === 'circle') {
      this.combat.setCircleLockActive(true);
      this.combat.setBanner('CIRCLE LOCK ACTIVE — MAX AIM & DEFENSE ONLINE', 3.4);
    } else {
      this.combat.setCircleLockActive(false);
    }
    this.combat.setLinkedEscortIds(Array.from(this.escortIds));
    this.emitTelemetry();
  }

  public toggleStationWaypoint(type: StationType, colorHex: string, label: string): void {
    if (this.activeWaypoints.has(type)) {
      this.activeWaypoints.delete(type);
      this.combat.setBanner(`MARKER OFF · ${label}`, 1.8);
    } else {
      if (this.activeWaypoints.size >= 6) {
        const oldest = this.activeWaypoints.keys().next().value;
        if (oldest !== undefined) this.activeWaypoints.delete(oldest);
      }
      this.activeWaypoints.set(type, { visited: false, colorHex, label });
      this.combat.setBanner(`MARKER PINNED · ${label}`, 2.2);
    }
    this.updateWaypointBeacons(0);
    this.emitTelemetry();
  }

  public rematch(): void {
    this.supportOrder = 'free';
    this.escortIds.clear();
    this.activeWaypoints.clear();
    this.combat.setCircleLockActive(false);
    this.combat.resetMatch((u) => {
      placeVehicleAtSpawn(u.vehicle, this.terrain, u.profile.id);
    });
    this.updateWaypointBeacons(0);
    this.droneTimer = this.droneDuration;
    this.camInit = false;
    this.trauma = 0;
    this.emitTelemetry();
  }

  private spawnSuperCar(): void {
    if (this.superCarRig) {
      this.scene.remove(this.superCarRig.root);
      this.scene.remove(this.superCarRig.contactShadow);
      this.superCarRig.dispose();
      this.superCarRig = null;
    }
    if (this.superCarHalo) {
      this.scene.remove(this.superCarHalo);
      this.superCarHalo = null;
    }
    this.superCarHaloGeo?.dispose();
    this.superCarHaloMat?.dispose();
    this.superCarHaloGeo = null;
    this.superCarHaloMat = null;

    const world = getWorldById(this.currentWorldId);
    const sc = world.superCar;
    const liveryNum = parseInt(sc.liveryHex.replace('#', ''), 16) || 0x16161a;
    const tracerNum = parseInt(sc.tracerHex.replace('#', ''), 16) || 0xff942e;
    const secondaryNum = parseInt(sc.secondaryHex.replace('#', ''), 16) || 0xf5f5f7;
    const accentNum = parseInt(sc.accentHex.replace('#', ''), 16) || 0xff7a18;
    const rig = buildBuggyModel(
      this.textures,
      !this.isSoftwareGl,
      liveryNum,
      tracerNum,
      false,
      {
        secondaryHex: secondaryNum,
        accentHex: accentNum,
        camoPattern: 2,
      },
    );
    rig.root.scale.setScalar(sc.scale);
    rig.contactShadow.scale.setScalar(sc.scale * 1.15);
    this.scene.add(rig.root);
    this.scene.add(rig.contactShadow);
    this.superCarRig = rig;

    const haloGeo = new THREE.RingGeometry(4.8 * sc.scale * 0.55, 5.8 * sc.scale * 0.55, 36);
    const haloMat = new THREE.MeshBasicMaterial({
      color: sc.accentHex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = -Math.PI * 0.5;
    this.scene.add(halo);
    this.superCarHaloGeo = haloGeo;
    this.superCarHaloMat = haloMat;
    this.superCarHalo = halo;
  }

  public warpToWorld(worldId: number): void {
    const world = getWorldById(worldId);
    this.currentWorldId = world.id;
    this.portalChargePct = 100;
    this.setWeatherMode(world.weatherMode);
    this.setTimeMode(world.timeMode);
    this.regenerateTerrain(world.seed);
    this.combat.setBanner(
      `${world.code} · ${world.name.toUpperCase()} — ${world.superCar.name} [${world.superCar.weaponName}]`,
      4.5,
    );
    this.emitTelemetry();
  }

  public warpToGarage(): void {
    const g = this.world.garage;
    if (!this.inHealingGarage) {
      this.preGarageReturn = {
        x: this.vehicle.posX,
        y: this.vehicle.posY,
        z: this.vehicle.posZ,
        yaw: this.vehicle.yaw,
      };
    }
    // Place the player right onto the Hero Center Hydraulic Service Lift facing the panoramic battlefield overlook
    const pavCenterZ = g.z - 12;
    const tx = g.x;
    const tz = pavCenterZ + 12;
    this.vehicle.posX = tx;
    this.vehicle.posY = g.deckY + 0.95;
    this.vehicle.posZ = tz;
    this.vehicle.velX = 0;
    this.vehicle.velY = 0;
    this.vehicle.velZ = 0;
    this.vehicle.pitchVel = 0;
    this.vehicle.rollVel = 0;
    this.vehicle.pitch = 0;
    this.vehicle.roll = 0;
    this.vehicle.rollDeg = 0;
    this.vehicle.inverted = false;
    this.vehicle.airborne = false;
    this.vehicle.speedAbs = 0;
    this.vehicle.yaw = 0; // Face South through the open glass pavilion toward the battlefield & diagnostic consoles!
    this.inHealingGarage = true;
    this.inTerraceView = true;
    this.garageConsoleTimer = 0; // Immediately refresh the 4 live computer screens!
    this.camInit = false;
    this.combat.setPlayerProtected(true);
    this.combat.setBanner('HEALING GARAGE · HYDRAULIC LIFT & DIAGNOSTIC COMPUTERS', 4.0);
    this.emitTelemetry();
  }

  public exitGarage(): void {
    const g = this.world.garage;
    const ret = this.preGarageReturn;
    let tx: number;
    let ty: number;
    let tz: number;
    let yaw: number;
    if (ret) {
      tx = ret.x;
      tz = ret.z;
      ty = Math.max(ret.y, sampleTerrainHeight(this.terrain, tx, tz) + 1.0);
      yaw = ret.yaw;
    } else {
      const foot = getGarageRampPoints(g, 'alpha');
      tx = foot.footX;
      tz = foot.footZ - 10;
      ty = sampleTerrainHeight(this.terrain, tx, tz) + 1.0;
      yaw = Math.PI;
    }
    this.vehicle.posX = tx;
    this.vehicle.posY = ty;
    this.vehicle.posZ = tz;
    this.vehicle.velX = 0;
    this.vehicle.velY = 0;
    this.vehicle.velZ = 0;
    this.vehicle.pitchVel = 0;
    this.vehicle.rollVel = 0;
    this.vehicle.pitch = 0;
    this.vehicle.roll = 0;
    this.vehicle.rollDeg = 0;
    this.vehicle.inverted = false;
    this.vehicle.airborne = false;
    this.vehicle.speedAbs = 0;
    this.vehicle.yaw = yaw;
    this.inHealingGarage = false;
    this.inTerraceView = false;
    this.garageLiftHeight = 0;
    this.preGarageReturn = null;
    if (this.garageAudioDucked) {
      this.audio.setSfxVolume(this.savedSfxVol);
      this.garageAudioDucked = false;
    }
    this.combat.setPlayerProtected(false);
    this.camInit = false;
    this.combat.setBanner('EXITED GARAGE — BACK TO BATTLEFIELD', 2.8);
    this.emitTelemetry();
  }

  public toggleSuperView(): void {
    this.superView = !this.superView;
    if (this.superView) {
      this.gunnerMode = false;
      this.combat.setBanner('SUPER VIEW · FULL BATTLEFIELD PANORAMA [O]', 2.8);
    } else {
      this.camInit = false;
    }
    this.emitTelemetry();
  }

  public setSuperView(enabled: boolean): void {
    if (this.superView === enabled) return;
    this.superView = enabled;
    if (enabled) this.gunnerMode = false;
    else this.camInit = false;
    this.emitTelemetry();
  }

  /** Teammate lockdown [Y]: nearby allies brace at 3x damage and systems, with group combo. */
  /** Skill the garage parking spots upgrade for the player ('auto' = weakest first). */
  public setGaragePick(pick: StationType | 'auto'): void {
    this.combat.playerGaragePick = pick;
    this.emitTelemetry();
  }

  public triggerTeamLockdown(): void {
    this.combat.triggerTeamLockdown();
    this.audio.playRadioSquelch();
    this.emitTelemetry();
  }

  public toggleFullStopLock(): void {
    this.fullStopLock = !this.fullStopLock;
    this.combat.setPlayerFullStopLock(this.fullStopLock);
    if (this.fullStopLock) {
      this.vehicle.velX = 0;
      this.vehicle.velY = 0;
      this.vehicle.velZ = 0;
      this.vehicle.speedAbs = 0;
      this.combat.setBanner('FULL STOP LOCK · SHIELDS RAISED · WEAPONS 2× [H]', 3.0);
    } else {
      this.combat.setBanner('FULL STOP RELEASED · DRIVE FREE', 1.8);
    }
    this.emitTelemetry();
  }

  public setWheelMode(mode: WheelActionMode): void {
    this.combat.setWheelMode(mode);
    if (mode === 'decode') {
      const ds = this.combat.getDecodeState();
      this.combat.setBanner(
        ds.decodingHasTarget
          ? 'WHEEL: DECODE MODE · PARK AT ANY STATION TO DECODE ENEMY GUNS'
          : 'WHEEL: DECODE MODE · NO ENEMY STATIONS (SKILLS AMASS)',
        2.8,
      );
    } else {
      this.combat.setBanner('WHEEL: SKILL MODE · AMASS STATION UPGRADES', 2.0);
    }
    this.emitTelemetry();
  }

  public setGraphicsAuto(auto: boolean): void {
    this.gfx.setAuto(auto);
    this.applyGraphicsLayers();
    this.emitTelemetry();
  }

  public setGraphicsTier(tier: number): void {
    this.gfx.setTier(tier);
    this.applyGraphicsLayers();
    this.emitTelemetry();
  }

  public setGraphicsLayer(key: GraphicsLayerKey, enabled: boolean): void {
    this.gfx.setLayer(key, enabled);
    this.applyGraphicsLayers();
    this.emitTelemetry();
  }

  private applyGraphicsLayers(): void {
    const spec = this.gfx.getSpec();
    const layers = this.gfx.layers;

    // 1. Resolution layer (dynamic DPR scaling — keeps HUD & menus crystal sharp!)
    const targetDpr = this.isSoftwareGl
      ? Math.min(0.85, spec.targetDpr)
      : Math.min(this.basePixelRatio, spec.targetDpr);
    if (Math.abs(targetDpr - this.activePixelRatio) > 0.02) {
      this.activePixelRatio = Math.round(targetDpr * 100) / 100;
      this.renderer.setPixelRatio(this.activePixelRatio);
      this.particleMat.uniforms.uPixelRatio.value = this.activePixelRatio;
    }

    // 2. Background layer (sky, water, distant foliage/props, far clip)
    const pm = this.world.propMeshes;
    this.world.skyMesh.visible = layers.background;
    this.world.waterMesh.visible = layers.background && spec.waterVisible;
    pm.grassInst.visible = layers.background && spec.grassVisible;
    pm.shrubInst.visible = layers.background && spec.shrubsVisible;
    pm.palmTrunkInst.visible = layers.background && spec.foliageFarVisible;
    pm.palmCrownInst.visible = layers.background && spec.foliageFarVisible;
    pm.cactusInst.visible = layers.background && spec.foliageFarVisible;
    pm.agaveInst.visible = layers.background && spec.foliageFarVisible;
    pm.postInst.visible = layers.background && spec.foliageFarVisible;
    pm.rockInst.visible = layers.background && spec.rocksVisible;
    pm.trunkInst.visible = layers.background && spec.rocksVisible;
    pm.canopyInst.visible = layers.background && spec.rocksVisible;
    pm.upperInst.visible = layers.background && spec.rocksVisible;
    const targetFar = this.superView ? 9500 : spec.farClip;
    if (Math.abs(this.camera.far - targetFar) > 50) {
      this.camera.far = targetFar;
      this.camera.updateProjectionMatrix();
    }

    // 3. Terrain layer
    this.world.terrainMesh.visible = layers.terrain;
    this.world.terrainMesh.receiveShadow = layers.terrain && layers.lighting && spec.shadowsEnabled;

    // 4. Explosions / VFX / Track Marks layer
    this.perfScale = layers.explosions ? spec.maxParticlesRatio : 0.05;
    this.daemons.perfScale = this.perfScale;
    this.particlePoints.visible = layers.explosions;
    this.gpuBursts.points.visible = layers.explosions;
    this.particleGeo.setDrawRange(
      0,
      Math.max(0, Math.floor(this.daemons.capacity * (layers.explosions ? spec.maxParticlesRatio : 0))),
    );
    this.trackMesh.visible = layers.explosions && spec.trackMarksEnabled;

    // 5. Lighting & Shadows layer
    const wantShadows = !this.isSoftwareGl && layers.lighting && spec.shadowsEnabled;
    if (this.renderer.shadowMap.enabled !== wantShadows) {
      this.renderer.shadowMap.enabled = wantShadows;
      this.sunLight.castShadow = wantShadows;
    }
    this.rimLight.visible = layers.lighting && spec.rimLightEnabled;

    // 6. Super Car visibility under Vehicles layer
    if (this.superCarRig) {
      this.superCarRig.root.visible = layers.vehicles && spec.superCarVisible;
      this.superCarRig.contactShadow.visible = layers.vehicles && spec.superCarVisible && spec.tier >= 2;
    }
    if (this.superCarHalo) {
      this.superCarHalo.visible = layers.vehicles && spec.superCarVisible;
    }
  }

  private isDriveMode(): boolean {
    return this.matchConfig.mode === 'drive';
  }

  private buildTerrain(seed: number): TerrainData {
    const drive = this.isDriveMode();
    // Free drive gets the full-size map with no power stations on it
    return generateTerrain(
      seed,
      196,
      worldSizeForTeamSize(drive ? MATCH_MAX_TEAM_SIZE : this.matchConfig.teamSize),
      drive ? { ...this.matchConfig.terrain, stationDensity: 'none' } : this.matchConfig.terrain,
    );
  }

  /** Battle: n vs n. Free drive: the player plus 0-3 friendly buggies and no enemies. */
  private createRivalsForMode(): AiRivalState[] {
    if (this.isDriveMode()) {
      return createAiRivals(this.terrain, 1 + clampDriveCompanions(this.matchConfig.driveCompanions), 0);
    }
    return createAiRivals(this.terrain, this.matchConfig.teamSize);
  }

  private applyDriveMode(): void {
    const drive = this.isDriveMode();
    this.combat.setDriveMode(drive);
    setAiDriveMode(drive);
    if (this.unitOverlays) this.unitOverlays.driveHidden = drive;
    this.supportOrder = 'free';
  }

  public getMatchConfig(): MatchConfig {
    return {
      ...this.matchConfig,
      terrain: { ...this.matchConfig.terrain },
    };
  }

  private readonly _sndFwd = new THREE.Vector3();
  /** Distance and left/right pan of a world point as heard from the camera. */
  private soundSpot(x: number, z: number): SoundSpot {
    const cam = this.camera.position;
    const dx = x - cam.x;
    const dz = z - cam.z;
    const d = Math.hypot(x - this.vehicle.posX, z - this.vehicle.posZ);
    this.camera.getWorldDirection(this._sndFwd);
    // camera right = forward x up
    const rx = -this._sndFwd.z;
    const rz = this._sndFwd.x;
    const rl = Math.hypot(rx, rz) || 1;
    const l = Math.hypot(dx, dz) || 1;
    return { dist: d, pan: (dx * rx + dz * rz) / (rl * l) };
  }

  /** Rebuild the world for a new mode, team size, station density and seed system. */
  public applyMatchConfig(cfg: MatchConfig): void {
    this.matchConfig = {
      mode: cfg.mode === 'drive' ? 'drive' : 'battle',
      driveCompanions: clampDriveCompanions(cfg.driveCompanions),
      teamSize: clampTeamSize(cfg.teamSize),
      seed: Math.max(1, Math.floor(cfg.seed)),
      terrain: { ...cfg.terrain },
    };
    this.regenerateTerrain(this.matchConfig.seed);
  }

  public regenerateTerrain(newSeed: number): void {
    this.supportOrder = 'free';
    this.escortIds.clear();
    this.activeWaypoints.clear();
    this.combat.setCircleLockActive(false);
    this.scene.remove(this.world.group);
    this.world.dispose();
    this.rivalRigs.forEach((rig) => {
      this.scene.remove(rig.root);
      this.scene.remove(rig.contactShadow);
      rig.dispose();
    });

    this.matchConfig.seed = newSeed;
    this.terrain = this.buildTerrain(newSeed);
    this.world = buildWorldMeshes(this.terrain, this.textures, !this.isSoftwareGl);
    this.scene.add(this.world.group);

    this.vehicle = createVehicleState(this.terrain);
    placeVehicleAtSpawn(this.vehicle, this.terrain, 0);
    this.rivalStates = this.createRivalsForMode();
    this.rivalRigs = this.rivalStates.map((r) => {
      const rig = buildBuggyModel(
        this.textures,
        !this.isSoftwareGl,
        r.hexNum,
        r.tracerNum,
        false,
        {
          secondaryHex: r.secondaryHex,
          accentHex: r.accentHex,
          camoPattern: r.camoPattern,
        },
      );
      this.scene.add(rig.root);
      this.scene.add(rig.contactShadow);
      syncBuggyVisuals(rig, r.vehicle, false, false, false);
      return rig;
    });

    this.combat.registerUnits(
      this.vehicle,
      this.buggy,
      this.rivalStates.map((rs, i) => ({ vehicle: rs.vehicle, rig: this.rivalRigs[i], profileId: rs.id })),
    );
    this.combat.registerStations(this.world.stations);
    this.combat.registerCtfVisuals(this.world.ctf);
    this.combat.setGarageInfo(this.world.garage);
    setAiGarage(this.world.garage);
    this.applyDriveMode();
    this.spawnSuperCar();

    this.daemons = createDaemonSystem(this.isSoftwareGl ? 1200 : 2000, 640);
    seedApproachTracks(this.daemons, this.terrain);
    this.lastGateCount = 0;
    this.camInit = false;
    this.dustSplat = 0;
    this.mudSplat = 0;
    this.waterSplat = 0;
    this.snowSplat = 0;
    this.lastSolarSnap = true;

    // Rebind typed arrays for GPU upload
    this.particleAlphas = new Float32Array(this.daemons.capacity);
    this.particleGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.daemons.positions, 3),
    );
    this.particleGeo.setAttribute(
      'aColor',
      new THREE.BufferAttribute(this.daemons.colors, 3),
    );
    this.particleGeo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(this.daemons.sizes, 1),
    );
    this.particleGeo.setAttribute(
      'aAlpha',
      new THREE.BufferAttribute(this.particleAlphas, 1),
    );
    this.particleGeo.setAttribute(
      'aRot',
      new THREE.BufferAttribute(this.daemons.rotations, 1),
    );

    this.syncTrackMarks();
    this.applyGraphicsLayers();
    syncBuggyVisuals(this.buggy, this.vehicle, false, false, false);
    this.refreshReflections();
    this.emitTelemetry();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.gfx.forceEmergencyDrop();
    this.applyGraphicsLayers();
    if (this.contextLostTimer !== null) {
      window.clearTimeout(this.contextLostTimer);
    }
    // Give mobile browsers a recovery window before showing the reload prompt
    this.contextLostTimer = window.setTimeout(() => {
      this.contextLostTimer = null;
      if (!this.disposed) {
        this.callbacks.onContextLost();
      }
    }, 4500);
  };

  private handleContextRestored = (): void => {
    if (this.contextLostTimer !== null) {
      window.clearTimeout(this.contextLostTimer);
      this.contextLostTimer = null;
    }
    this.lastTime = performance.now();
    this.gfx.dropToTier(1);
    this.applyGraphicsLayers();
    this.renderer.shadowMap.needsUpdate = true;
    this.envTimer = 0;
    this.callbacks.onContextRestored?.();
  };

  private handleVisibilityChange = (): void => {
    this.clearHeldInputs();
    this.lastTime = performance.now();
  };

  private clearHeldInputs = (): void => {
    this.keys.clear();
    this.mouseFire = false;
    this.touchInput.gas = 0;
    this.touchInput.brake = 0;
    this.touchInput.left = 0;
    this.touchInput.right = 0;
    this.touchInput.handbrake = 0;
    this.touchInput.jump = 0;
    this.input.gas = 0;
    this.input.brake = 0;
    this.input.left = 0;
    this.input.right = 0;
    this.input.handbrake = 0;
    this.input.jump = 0;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.gameState !== 'playing') return;
    if (this.gunnerMode) {
      if (e.button === 2) {
        this.toggleGunnerTrackLock();
        return;
      }
      this.gunnerDragPointerId = e.pointerId;
      this.gunnerLastPtrX = e.clientX;
      this.gunnerLastPtrY = e.clientY;
      if (e.pointerType === 'mouse' && e.button === 0) {
        this.mouseFire = true;
      }
      return;
    }
    if (e.button === 2) {
      this.firePowerWeapon();
    } else if (e.button === 0) {
      this.mouseFire = true;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.gameState !== 'playing' || !this.gunnerMode) return;
    let dx = 0;
    let dy = 0;
    if (this.gunnerDragPointerId === e.pointerId) {
      dx = e.clientX - this.gunnerLastPtrX;
      dy = e.clientY - this.gunnerLastPtrY;
      this.gunnerLastPtrX = e.clientX;
      this.gunnerLastPtrY = e.clientY;
    } else if (e.pointerType === 'mouse' && e.target === this.renderer.domElement) {
      if (this.gunnerHoverLastX !== null && this.gunnerHoverLastY !== null) {
        dx = e.clientX - this.gunnerHoverLastX;
        dy = e.clientY - this.gunnerHoverLastY;
      }
      this.gunnerHoverLastX = e.clientX;
      this.gunnerHoverLastY = e.clientY;
    } else {
      return;
    }
    if (Math.abs(dx) > 120 || Math.abs(dy) > 120) return;
    if (dx === 0 && dy === 0) return;

    const sens = 0.0042 / Math.sqrt(this.gunnerZoom);
    // Moving mouse gently overrides track-lock nudge so player retains crisp manual feel
    this.gunnerWorldYaw -= dx * sens;
    this.gunnerPitch = Math.max(-0.22, Math.min(0.66, this.gunnerPitch - dy * sens));
    if (this.gunnerTrackLock && Math.hypot(dx, dy) > 18) {
      this.gunnerTrackLock = false;
    }
    this.combat.setPlayerManualGunner(true, this.gunnerWorldYaw, this.gunnerPitch, this.gunnerTrackLock);
  };

  private handlePointerUp = (): void => {
    this.mouseFire = false;
    this.gunnerDragPointerId = null;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.gameState !== 'playing' || !this.gunnerMode) return;
    e.preventDefault();
    const steps: Array<1 | 2 | 4 | 6> = [1, 2, 4, 6];
    const idx = steps.indexOf(this.gunnerZoom);
    if (e.deltaY < 0 && idx < steps.length - 1) {
      this.gunnerZoom = steps[idx + 1];
      this.emitTelemetry();
    } else if (e.deltaY > 0 && idx > 0) {
      this.gunnerZoom = steps[idx - 1];
      this.emitTelemetry();
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (this.gameState === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (this.gameState === 'playing' && this.droneTimer > 0 && !e.repeat) {
      if (code === 'Space' || code === 'Enter') {
        this.skipDrone();
        return;
      }
    }

    if (!e.repeat) {
      if (code === 'KeyP' || code === 'Escape') {
        this.togglePause();
        return;
      }
      if (code === 'KeyC') {
        this.cycleCamera();
        return;
      }
      if (code === 'KeyL') {
        this.toggleLights();
        return;
      }
      if (code === 'KeyR') {
        this.resetVehicle();
        return;
      }
      if (code === 'KeyM') {
        this.audio.setEnabled(!this.audio.isEnabled());
        return;
      }
      if (code === 'KeyE' || code === 'KeyQ' || code === 'ShiftLeft' || code === 'ShiftRight') {
        this.firePowerWeapon();
        return;
      }
      if (code === 'KeyB' || code === 'KeyX') {
        this.fireSuperRocket();
        return;
      }
      if (code === 'KeyN') {
        this.triggerNuke();
        return;
      }
      if (code === 'KeyK') {
        this.cycleNukeTarget(1);
        return;
      }
      if (code === 'KeyG') {
        this.toggleAutoFire();
        return;
      }
      if (code === 'KeyV') {
        this.toggleGunnerMode();
        return;
      }
      if (code === 'KeyO') {
        this.toggleSuperView();
        return;
      }
      if (code === 'KeyH') {
        this.toggleFullStopLock();
        return;
      }
      if (code === 'KeyY') {
        this.triggerTeamLockdown();
        return;
      }
      if (code === 'KeyZ' && this.gunnerMode) {
        this.cycleGunnerZoom(1);
        return;
      }
      if (code === 'KeyT' && this.gunnerMode) {
        this.toggleGunnerTrackLock();
        return;
      }
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (Math.abs(w - this.lastResizeW) <= 2 && Math.abs(h - this.lastResizeH) <= 2) return;
    this.lastResizeW = w;
    this.lastResizeH = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.particleMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    this.gpuBursts?.setPixelRatio(this.renderer.getPixelRatio());
  }

  private mergeInputs(): void {
    this.input.gas =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : this.touchInput.gas;
    this.input.brake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : this.touchInput.brake;
    this.input.left =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : this.touchInput.left;
    this.input.right =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : this.touchInput.right;
    this.input.handbrake = this.keys.has('Space') ? 1 : this.touchInput.handbrake;
    this.input.jump = this.keys.has('KeyJ') ? 1 : (this.touchInput.jump ?? 0);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) ?? null;
      gl.flush?.();
      let polls = 0;
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        polls++;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED && polls < 24) {
          this.frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 8);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    try {
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.004, rawDt));

    // Real-time Layered 60 FPS Video Graphics Governor: auto-scales background, terrain,
    // vehicles, explosions, lighting & resolution while keeping HUD/menus razor sharp.
    if (this.gameState === 'playing' && rawDt < 0.25) {
      const changed = this.gfx.step(rawDt, true);
      if (changed) {
        this.applyGraphicsLayers();
      }
      this.daemons.perfScale = this.gfx.layers.explosions ? this.gfx.getSpec().maxParticlesRatio : 0.05;
    }

    const solarNow = computeSolarState(this.timeHour, this.weather.active);
    const lightsNow = this.areLightsOn(solarNow.nightAmount);

    if (this.gameState === 'title') {
      this.titleTime += dt;
      stepWeather(this.weather, dt);
      // Gentle living world preview: AI rivals cruise canyon vista while player sits poised
      stepDaemonSystem(this.daemons, this.vehicle, this.weather, dt);
      syncBuggyVisuals(
        this.buggy,
        this.vehicle,
        false,
        this.weather.active === 'rain',
        false,
        lightsNow,
        solarNow.nightAmount,
      );
      for (let i = 0; i < this.rivalStates.length; i++) {
        syncBuggyVisuals(
          this.rivalRigs[i],
          this.rivalStates[i].vehicle,
          false,
          this.weather.active === 'rain',
          false,
          lightsNow,
          solarNow.nightAmount,
        );
      }
      this.syncParticlesAndAtmosphere(dt);
      this.updateTitleCamera();
    } else if (this.gameState === 'playing') {
      this.mergeInputs();

      if (this.timeMode === 'auto') {
        this.timeHour = (this.timeHour + dt * 0.14) % 24;
      }
      const solar = computeSolarState(this.timeHour, this.weather.active);
      const lightsOn = this.areLightsOn(solar.nightAmount);

      stepWeather(this.weather, dt);

      if (this.droneTimer > 0) {
        this.droneTimer = Math.max(0, this.droneTimer - dt);
        stepDaemonSystem(this.daemons, this.vehicle, this.weather, dt);
        syncBuggyVisuals(
          this.buggy,
          this.vehicle,
          false,
          this.weather.active === 'rain',
          false,
          lightsOn,
          solar.nightAmount,
        );
        for (let i = 0; i < this.rivalStates.length; i++) {
          syncBuggyVisuals(
            this.rivalRigs[i],
            this.rivalStates[i].vehicle,
            false,
            this.weather.active === 'rain',
            false,
            lightsOn,
            solar.nightAmount,
          );
        }
        this.syncParticlesAndAtmosphere(dt);
        this.updateDroneCamera();
        this.audio.update(0.18, 0, 0, this.vehicle.dominantSurface, true, 0);
        if (this.droneTimer === 0) {
          this.camInit = false;
          this.emitTelemetry();
        } else {
          this.telemetryTimer += dt;
          if (this.telemetryTimer >= 0.1) {
            this.telemetryTimer = 0;
            this.emitTelemetry();
          }
        }
        this.world.lockPathLine.visible = false;
        this.world.lockLaserBeam.visible = false;
        this.world.lockLaserCore.visible = false;
        this.world.skyMesh.position.copy(this.camera.position);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      const prevImpact = this.vehicle.landingImpact;
      const playerUnit = this.combat.getUnit(0);
      const playerAlive = playerUnit?.alive !== false;
      const playerDriverOut = this.combat.isDriverOut(0);
      const playerRollingOver = (playerUnit?.rolloverRecoveryTimer ?? 0) > 0;

      // Full Stop Lock holds vehicle dead still with raised shields & 2x weapon output
      const effectiveInput: InputState =
        !playerAlive || playerDriverOut || this.fullStopLock
          ? { gas: 0, brake: 1.0, left: 0, right: 0, handbrake: 1.0, jump: 0 }
          : playerRollingOver
            ? { gas: 0, brake: 0.2, left: 0, right: 0, handbrake: 0, jump: 0 }
            : this.input;
      const prevVelY = this.vehicle.velY;
      if (playerAlive && !this.fullStopLock) {
        stepVehiclePhysics(this.vehicle, this.terrain, this.weather, effectiveInput, dt);
        const jumpLv = playerUnit?.jumpLevel ?? 0;
        if (jumpLv > 0 && (this.vehicle.velY - prevVelY) > 7.5 && (effectiveInput.jump ?? 0) > 0.5) {
          const bursts = 8 + jumpLv * 2;
          for (let b = 0; b < bursts; b++) {
            emitCustomParticle(
              this.daemons,
              this.vehicle.posX + (Math.random() - 0.5) * 1.4,
              this.vehicle.posY - 0.25,
              this.vehicle.posZ + (Math.random() - 0.5) * 1.6,
              (Math.random() - 0.5) * 4.5 + this.vehicle.velX * 0.25,
              -4.5 - Math.random() * 6.5,
              (Math.random() - 0.5) * 4.5 + this.vehicle.velZ * 0.25,
              0.22,
              0.82,
              1.0,
              0.55 + Math.random() * 0.45,
              0.32 + Math.random() * 0.28,
              1.9,
              -1.2,
              5,
            );
          }
        }
      }

      // === CENTRAL GARAGE: deck and both ramps are driven on through the physics platform hook ===
      const gInfo = this.world.garage;
      const gSurf = garageSurfaceUnder(gInfo, this.vehicle.posX, this.vehicle.posZ, this.vehicle.posY);
      if (gSurf?.zone === 'deck') {
        // Glass balustrades along the East and West edges
        const halfW = gInfo.width * 0.5 - 2.2;
        if (Math.abs(this.vehicle.posX - gInfo.x) > halfW) {
          const sgn = Math.sign(this.vehicle.posX - gInfo.x);
          this.vehicle.posX = gInfo.x + sgn * halfW;
          if (this.vehicle.velX * sgn > 0) this.vehicle.velX *= -0.22;
        }
      }
      const nowInGarage = gSurf?.zone === 'deck';
      this.inHealingGarage = nowInGarage;
      this.inTerraceView =
        nowInGarage && this.vehicle.posZ >= gInfo.terraceStartZ - 1.5;

      this.combat.setPlayerProtected(gSurf !== null);

      // Soundproof calm inside Healing Garage + rapid full HP & 20-part rehab
      if (nowInGarage) {
        if (!this.garageAudioDucked) {
          this.savedSfxVol = this.audio.getSfxVolume();
          this.garageAudioDucked = true;
          this.audio.setSfxVolume(Math.min(0.08, this.savedSfxVol * 0.1));
        }
        if (playerUnit && playerUnit.alive) {
          playerUnit.hp = Math.min(playerUnit.maxHp, playerUnit.hp + 95 * dt);
          playerUnit.parts.hull = Math.min(100, playerUnit.parts.hull + 45 * dt);
          playerUnit.parts.hood = Math.min(100, playerUnit.parts.hood + 45 * dt);
          playerUnit.parts.turret = Math.min(100, playerUnit.parts.turret + 45 * dt);
          playerUnit.parts.engine = Math.min(100, playerUnit.parts.engine + 45 * dt);
          playerUnit.parts.leftSide = Math.min(100, playerUnit.parts.leftSide + 45 * dt);
          playerUnit.parts.rightSide = Math.min(100, playerUnit.parts.rightSide + 45 * dt);
          playerUnit.parts.wheels = Math.min(100, playerUnit.parts.wheels + 45 * dt);
          const dParts = playerUnit.parts.detailed;
          (Object.keys(dParts) as Array<keyof typeof dParts>).forEach((k) => {
            dParts[k] = Math.min(100, dParts[k] + 50 * dt);
          });
        }
      } else if (this.garageAudioDucked) {
        this.garageAudioDucked = false;
        this.audio.setSfxVolume(this.savedSfxVol);
      }

      // === SYSTEM 1: THERMAL & SLIPSTREAM ENERGY GRID ===
      let drafting = false;
      if (this.vehicle.speedAbs > 11 && !nowInGarage) {
        const fwdX = Math.sin(this.vehicle.yaw);
        const fwdZ = Math.cos(this.vehicle.yaw);
        for (let r = 0; r < this.rivalStates.length; r++) {
          const rs = this.rivalStates[r];
          const dx = rs.vehicle.posX - this.vehicle.posX;
          const dz = rs.vehicle.posZ - this.vehicle.posZ;
          const dist = Math.hypot(dx, dz);
          if (dist > 6 && dist < 34) {
            const dot = (dx * fwdX + dz * fwdZ) / dist;
            if (dot > 0.78) {
              drafting = true;
              break;
            }
          }
        }
      }
      this.slipstreamActive = drafting;
      if (drafting) {
        this.vehicle.velX += Math.sin(this.vehicle.yaw) * 4.2 * dt;
        this.vehicle.velZ += Math.cos(this.vehicle.yaw) * 4.2 * dt;
      }
      const heatGain =
        nowInGarage
          ? -38
          : (this.input.gas > 0.5 ? 6.5 : -7.5) +
            (drafting ? -8.5 : 0) +
            (this.weather.active === 'snow' || this.weather.active === 'rain' ? -3.5 : 0);
      this.thermalHeat = Math.max(0, Math.min(100, this.thermalHeat + heatGain * dt));
      const odGain = nowInGarage ? 24 : drafting ? 18 : this.vehicle.speedAbs > 22 ? 4.5 : -2.5;
      this.overdrivePct = Math.max(0, Math.min(100, this.overdrivePct + odGain * dt));

      // === SYSTEM 2: TACTICAL DRONE RELAY, REHAB AIR & PORTAL RESONANCE ===
      const distToGarage = Math.hypot(this.vehicle.posX - gInfo.x, this.vehicle.posZ - gInfo.z);
      this.relaySignalPct = Math.round(
        Math.max(42, Math.min(100, 100 - distToGarage * 0.032 + (nowInGarage ? 18 : 0))),
      );
      this.rehabAirPct = Math.max(
        40,
        Math.min(100, this.rehabAirPct + (nowInGarage ? 32 : -1.5) * dt),
      );
      this.portalChargePct = Math.max(
        18,
        Math.min(100, this.portalChargePct + (nowInGarage ? 14 : 3.2) * dt),
      );

      // Push live System 1 & System 2 readings into the 50-daemon orchestrator
      this.daemons.thermalHeat = this.thermalHeat;
      this.daemons.overdrivePct = this.overdrivePct;
      this.daemons.slipstreamActive = this.slipstreamActive;
      this.daemons.relaySignalPct = this.relaySignalPct;
      this.daemons.rehabAirPct = this.rehabAirPct;
      this.daemons.portalChargePct = this.portalChargePct;
      this.daemons.inGarage = this.inHealingGarage;
      this.daemons.garageX = gInfo.x;
      this.daemons.garageY = gInfo.deckY + 1.2;
      this.daemons.garageZ = gInfo.z;

      // Patrol active world's Massive Super Car around a sweeping scenic center circuit
      if (this.superCarRig && this.superCarHalo) {
        const scWorld = getWorldById(this.currentWorldId);
        this.superCarAngle += dt * 0.14 * scWorld.superCar.speedMult;
        const scR = 128;
        const scX = Math.cos(this.superCarAngle) * scR;
        const scZ = Math.sin(this.superCarAngle) * scR;
        const scY = sampleTerrainHeight(this.terrain, scX, scZ) + 0.9 * scWorld.superCar.scale * 0.55;
        const scYaw = -this.superCarAngle;
        this.superCarRig.root.position.set(scX, scY, scZ);
        this.superCarRig.root.rotation.set(0, scYaw, 0);
        this.superCarRig.contactShadow.position.set(scX, scY - 0.65 * scWorld.superCar.scale * 0.5, scZ);
        this.superCarRig.contactShadow.rotation.y = scYaw;
        this.superCarHalo.position.set(scX, scY - 0.5 * scWorld.superCar.scale * 0.45, scZ);
        this.superCarHalo.rotation.z += dt * 0.9;
        if (this.superCarHaloMat) {
          this.superCarHaloMat.opacity = 0.42 + Math.sin(this.titleTime * 3.5 + this.superCarAngle * 4) * 0.25;
        }
      }

      const units = this.combat.getUnits();
      const supportDirective: SupportDirective = {
        order: this.supportOrder,
        targetX: this.supportTargetX,
        targetZ: this.supportTargetZ,
        playerX: this.vehicle.posX,
        playerZ: this.vehicle.posZ,
        playerYaw: this.vehicle.yaw,
        playerSpeed: this.vehicle.speedAbs,
        escortIds: Array.from(this.escortIds),
      };
      stepAiRivals(
        this.rivalStates,
        this.terrain,
        this.weather,
        dt,
        units,
        this.combat.getStationSnapshots(),
        this.combat.getCtfSnapshot(this.terrain),
        supportDirective,
        { scores: this.combat.teamScores, momentum: this.combat.teamMomentum },
      );
      this.updateWaypointBeacons(dt);
      const rivalImpact = resolveBuggyCollisions(this.vehicle, this.rivalStates, units);
      if (rivalImpact > 0.16) {
        this.trauma = Math.min(1, this.trauma + rivalImpact * 0.65);
        this.audio.playImpact(rivalImpact);
      }

      // Knock down trees, palms, cacti, shrubs, agaves & grass clumps on contact
      this.activeVehiclesBuf.length = 0;
      if (playerAlive) this.activeVehiclesBuf.push(this.vehicle);
      for (let i = 0; i < this.rivalStates.length; i++) {
        if (units[i + 1]?.alive !== false) {
          this.activeVehiclesBuf.push(this.rivalStates[i].vehicle);
        }
      }
      this.combat.setCameraFrustum(this.camera);
      this.foliageHits.length = 0;
      knockDownFoliage(this.world, this.terrain, this.activeVehiclesBuf, dt, this.foliageHits);
      for (let i = 0; i < this.foliageHits.length; i++) {
        const hit = this.foliageHits[i];
        if (!this.combat.isPointVisible(hit.x, hit.y + 0.5, hit.z, 6)) continue;
        const count = hit.isWood ? 8 : 5;
        for (let k = 0; k < count; k++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 2.0 + Math.random() * (hit.isWood ? 6.5 : 4.2);
          emitCustomParticle(
            this.daemons,
            hit.x + (Math.random() - 0.5) * 0.6,
            hit.y + Math.random() * (hit.isWood ? 1.1 : 0.35),
            hit.z + (Math.random() - 0.5) * 0.6,
            Math.cos(ang) * spd,
            (hit.isWood ? 3.2 : 2.1) + Math.random() * 3.8,
            Math.sin(ang) * spd,
            hit.isWood ? 0.44 + Math.random() * 0.14 : 0.24 + Math.random() * 0.12,
            hit.isWood ? 0.28 + Math.random() * 0.1 : 0.46 + Math.random() * 0.16,
            hit.isWood ? 0.14 : 0.16,
            hit.isWood ? 0.28 + Math.random() * 0.22 : 0.24 + Math.random() * 0.2,
            0.55 + Math.random() * 0.55,
            1.4,
            9.5,
            hit.isWood ? 1 : 0,
          );
        }
      }

      // Rare extreme rollover crew ejection (90% reduced!)
      if (playerUnit && playerUnit.alive && this.vehicle.landingImpact > 0.94 && this.vehicle.inverted) {
        this.combat.maybeEjectCrew(playerUnit, this.vehicle.landingImpact, this.vehicle.posX, this.vehicle.posZ);
      }

      // Step Combat System: turrets, gunners, tracers + shadows, rockets, comic hyper explosions & crew run-back!
      const manualFire = this.mouseFire || this.gunnerManualFireBtn || this.keys.has('KeyF');
      if (this.gunnerMode) {
        this.combat.setPlayerManualGunner(true, this.gunnerWorldYaw, this.gunnerPitch, this.gunnerTrackLock);
      }
      this.combat.step(
        this.terrain,
        this.daemons,
        dt,
        this.autoFire,
        manualFire,
        this.combatCallbacks,
        (respawnedUnit) => {
          placeVehicleAtSpawn(respawnedUnit.vehicle, this.terrain, respawnedUnit.profile.id);
          if (respawnedUnit.profile.id === 0) {
            this.camInit = false;
          }
        },
      );
      if (this.gunnerMode) {
        const synced = this.combat.getManualGunnerAngles();
        this.gunnerWorldYaw = synced.worldYaw;
        this.gunnerPitch = synced.pitch;
      }

      if (this.vehicle.landingImpact > 0.25 && this.vehicle.landingImpact > prevImpact) {
        this.trauma = Math.min(1, this.trauma + this.vehicle.landingImpact * 0.72);
        this.audio.playImpact(this.vehicle.landingImpact);
      }
      if (this.vehicle.rockHit > 0.28) {
        this.trauma = Math.min(1, this.trauma + this.vehicle.rockHit * 0.24);
      }
      if (this.vehicle.gates > this.lastGateCount) {
        this.lastGateCount = this.vehicle.gates;
        this.audio.playGate();
      }
      if (this.vehicle.gear !== this.lastShiftGear) {
        this.lastShiftGear = this.vehicle.gear;
        this.audio.playShift();
      }

      // Update realistic camera lens dust, mud, water & snow splatters from player tires + weather + AI rivals
      let rivalDust = 0;
      let rivalMud = 0;
      let rivalWater = 0;
      let rivalSnow = 0;
      for (let i = 0; i < this.rivalStates.length; i++) {
        const rv = this.rivalStates[i].vehicle;
        const d = Math.hypot(rv.posX - this.vehicle.posX, rv.posZ - this.vehicle.posZ);
        if (d < 20 && rv.speedAbs > 5) {
          const prox = (1 - d / 20) * 0.78;
          rivalDust = Math.max(rivalDust, rv.dustKick * prox);
          rivalMud = Math.max(rivalMud, rv.mudKick * prox);
          rivalWater = Math.max(rivalWater, rv.waterKick * prox);
          rivalSnow = Math.max(rivalSnow, rv.snowKick * prox);
        }
        const rvVisible = this.combat.isPointVisible(rv.posX, rv.posY + 1, rv.posZ, 12);
        if (rvVisible && d < 110) {
          emitRivalSpray(this.daemons, rv, this.weather, dt);
          if (units[i + 1]?.alive !== false) {
            emitRivalTracks(this.daemons, i + 1, rv);
          }
        }
        if (units[i + 1]?.alive !== false) {
          const rig = this.rivalRigs[i];
          syncBuggyVisuals(
            rig,
            rv,
            this.rivalStates[i].braking,
            this.weather.active === 'rain',
            false,
            lightsOn,
            solar.nightAmount,
          );
          const showRivalFx = rvVisible && d <= 155;
          rig.contactShadow.visible = showRivalFx;
          if (!showRivalFx) {
            for (let b = 0; b < rig.headlightBeams.length; b++) {
              rig.headlightBeams[b].visible = false;
            }
          }
        }
      }
      const targetDust = Math.min(
        1,
        Math.max(this.vehicle.dustKick, rivalDust, this.weather.active === 'dust' ? 0.55 : 0),
      );
      const targetMud = Math.min(1, Math.max(this.vehicle.mudKick, rivalMud));
      const targetWater = Math.min(
        1,
        Math.max(this.vehicle.waterKick, rivalWater, this.weather.active === 'rain' ? 0.5 : 0),
      );
      const targetSnow = Math.min(
        1,
        Math.max(this.vehicle.snowKick, rivalSnow, this.weather.active === 'snow' ? 0.52 : 0),
      );

      this.dustSplat = targetDust > this.dustSplat
        ? Math.min(1, this.dustSplat + targetDust * dt * 2.0)
        : Math.max(0, this.dustSplat - dt * 0.24);
      this.mudSplat = targetMud > this.mudSplat
        ? Math.min(1, this.mudSplat + targetMud * dt * 2.4)
        : Math.max(0, this.mudSplat - dt * 0.16);
      this.waterSplat = targetWater > this.waterSplat
        ? Math.min(1, this.waterSplat + targetWater * dt * 3.0)
        : Math.max(0, this.waterSplat - dt * 0.28);
      this.snowSplat = targetSnow > this.snowSplat
        ? Math.min(1, this.snowSplat + targetSnow * dt * 2.6)
        : Math.max(0, this.snowSplat - dt * 0.2);

      stepDaemonSystem(this.daemons, this.vehicle, this.weather, dt);
      const pDriverInside = !this.combat.isDriverOut(0);
      if (playerUnit?.alive !== false) {
        syncBuggyVisuals(
          this.buggy,
          this.vehicle,
          this.input.brake > 0.1 || this.input.handbrake > 0.1,
          this.weather.active === 'rain',
          this.cameraMode === 'cockpit' || !pDriverInside,
          lightsOn,
          solar.nightAmount,
        );
      }
      // Smoothly lift car visually onto hydraulic service bay lifts + animate scissor arms, scan ring & 4 live computer screens!
      let overServiceLift = false;
      let activeLiftHeight = 0;
      for (const lift of this.world.garageVisuals.lifts) {
        const dist = Math.hypot(this.vehicle.posX - lift.baseX, this.vehicle.posZ - lift.baseZ);
        const carOnThisLift = this.inHealingGarage && this.vehicle.speedAbs < 5.5 && dist < 8.5;
        const desiredH = carOnThisLift ? 1.85 : lift.isHero ? 0.28 : 1.55;
        lift.currentHeight += (desiredH - lift.currentHeight) * Math.min(1, dt * 3.6);
        lift.runwayGroup.position.y = lift.currentHeight;
        if (carOnThisLift) {
          overServiceLift = true;
          activeLiftHeight = Math.max(activeLiftHeight, lift.currentHeight);
        }

        // Extend/retract hydraulic X-scissor arms & center chrome pistons to match lift height!
        const liftNorm = Math.max(0.18, lift.currentHeight / 1.85);
        for (let aIdx = 0; aIdx < lift.scissorArms.length; aIdx++) {
          const arm = lift.scissorArms[aIdx];
          const isRam = aIdx % 3 === 2;
          arm.position.y = lift.currentHeight * 0.5 + 0.08;
          if (isRam) {
            arm.scale.y = Math.max(0.25, lift.currentHeight);
          } else {
            const sign = aIdx % 3 === 0 ? -1 : 1;
            arm.rotation.x = sign * (1.25 - liftNorm * 0.68);
          }
        }

        // Sweep holographic diagnostic scan ring up & down during active servicing!
        const tScan = performance.now() * 0.0022 + (lift.isHero ? 0 : 1.6);
        lift.scanRing.position.y = carOnThisLift
          ? lift.currentHeight + 0.8 + (0.5 + 0.5 * Math.sin(tScan)) * 2.2
          : lift.currentHeight + 1.3;
        lift.scanRing.rotation.z = tScan * 0.5;
      }

      const targetLift = overServiceLift ? Math.max(0, activeLiftHeight - 0.15) : 0;
      this.garageLiftHeight += (targetLift - this.garageLiftHeight) * Math.min(1, dt * 4.5);
      if (this.garageLiftHeight > 0.02) {
        this.buggy.root.position.y += this.garageLiftHeight;
      }

      // Redraw 4 live diagnostic computer console screens around the Hero Center Lift (~5 Hz while inside garage)
      if (this.inHealingGarage) {
        this.garageConsoleTimer -= dt;
        if (this.garageConsoleTimer <= 0) {
          this.garageConsoleTimer = 0.2;
          this.updateGarageConsoles(playerUnit);
        }
      }

      // Sync glowing Full Stop Lock energy shield dome around the player rig
      if (this.fullStopShieldMesh && this.fullStopShieldMat) {
        this.fullStopShieldMesh.visible = this.fullStopLock;
        if (this.fullStopLock) {
          this.fullStopShieldMesh.position.set(
            this.buggy.root.position.x,
            this.buggy.root.position.y + 1.05,
            this.buggy.root.position.z,
          );
          this.fullStopShieldMesh.rotation.y += dt * 1.15;
          this.fullStopShieldMesh.rotation.x += dt * 0.35;
          const pulse = 0.38 + Math.sin(performance.now() * 0.008) * 0.14;
          this.fullStopShieldMat.opacity = pulse;
          this.fullStopShieldMat.color.setHex(
            Math.sin(performance.now() * 0.006) > 0 ? 0x22d3ee : 0xff942e,
          );
        }
      }

      this.syncParticlesAndAtmosphere(dt);
      this.syncTrackMarks();
      this.syncTrajectoryArc();
      this.syncLockPathCurve();
      this.updatePlayingCamera(dt);

      // Live CubeCamera reflections run ONLY in ULTRA tier with Lighting enabled (prevents 6x GPU crash spikes!)
      const gSpec = this.gfx.getSpec();
      if (!this.isSoftwareGl && this.gfx.layers.lighting && gSpec.liveReflectionsEnabled) {
        this.envTimer += dt;
        if (this.envTimer >= gSpec.reflectionsIntervalSec) {
          this.envTimer = 0;
          this.refreshReflections();
        }
      }

      // Vehicles layer distance culling (keeps distant battle silky smooth on low tiers!)
      const cullDist = this.superView ? 9999 : gSpec.rivalCullDist;
      const vehOn = this.gfx.layers.vehicles;
      for (let r = 0; r < this.rivalRigs.length; r++) {
        const rs = this.rivalStates[r];
        const rig = this.rivalRigs[r];
        if (!vehOn) {
          rig.root.visible = false;
          rig.contactShadow.visible = false;
        } else {
          const dR = Math.hypot(rs.vehicle.posX - this.vehicle.posX, rs.vehicle.posZ - this.vehicle.posZ);
          const vis = dR <= cullDist;
          rig.root.visible = vis;
          rig.contactShadow.visible = vis && gSpec.tier >= 2;
        }
      }

      const grounded = this.vehicle.wheels.some((w) => w.grounded);
      this.audio.update(
        this.vehicle.rpmNorm,
        this.vehicle.speedAbs,
        this.vehicle.avgSlip,
        this.vehicle.dominantSurface,
        grounded,
        this.vehicle.cageScrape,
      );

      this.telemetryTimer += dt;
      const telemetryInterval = this.gfx.tier <= 1 ? 0.16 : 0.105;
      if (this.telemetryTimer >= telemetryInterval) {
        this.telemetryTimer = 0;
        this.emitTelemetry();
      }
    }

    if (this.renderer.shadowMap.enabled) {
      this.shadowFrameCounter++;
      const shadowStride = this.gfx.tier >= 5 ? 1 : this.gfx.tier >= 4 ? 2 : 3;
      if (this.shadowFrameCounter % shadowStride === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    this.world.skyMesh.position.copy(this.camera.position);
    if (this.gameState === 'playing') {
      this.camera.updateMatrixWorld();
      this.unitOverlays.update(
        this.combat.getUnits(),
        this.camera,
        'alpha',
        dt,
        this.cameraMode === 'cockpit' || this.cameraMode === 'hood' || this.gunnerMode,
      );
    }
    this.renderer.render(this.scene, this.camera);
    } catch (err) {
      console.warn('Frame skipped:', err);
    } finally {
      this.scheduleNextFrame();
    }
  };

  private updateGarageConsoles(playerUnit: ReturnType<CombatSystem['getUnit']>): void {
    const consoles = this.world.garageVisuals.consoles;
    if (!consoles.length) return;
    const hp = Math.round(playerUnit?.hp ?? 400);
    const maxHp = Math.round(playerUnit?.maxHp ?? 400);
    const hpPct = Math.max(0, Math.min(100, Math.round((hp / Math.max(1, maxHp)) * 100)));
    const parts = playerUnit?.parts;
    const upgLv = playerUnit?.upgradeLevel ?? 0;
    const tier = playerUnit?.weaponTier ?? 1;
    const multishot = 1 + Math.min(4, Math.floor(((playerUnit?.multishotLevel ?? 0) + 1) / 2));
    const gunsLv = playerUnit?.gunsLevel ?? 0;
    const shieldLv = playerUnit?.shieldLevel ?? 0;
    const speedLv = playerUnit?.speedBoostPct ?? 0;
    const reloadLv = playerUnit?.reloadLevel ?? 0;
    const regenLv = playerUnit?.regenLevel ?? 0;
    const liftPct = Math.max(0, Math.min(100, Math.round((this.garageLiftHeight / 1.7) * 100)));
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.004);
    const nowSec = performance.now() * 0.001;

    const drawBar = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      pct: number,
      color: string,
    ) => {
      ctx.fillStyle = '#0f232c';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, Math.max(2, (w * Math.max(0, Math.min(100, pct))) / 100), h);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
    };

    for (const c of consoles) {
      const { ctx, canvas, texture, role } = c;
      ctx.fillStyle = '#061318';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle CRT scanlines
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      for (let sy = 0; sy < canvas.height; sy += 6) {
        ctx.fillRect(0, sy, canvas.width, 2);
      }

      if (role === 'armor') {
        ctx.strokeStyle = '#2dd4bf';
        ctx.lineWidth = 5;
        ctx.strokeRect(8, 8, 496, 272);
        ctx.fillStyle = '#5eead4';
        ctx.font = 'bold 26px monospace';
        ctx.fillText('HULL & ARMOR BAY', 26, 44);
        ctx.fillStyle = '#99f6e4';
        ctx.font = 'bold 20px monospace';
        ctx.fillText(`HP: ${hp}/${maxHp} (${hpPct}%)`, 26, 84);
        drawBar(ctx, 26, 94, 460, 22, hpPct, hpPct > 55 ? '#2dd4bf' : '#f59e0b');
        const rows: Array<[string, number]> = [
          ['ENGINE', Math.round(parts?.engine ?? 100)],
          ['TURRET', Math.round(parts?.turret ?? 100)],
          ['WHEELS', Math.round(parts?.wheels ?? 100)],
          ['HULL', Math.round(parts?.hull ?? 100)],
        ];
        rows.forEach(([label, val], idx) => {
          const yy = 142 + idx * 30;
          ctx.fillStyle = '#cbd5e1';
          ctx.font = 'bold 17px monospace';
          ctx.fillText(label, 26, yy);
          drawBar(ctx, 130, yy - 15, 290, 16, val, val >= 75 ? '#34d399' : '#fb923c');
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(`${val}%`, 432, yy);
        });
        ctx.fillStyle = upgLv >= 6 ? '#38f0ff' : '#fbbf24';
        ctx.font = 'bold 16px monospace';
        ctx.fillText(upgLv >= 6 ? 'DOME 5x ARMOR READY' : `ARMOR KIT LV ${upgLv}/6`, 26, 264);
      } else if (role === 'weapons') {
        ctx.strokeStyle = '#ff9224';
        ctx.lineWidth = 5;
        ctx.strokeRect(8, 8, 496, 272);
        ctx.fillStyle = '#ffb86c';
        ctx.font = 'bold 26px monospace';
        ctx.fillText('WEAPONS · +100% PWR', 26, 44);
        ctx.fillStyle = '#fde68a';
        ctx.font = 'bold 19px monospace';
        ctx.fillText(`RIFLE MK-${tier}  |  MULTISHOT x${multishot}`, 26, 86);
        ctx.fillStyle = '#ffffff';
        ctx.font = '18px monospace';
        ctx.fillText(`GUNS LV ${gunsLv}   ROCKET DMG: 312`, 26, 126);
        ctx.fillText(`SUPER RKT: 410   RELOAD LV ${reloadLv}`, 26, 158);
        ctx.fillStyle = '#fb923c';
        ctx.fillText('OUTPUT BOOST: 2.00x OVERDRIVE', 26, 198);
        drawBar(ctx, 26, 214, 460, 26, 72 + pulse * 24, '#ff7a18');
        ctx.fillStyle = '#ffedd5';
        ctx.font = 'bold 15px monospace';
        ctx.fillText('ALL STATION & RIG WEAPONS ARMED', 26, 264);
      } else if (role === 'progress') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 5;
        ctx.strokeRect(8, 8, 496, 272);
        ctx.fillStyle = '#7dd3fc';
        ctx.font = 'bold 26px monospace';
        ctx.fillText('HYDRAULIC LIFT PROCESS', 26, 44);
        const statusTxt = hpPct < 100 ? 'REPAIRING 5x ACTIVE...' : 'SYSTEMS NOMINAL · STANDBY';
        ctx.fillStyle = hpPct < 100 ? '#34d399' : '#e0f2fe';
        ctx.font = 'bold 20px monospace';
        ctx.fillText(statusTxt, 26, 84);
        ctx.fillStyle = '#bae6fd';
        ctx.font = '18px monospace';
        ctx.fillText(`LIFT ELEV: +${this.garageLiftHeight.toFixed(2)}m (${liftPct}%)`, 26, 122);
        drawBar(ctx, 26, 134, 460, 22, liftPct, '#38bdf8');
        ctx.fillStyle = '#93c5fd';
        ctx.fillText('SCAN PROGRESS', 26, 190);
        const scanPct = ((nowSec * 36) % 100);
        drawBar(ctx, 26, 202, 460, 20, scanPct, '#2dd4bf');
        // Animated diagnostic sine waveform
        ctx.strokeStyle = '#38f0ff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let wx = 0; wx < 460; wx += 10) {
          const wy = 250 + Math.sin(nowSec * 8 + wx * 0.05) * 12;
          if (wx === 0) ctx.moveTo(26 + wx, wy);
          else ctx.lineTo(26 + wx, wy);
        }
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#a3e635';
        ctx.lineWidth = 5;
        ctx.strokeRect(8, 8, 496, 272);
        ctx.fillStyle = '#bef264';
        ctx.font = 'bold 26px monospace';
        ctx.fillText('UPGRADE TELEMETRY', 26, 44);
        const curWorld = getWorldById(this.currentWorldId);
        const lines = [
          `SHIELD LV ${shieldLv}    REGEN LV ${regenLv}`,
          `SPEED BOOST: +${speedLv}%`,
          `LIVE PARTICLES: ${this.daemons.liveCount}`,
          `LOCK 2x: ${this.fullStopLock ? 'ENGAGED' : 'READY [H]'}`,
          `WORLD: ${curWorld.code} ${curWorld.name.toUpperCase()}`,
        ];
        ctx.font = 'bold 18px monospace';
        lines.forEach((ln, idx) => {
          ctx.fillStyle = idx === 3 && this.fullStopLock ? '#38f0ff' : '#ecfccb';
          ctx.fillText(ln, 26, 92 + idx * 36);
        });
        ctx.fillStyle = '#a3e635';
        ctx.font = 'bold 15px monospace';
        ctx.fillText('SOUNDPROOF · BULLETPROOF · 5x REHAB', 26, 264);
      }

      texture.needsUpdate = true;
    }
  }

  private syncParticlesAndAtmosphere(dt: number): void {
    // Update GPU particle attributes from zero-GC daemon pool
    const cap = this.daemons.capacity;
    for (let i = 0; i < cap; i++) {
      const life = this.daemons.lives[i];
      if (life > 0) {
        const t = life / this.daemons.maxLives[i];
        // Smooth fade-in and gentle lingering tail curve for billowing dust clouds
        const fadeOut = Math.pow(Math.min(1, t * 1.15), 0.78);
        const fadeIn = t < 0.88 ? 1 : (1 - t) / 0.12;
        this.particleAlphas[i] = Math.min(0.84, fadeOut * 0.84) * fadeIn;
      } else {
        this.particleAlphas[i] = 0;
      }
    }
    this.particleGeo.attributes.position.needsUpdate = true;
    this.particleGeo.attributes.aColor.needsUpdate = true;
    this.particleGeo.attributes.aSize.needsUpdate = true;
    this.particleGeo.attributes.aAlpha.needsUpdate = true;
    this.particleGeo.attributes.aRot.needsUpdate = true;

    // Dynamic Astronomical Daylight + Weather Atmosphere
    const solar = computeSolarState(this.timeHour, this.weather.active);
    const blend = this.lastSolarSnap ? 1 : Math.min(1, dt * 1.4);
    this.lastSolarSnap = false;

    this.world.skyUniforms.uTime.value += dt;
    this.world.skyUniforms.uSunDir.value.set(solar.sunDir[0], solar.sunDir[1], solar.sunDir[2]).normalize();
    this.world.skyUniforms.uNightAmount.value +=
      (solar.nightAmount - this.world.skyUniforms.uNightAmount.value) * blend;
    this.world.skyUniforms.uTopColor.value.lerp(_tmpCol.setHex(solar.topColor), blend);
    this.world.skyUniforms.uMidColor.value.lerp(_tmpCol.setHex(solar.midColor), blend);
    this.world.skyUniforms.uBotColor.value.lerp(_tmpCol.setHex(solar.botColor), blend);
    this.world.skyUniforms.uCloudCover.value +=
      (solar.cloudCover - this.world.skyUniforms.uCloudCover.value) * blend;

    const lightning = this.weather.lightningFlash ?? 0;
    const stormPulse = this.weather.stormPulse ?? 0.3;
    const gFogScale = this.superView ? 0.24 : this.gfx.getSpec().fogScale;
    const dynamicFogDensity =
      solar.fogDensity *
      gFogScale *
      (this.weather.active === 'clear' ? 0.9 + stormPulse * 0.2 : 0.78 + stormPulse * 0.56);

    this.fog.color.lerp(_tmpCol.setHex(solar.fogColor), blend);
    if (lightning > 0.04) {
      this.fog.color.lerp(_tmpCol.setHex(0xddeaff), Math.min(0.65, lightning * 0.55));
    }
    this.fog.density += (dynamicFogDensity - this.fog.density) * blend;
    (this.scene.background as THREE.Color).copy(this.fog.color);

    this.sunLight.color.lerp(_tmpCol.setHex(solar.keyColor), blend);
    this.sunLight.intensity += (solar.keyIntensity - this.sunLight.intensity) * blend;
    if (lightning > 0.04) {
      this.sunLight.intensity += lightning * 3.2;
      this.sunLight.color.lerp(_tmpCol.setHex(0xe8f4ff), Math.min(0.85, lightning * 0.75));
    }
    this.hemiLight.color.lerp(_tmpCol.setHex(solar.hemiSky), blend);
    this.hemiLight.groundColor.lerp(_tmpCol.setHex(solar.hemiGround), blend);
    this.hemiLight.intensity += (solar.hemiIntensity + lightning * 0.9 - this.hemiLight.intensity) * blend;
    this.scene.environmentIntensity =
      0.1 + (1 - this.world.skyUniforms.uNightAmount.value) * 0.62 + this.weather.wetness * 0.14;
    this.particleMat.uniforms.uLightLevel.value =
      1 - this.world.skyUniforms.uNightAmount.value * 0.56 + lightning * 0.3;
    this.gpuBursts.update(dt, this.particleMat.uniforms.uLightLevel.value);
    this.renderer.toneMappingExposure += (solar.exposure - this.renderer.toneMappingExposure) * blend;

    // Live ground surface response to active weather (rain darkening/wet sheen + snow frost dusting!)
    const tMat = this.world.terrainMesh.material as THREE.MeshStandardMaterial;
    const wet = this.weather.wetness;
    const snow = this.weather.snowCoverage;
    tMat.roughness = Math.max(0.42, 0.94 - wet * 0.44 - snow * 0.1);
    tMat.envMapIntensity = 0.18 + wet * 0.58 + snow * 0.25;
    tMat.bumpScale = 1.48 - snow * 0.36 + wet * 0.14;
    let cr = 1;
    let cg = 1;
    let cb = 1;
    if (wet > 0.08) {
      const wt = wet * 0.36;
      cr += (0.43 - cr) * wt;
      cg += (0.415 - cg) * wt;
      cb += (0.39 - cb) * wt;
    }
    if (snow > 0.05) {
      const st = snow * 0.52;
      cr += (0.935 - cr) * st;
      cg += (0.96 - cg) * st;
      cb += (0.99 - cb) * st;
    }
    _tmpCol.setRGB(cr, cg, cb);
    tMat.color.lerp(_tmpCol, Math.min(1, dt * 1.6));

    // Animate water shader ripples, sky reflection & night moonlight shimmer
    this.world.waterUniforms.uTime.value += dt;
    this.world.waterUniforms.uSunDir.value.copy(this.world.skyUniforms.uSunDir.value);
    this.world.waterUniforms.uNightAmount.value = this.world.skyUniforms.uNightAmount.value;
    this.world.waterUniforms.uSkyColor.value.copy(this.world.skyUniforms.uBotColor.value);

    // Move shadow-casting directional light along live solar arc (or moon arc at night!)
    const lx = solar.nightAmount > 0.5 ? -solar.sunDir[0] : solar.sunDir[0];
    const ly = Math.max(0.28, solar.nightAmount > 0.5 ? -solar.sunDir[1] : solar.sunDir[1]);
    const lz = solar.nightAmount > 0.5 ? -solar.sunDir[2] : solar.sunDir[2];
    const lDist = 92;
    this.sunLight.position.set(
      this.vehicle.posX + lx * lDist,
      this.vehicle.posY + ly * lDist,
      this.vehicle.posZ + lz * lDist,
    );
    this.sunLight.target.position.set(this.vehicle.posX, this.vehicle.posY, this.vehicle.posZ);
    this.rimLight.position.set(
      this.vehicle.posX - lx * 56,
      this.vehicle.posY + 24,
      this.vehicle.posZ - lz * 56,
    );
    this.rimLight.intensity = 0.18 + (1 - this.world.skyUniforms.uNightAmount.value) * 0.36;

    // Drive night-time desert lantern bollards, bar beacons & station glow pools
    const nightAmt = this.world.skyUniforms.uNightAmount.value;
    const emissiveGain = 0.28 + nightAmt * 3.5;
    for (let i = 0; i < this.world.nightEmissives.length; i++) {
      this.world.nightEmissives[i].emissiveIntensity = emissiveGain;
    }
    const allowPts = this.gfx.layers.lighting && this.gfx.getSpec().pointLightsEnabled;
    for (let i = 0; i < this.world.nightPointLights.length; i++) {
      this.world.nightPointLights[i].intensity = allowPts ? nightAmt * (i < 2 ? 75 : 36) : 0;
    }

    // Active checkpoint gantry positioning & subtle breeze flutter on orange feather flags
    const gate = this.terrain.gates[this.vehicle.activeGateIdx];
    if (gate) {
      this.world.gateGroup.position.set(gate.x, gate.y, gate.z);
      this.world.gateGroup.rotation.y = gate.yaw;
    }
    const tNow = this.world.skyUniforms.uTime.value;
    for (let i = 0; i < this.world.gateFlags.length; i++) {
      this.world.gateFlags[i].rotation.y = Math.sin(tNow * 2.8 + i * 1.4) * 0.16;
    }
  }

  private syncTrackMarks(): void {
    const marks = this.daemons.trackMarks;
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      if (m.alpha <= 0.01) {
        _trackPos.set(0, -999, 0);
        _trackScale.set(0.001, 0.001, 0.001);
        _trackMat4.compose(_trackPos, _trackQuat, _trackScale);
        this.trackMesh.setMatrixAt(i, _trackMat4);
        continue;
      }
      _trackPos.set(m.x, m.y, m.z);
      _trackNormal.set(m.nx, m.ny, m.nz).normalize();
      _trackQuat.setFromUnitVectors(_trackUp, _trackNormal);
      _trackYawQuat.setFromAxisAngle(_trackUp, m.yaw);
      _trackQuat.multiply(_trackYawQuat);
      _trackScale.set(m.width / 0.6, 1, Math.max(0.5, m.length / 1.38));
      _trackMat4.compose(_trackPos, _trackQuat, _trackScale);
      this.trackMesh.setMatrixAt(i, _trackMat4);
      const sp = SURFACE_PROPS[m.surface];
      const slipDark = 1 - m.slip * 0.28;
      if (m.surface === 'mud') {
        _tmpCol.setRGB(0.24 * slipDark, 0.17 * slipDark, 0.12 * slipDark);
      } else if (m.surface === 'snow') {
        _tmpCol.setRGB(0.62 * slipDark, 0.72 * slipDark, 0.86 * slipDark);
      } else if (m.surface === 'sand') {
        _tmpCol.setRGB(
          Math.min(1, sp.clodColor[0] * 1.05 * slipDark),
          Math.min(1, sp.clodColor[1] * 0.96 * slipDark),
          Math.min(1, sp.clodColor[2] * 0.84 * slipDark),
        );
      } else {
        _tmpCol.setRGB(
          Math.min(1, sp.clodColor[0] * 0.78 * slipDark),
          Math.min(1, sp.clodColor[1] * 0.76 * slipDark),
          Math.min(1, sp.clodColor[2] * 0.74 * slipDark),
        );
      }
      this.trackMesh.setColorAt(i, _tmpCol);
    }
    this.trackMesh.instanceMatrix.needsUpdate = true;
    if (this.trackMesh.instanceColor) this.trackMesh.instanceColor.needsUpdate = true;
  }

  private syncTrajectoryArc(): void {
    const show = this.vehicle.airborne && this.vehicle.airHeight > 0.9;
    this.world.trajectoryLine.visible = show;
    if (!show) return;

    const attr = this.world.trajectoryLine.geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const g = 22.56;
    for (let i = 0; i < 18; i++) {
      const t = i * 0.14;
      const px = this.vehicle.posX + this.vehicle.velX * t;
      const pz = this.vehicle.posZ + this.vehicle.velZ * t;
      const py = this.vehicle.posY + this.vehicle.velY * t - 0.5 * g * t * t;
      const ground = sampleTerrainHeight(this.terrain, px, pz);
      arr[i * 3] = px;
      arr[i * 3 + 1] = Math.max(ground + 0.18, py);
      arr[i * 3 + 2] = pz;
    }
    attr.needsUpdate = true;
  }

  private syncLockPathCurve(): void {
    const playerUnit = this.combat.getUnit(0);
    const lockId = playerUnit?.lockTargetId ?? null;
    const lockUnit = lockId !== null ? this.combat.getUnit(lockId) : undefined;
    const show = Boolean(
      playerUnit &&
        playerUnit.alive &&
        lockUnit &&
        lockUnit.alive &&
        playerUnit.lockProgress > 0.08,
    );
    this.world.lockPathLine.visible = show;
    this.world.lockLaserBeam.visible = show;
    this.world.lockLaserCore.visible = show;
    if (!show || !playerUnit || !lockUnit) return;

    this.buggy.rocketPodPoint.getWorldPosition(_lockOrigin);
    _lockTarget.set(lockUnit.vehicle.posX, lockUnit.vehicle.posY + 1.15, lockUnit.vehicle.posZ);
    const beamDist = Math.max(0.5, _lockOrigin.distanceTo(_lockTarget));
    this.world.lockLaserBeam.position.copy(_lockOrigin);
    this.world.lockLaserBeam.lookAt(_lockTarget);
    this.world.lockLaserBeam.scale.set(
      playerUnit.lockProgress >= 0.99 ? 1.15 : 0.72,
      playerUnit.lockProgress >= 0.99 ? 1.15 : 0.72,
      beamDist,
    );
    this.world.lockLaserCore.position.copy(_lockOrigin);
    this.world.lockLaserCore.lookAt(_lockTarget);
    this.world.lockLaserCore.scale.set(1, 1, beamDist);
    const outerMat = this.world.lockLaserBeam.material as THREE.MeshBasicMaterial;
    const coreMat = this.world.lockLaserCore.material as THREE.MeshBasicMaterial;
    if (playerUnit.lockProgress >= 0.99) {
      outerMat.color.setHex(0x28ff86);
      outerMat.opacity = 0.56;
      coreMat.color.setHex(0xd6ffea);
      coreMat.opacity = 0.96;
    } else if (playerUnit.lockProgress >= 0.45) {
      outerMat.color.setHex(0x2de8d8);
      outerMat.opacity = 0.36 + playerUnit.lockProgress * 0.2;
      coreMat.color.setHex(0xccfff9);
      coreMat.opacity = 0.78;
    } else {
      outerMat.color.setHex(0xf5a623);
      outerMat.opacity = 0.26 + playerUnit.lockProgress * 0.16;
      coreMat.color.setHex(0xffe7b3);
      coreMat.opacity = 0.58;
    }

    const targetSpeed = playerUnit.lockQueuedWeapon === 'super' ? 92 : 76;
    const prec = computeLockPrecisionPct(this.vehicle.speedAbs) / 100;
    const lead = computeLeadInterceptPoint(
      _lockOrigin.x,
      _lockOrigin.y,
      _lockOrigin.z,
      targetSpeed,
      lockUnit.vehicle.posX,
      lockUnit.vehicle.posY + 1.0,
      lockUnit.vehicle.posZ,
      lockUnit.vehicle.velX,
      lockUnit.vehicle.velY,
      lockUnit.vehicle.velZ,
      playerUnit.lockStationary ? 3 : 2,
    );
    const ix = THREE.MathUtils.lerp(lockUnit.vehicle.posX, lead.x, prec);
    const iy = THREE.MathUtils.lerp(lockUnit.vehicle.posY + 1.0, lead.y, prec);
    const iz = THREE.MathUtils.lerp(lockUnit.vehicle.posZ, lead.z, prec);
    const dist = Math.hypot(ix - _lockOrigin.x, iz - _lockOrigin.z);
    const arcLift = (playerUnit.lockStationary ? 0.035 : 0.075) * Math.min(85, dist);

    const attr = this.world.lockPathLine.geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const count = attr.count;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const px = THREE.MathUtils.lerp(_lockOrigin.x, ix, t);
      const pz = THREE.MathUtils.lerp(_lockOrigin.z, iz, t);
      const py = THREE.MathUtils.lerp(_lockOrigin.y, iy, t) + Math.sin(t * Math.PI) * arcLift;
      const ground = sampleTerrainHeight(this.terrain, px, pz);
      arr[i * 3] = px;
      arr[i * 3 + 1] = Math.max(ground + 0.35, py);
      arr[i * 3 + 2] = pz;
    }
    attr.needsUpdate = true;

    const lineMat = this.world.lockPathLine.material as THREE.LineBasicMaterial;
    if (playerUnit.lockProgress >= 0.99) {
      lineMat.color.setHex(0x4ade80);
      lineMat.opacity = 0.9;
    } else if (playerUnit.lockStationary) {
      lineMat.color.setHex(0x38f0ff);
      lineMat.opacity = 0.72;
    } else {
      lineMat.color.setHex(0xf59e0b);
      lineMat.opacity = 0.56;
    }
  }

  private updateTitleCamera(): void {
    // Low-behind scenic hero vista framing the desert buggy, twin curved sand ruts,
    // orange "AIM DUNE" gantry ahead, and towering stratified canyon cliffs!
    const sway = Math.sin(this.titleTime * 0.22) * 0.26;
    const angle = -0.18 + sway;
    const dist = 8.4;
    const cx = this.vehicle.posX + Math.sin(angle) * dist;
    const cz = this.vehicle.posZ - Math.cos(angle) * dist;
    const groundY = sampleTerrainHeight(this.terrain, cx, cz);
    this.camera.position.set(cx, Math.max(groundY + 1.85, this.vehicle.posY + 2.15), cz);
    this.camera.lookAt(
      this.vehicle.posX + 0.6,
      this.vehicle.posY + 1.0,
      this.vehicle.posZ + 22.0,
    );
  }

  private updateDroneCamera(): void {
    // Sweeping 9.5-second cinematic recon tour over the expanded high-relief 1320m arena:
    // 1. Alpha Team parked & ready at South Bar + Alpha Home Flag
    // 2. Low orbit showcase of South Field Flag Hill
    // 3. Flyover past multiple Western & Central nano-laser Recharge Stations
    // 4. North Field Flag Hill + Bravo Team parked & ready at North Bar
    // 5. High canyon bank across Eastern Recharge Stations & elevated mesas
    // 6. Smooth dive straight into chase cam behind your war rig!
    const p = 1 - Math.max(0, Math.min(1, this.droneTimer / this.droneDuration));
    const arena = this.terrain.ctfArena;
    const smooth = (t: number) => t * t * (3 - 2 * t);

    const aBar = arena.alphaBar;
    const bBar = arena.bravoBar;
    const sFlag = arena.alphaFieldFlag;
    const nFlag = arena.bravoFieldFlag;

    // Pick actual recharge stations for crisp hero flyovers
    const westSt = this.terrain.stationPads.find((s) => s.type === 'power_guns') ?? this.terrain.stationPads[0];
    const centerSt = this.terrain.stationPads.find((s) => s.type === 'power_speed') ?? this.terrain.stationPads[0];
    const eastSt = this.terrain.stationPads.find((s) => s.type === 'upgrade') ?? this.terrain.stationPads[0];

    const fwdX = Math.sin(this.vehicle.yaw);
    const fwdZ = Math.cos(this.vehicle.yaw);
    const endPos: [number, number, number] = [
      this.vehicle.posX - fwdX * 9.5,
      this.vehicle.posY + 3.6,
      this.vehicle.posZ - fwdZ * 9.5,
    ];
    const endLook: [number, number, number] = [
      this.vehicle.posX + fwdX * 14,
      this.vehicle.posY + 1.8,
      this.vehicle.posZ + fwdZ * 14,
    ];

    let cx = 0;
    let cy = 32;
    let cz = -420;
    let lx = 0;
    let ly = 4;
    let lz = 0;

    if (p < 0.18) {
      // Phase 1: Sweeping low pass right across Team Alpha parked & ready in lineup with Alpha Home Flag!
      const k = smooth(p / 0.18);
      cx = THREE.MathUtils.lerp(aBar.x - 30, aBar.x + 28, k);
      cy = THREE.MathUtils.lerp(aBar.y + 8.5, aBar.y + 11.5, k);
      cz = THREE.MathUtils.lerp(aBar.z + 32, aBar.z + 24, k);
      lx = THREE.MathUtils.lerp(aBar.x, aBar.x, k);
      ly = THREE.MathUtils.lerp(aBar.y + 2.5, aBar.y + 4.5, k);
      lz = THREE.MathUtils.lerp(aBar.z + 10, aBar.z + 2, k);
    } else if (p < 0.34) {
      // Phase 2: Showcase the South (Alpha) Field Flag gleaming on its high hilltop pedestal
      const k = smooth((p - 0.18) / 0.16);
      cx = THREE.MathUtils.lerp(aBar.x + 28, sFlag.x + 42, k);
      cy = THREE.MathUtils.lerp(aBar.y + 11.5, sFlag.y + 16, k);
      cz = THREE.MathUtils.lerp(aBar.z + 24, sFlag.z - 28, k);
      lx = THREE.MathUtils.lerp(aBar.x, sFlag.x, k);
      ly = THREE.MathUtils.lerp(aBar.y + 4.5, sFlag.y + 6.5, k);
      lz = THREE.MathUtils.lerp(aBar.z + 2, sFlag.z, k);
    } else if (p < 0.56) {
      // Phase 3: Fly low across Western & Central mega nano-laser Recharge Stations
      const k = smooth((p - 0.34) / 0.22);
      const midX = THREE.MathUtils.lerp(westSt ? westSt.x : -130, centerSt ? centerSt.x : 0, k);
      const midZ = THREE.MathUtils.lerp(westSt ? westSt.z : -170, centerSt ? centerSt.z : 0, k);
      const midY = THREE.MathUtils.lerp(westSt ? westSt.y : 16, centerSt ? centerSt.y : 14, k);
      cx = midX - 24 + Math.sin(k * Math.PI) * 18;
      cy = midY + 26 + Math.sin(k * Math.PI) * 12;
      cz = midZ - 36;
      lx = midX;
      ly = midY + 6.5;
      lz = midZ;
    } else if (p < 0.74) {
      // Phase 4: Reveal North (Bravo) Field Flag then glide straight onto Team Bravo parked & ready at Bravo Base!
      const k = smooth((p - 0.56) / 0.18);
      cx = THREE.MathUtils.lerp(nFlag.x - 42, bBar.x + 28, k);
      cy = THREE.MathUtils.lerp(nFlag.y + 18, bBar.y + 9.5, k);
      cz = THREE.MathUtils.lerp(nFlag.z - 28, bBar.z - 32, k);
      lx = THREE.MathUtils.lerp(nFlag.x, bBar.x, k);
      ly = THREE.MathUtils.lerp(nFlag.y + 6, bBar.y + 2.8, k);
      lz = THREE.MathUtils.lerp(nFlag.z, bBar.z - 8, k);
    } else if (p < 0.88) {
      // Phase 5: High banking return pass over Eastern Recharge Stations & dramatic elevated mesas
      const k = smooth((p - 0.74) / 0.14);
      const ex = eastSt ? eastSt.x : 140;
      const ez = eastSt ? eastSt.z : -120;
      cx = THREE.MathUtils.lerp(bBar.x + 28, ex + 58, k);
      cy = THREE.MathUtils.lerp(bBar.y + 9.5, 68, Math.sin(k * Math.PI * 0.75));
      cz = THREE.MathUtils.lerp(bBar.z - 32, ez - 40, k);
      lx = THREE.MathUtils.lerp(bBar.x, this.vehicle.posX, k);
      ly = THREE.MathUtils.lerp(bBar.y + 2.8, this.vehicle.posY + 4, k);
      lz = THREE.MathUtils.lerp(bBar.z - 8, this.vehicle.posZ, k);
    } else {
      // Phase 6: Smooth fast dive cleanly into chase cam behind your war rig!
      const k = smooth((p - 0.88) / 0.12);
      const ex = eastSt ? eastSt.x : 140;
      const ez = eastSt ? eastSt.z : -120;
      cx = THREE.MathUtils.lerp(ex + 58, endPos[0], k);
      cy = THREE.MathUtils.lerp(56, endPos[1], k);
      cz = THREE.MathUtils.lerp(ez - 40, endPos[2], k);
      lx = THREE.MathUtils.lerp(this.vehicle.posX, endLook[0], k);
      ly = THREE.MathUtils.lerp(this.vehicle.posY + 4, endLook[1], k);
      lz = THREE.MathUtils.lerp(this.vehicle.posZ, endLook[2], k);
    }

    const groundY = sampleTerrainHeight(this.terrain, cx, cz);
    this.camera.position.set(cx, Math.max(groundY + 5.5, cy), cz);
    this.camera.lookAt(lx, ly, lz);
    this.camera.fov = 66;
    this.camera.updateProjectionMatrix();
  }

  private updatePlayingCamera(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    this.gunnerRecoilKick = Math.max(0, this.gunnerRecoilKick - dt * 9.5);
    const shake = this.trauma * this.trauma * 0.36;
    const fwdX = Math.sin(this.vehicle.yaw);
    const fwdZ = Math.cos(this.vehicle.yaw);

    if (this.superView) {
      // PANORAMIC SUPER VIEW — soaring wide tactical orbit clearly framing the whole 2640m arena,
      // both AIM & FAME bases, all stations, the 5x Grand Healing Garage & patrolling Super Car!
      this.superViewOrbit += dt * 0.035;
      const svX = Math.sin(this.superViewOrbit) * 580;
      const svY = Math.max(this.world.garage.deckY + 460, 520);
      const svZ = -680 + Math.cos(this.superViewOrbit) * 220;
      _camDesired.set(svX, svY, svZ);
      this.camera.position.lerp(_camDesired, Math.min(1, dt * 3.0));
      this.camera.lookAt(0, 14, 0);
      if (Math.abs(this.camera.fov - 68) > 0.2) {
        this.camera.fov = 68;
        this.camera.updateProjectionMatrix();
      }
      if (this.camera.far < 9000) {
        this.camera.far = 9500;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.gunnerMode) {
      // Dedicated Stabilized Roof-Gunner Digital Optic Perspective with Smooth Zoom (1x / 2x / 4x / 6x)
      _localCam.set(0, 0.56, 1.38);
      this.buggy.turretPitchPivot.localToWorld(_localCam);
      this.camera.position.copy(_localCam);
      // Slight recoil kickback along sight line for tactile gun feel
      const cosP = Math.cos(this.gunnerPitch + this.gunnerRecoilKick * 0.008);
      const sinP = Math.sin(this.gunnerPitch + this.gunnerRecoilKick * 0.008);
      const aimX = Math.sin(this.gunnerWorldYaw) * cosP;
      const aimY = sinP;
      const aimZ = Math.cos(this.gunnerWorldYaw) * cosP;
      this.camera.lookAt(
        _localCam.x + aimX * 140,
        _localCam.y + aimY * 140,
        _localCam.z + aimZ * 140,
      );
      const zoomFovMap: Record<1 | 2 | 4 | 6, number> = { 1: 58, 2: 31, 4: 16.5, 6: 10.5 };
      const targetZoomFov = zoomFovMap[this.gunnerZoom];
      this.gunnerZoomFov += (targetZoomFov - this.gunnerZoomFov) * Math.min(1, dt * 10.5);
      this.camera.fov = this.gunnerZoomFov + this.gunnerRecoilKick * 0.9;
      this.camera.updateProjectionMatrix();
      if (shake > 0.002) {
        this.camera.position.x += (Math.random() - 0.5) * shake * 0.4;
        this.camera.position.y += (Math.random() - 0.5) * shake * 0.35;
      }
      return;
    }

    if (this.cameraMode === 'chase') {
      // Heavy damped spring-damper chase rig frames the Mad Max war rig lower & heavier
      const zoomBack = 9.0 + Math.min(3.8, this.vehicle.speedAbs * 0.08);
      const dx = this.vehicle.posX - fwdX * zoomBack;
      const dz = this.vehicle.posZ - fwdZ * zoomBack;
      const terrainH = sampleTerrainHeight(this.terrain, dx, dz);
      const landingDip = this.vehicle.landingImpact * 0.48;
      _camDesired.set(
        dx,
        Math.max(
          terrainH + 2.15,
          this.vehicle.posY + 3.45 + this.vehicle.airHeight * 0.14 - landingDip,
        ),
        dz,
      );

      if (!this.camInit) {
        this.camera.position.copy(_camDesired);
        this.camVel.set(0, 0, 0);
        this.camInit = true;
      } else {
        const stiff = 42.0;
        const damp = 10.5;
        this.camVel.x += ((_camDesired.x - this.camera.position.x) * stiff - this.camVel.x * damp) * dt;
        this.camVel.y += ((_camDesired.y - this.camera.position.y) * stiff - this.camVel.y * damp) * dt;
        this.camVel.z += ((_camDesired.z - this.camera.position.z) * stiff - this.camVel.z * damp) * dt;
        this.camera.position.addScaledVector(this.camVel, dt);
      }

      _camTarget.set(
        this.vehicle.posX + fwdX * 11.2,
        this.vehicle.posY + 1.7,
        this.vehicle.posZ + fwdZ * 11.2,
      );
      this.camera.lookAt(_camTarget);
      this.upgradePulse = Math.max(0, this.upgradePulse - dt * 2.4);
      const targetFov = Math.min(82, 62 + this.vehicle.speedAbs * 0.42 + this.upgradePulse * 4.5);
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6.0);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'cockpit') {
      _localCam.set(0, 1.02, 0.42);
      this.buggy.chassis.localToWorld(_localCam);
      this.camera.position.copy(_localCam);
      _localLook.set(0, 0.88, 16.0);
      this.buggy.chassis.localToWorld(_localLook);
      this.camera.lookAt(_localLook);
      if (Math.abs(this.camera.fov - 76) > 0.5) {
        this.camera.fov += (76 - this.camera.fov) * Math.min(1, dt * 6);
        this.camera.updateProjectionMatrix();
      }
    } else if (this.cameraMode === 'hood') {
      _localCam.set(0, 0.86, 1.15);
      this.buggy.chassis.localToWorld(_localCam);
      this.camera.position.copy(_localCam);
      _localLook.set(0, 0.72, 16.0);
      this.buggy.chassis.localToWorld(_localLook);
      this.camera.lookAt(_localLook);
      if (Math.abs(this.camera.fov - 78) > 0.5) {
        this.camera.fov += (78 - this.camera.fov) * Math.min(1, dt * 6);
        this.camera.updateProjectionMatrix();
      }
    } else {
      const t = this.vehicle.elapsed * 0.55;
      const ox = this.vehicle.posX + Math.cos(t) * 9.0;
      const oz = this.vehicle.posZ + Math.sin(t) * 9.0;
      const gy = sampleTerrainHeight(this.terrain, ox, oz);
      this.camera.position.set(ox, Math.max(gy + 1.8, this.vehicle.posY + 3.2), oz);
      this.camera.lookAt(this.vehicle.posX, this.vehicle.posY + 0.7, this.vehicle.posZ);
    }

    if (shake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.7;
    }
  }

  private computeScreenFlags(): ScreenFlagIndicator[] {
    const ctf = this.combat.getCtfSnapshot(this.terrain);
    const flags = [ctf.alphaFieldFlag, ctf.bravoFieldFlag];
    const results: ScreenFlagIndicator[] = [];
    this.camera.updateMatrixWorld();

    for (let i = 0; i < flags.length; i++) {
      const f = flags[i];
      const worldX = f.x;
      const worldZ = f.z;
      const worldY = f.state === 'carried' ? sampleTerrainHeight(this.terrain, worldX, worldZ) + 5.8 : f.padY + 9.2;
      const dist = Math.round(Math.hypot(worldX - this.vehicle.posX, worldZ - this.vehicle.posZ));

      _camTarget.set(worldX, worldY, worldZ).project(this.camera);
      let nx = _camTarget.x;
      let ny = _camTarget.y;
      const behind = _camTarget.z > 1;
      if (behind) {
        nx = -nx;
        ny = -ny;
      }

      const rawX = nx * 0.5 + 0.5;
      const rawY = -ny * 0.5 + 0.5;
      const minX = 0.15;
      const maxX = 0.85;
      const minY = 0.14;
      const maxY = 0.72;
      const onScreen = !behind && rawX >= minX && rawX <= maxX && rawY >= minY && rawY <= maxY;

      let sx = rawX;
      let sy = rawY;
      if (!onScreen) {
        const dx = rawX - 0.5;
        const dy = rawY - 0.5;
        const maxScale = Math.max(
          Math.abs(dx) / Math.max(0.001, 0.5 - minX),
          Math.abs(dy) / Math.max(0.001, 0.5 - (minY + 0.02)),
          0.001,
        );
        sx = Math.max(minX, Math.min(maxX, 0.5 + dx / maxScale));
        sy = Math.max(minY, Math.min(maxY, 0.5 + dy / maxScale));
      }

      const angleDeg = (Math.atan2(rawY - 0.5, rawX - 0.5) * 180) / Math.PI;
      const isPrimaryTarget =
        f.side === 'bravo' ||
        (f.side === 'alpha' && f.carrierTeam === 'bravo');
      const actionLabel =
        f.side === 'bravo'
          ? f.state === 'home'
            ? 'CAPTURE'
            : f.carrierId === 0
              ? 'RETURN'
              : 'ESCORT'
          : f.state === 'home'
            ? 'DEFEND'
            : f.carrierTeam === 'bravo'
              ? 'STOP'
              : 'RET';
      results.push({
        side: f.side,
        label: f.side === 'alpha' ? 'S-FLAG' : 'N-FLAG',
        state: f.state,
        carrierTeam: f.carrierTeam,
        carrierName: f.carrierName,
        x: sx,
        y: sy,
        onScreen,
        dist,
        angleDeg,
        color: f.side === 'alpha' ? '#4fb2ff' : '#ff5548',
        isPrimaryTarget,
        actionLabel,
      });
    }
    return results;
  }

  private findNearestStationOfType(type: StationType) {
    let best: (typeof this.world.stations)[number] | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.world.stations.length; i++) {
      const st = this.world.stations[i];
      if (st.type !== type) continue;
      const d = Math.hypot(st.x - this.vehicle.posX, st.z - this.vehicle.posZ);
      if (d < bestDist) {
        bestDist = d;
        best = st;
      }
    }
    return best ? { st: best, dist: bestDist } : null;
  }

  private updateWaypointBeacons(dt: number): void {
    const beacons = this.world.waypointBeacons;
    const pulseTime = performance.now() * 0.001;
    const toRemove: StationType[] = [];

    for (const [type, wp] of this.activeWaypoints.entries()) {
      const found = this.findNearestStationOfType(type);
      if (!found) continue;
      const enterR = Math.max(18, found.st.radius * 1.15);
      const exitR = Math.max(26, found.st.radius * 1.4);
      if (found.dist <= enterR) {
        wp.visited = true;
      } else if (wp.visited && found.dist > exitR) {
        toRemove.push(type);
      }
    }
    for (let i = 0; i < toRemove.length; i++) {
      this.activeWaypoints.delete(toRemove[i]);
    }

    const entries = Array.from(this.activeWaypoints.entries());
    for (let b = 0; b < beacons.length; b++) {
      const beacon = beacons[b];
      const entry = entries[b];
      if (!entry) {
        beacon.group.visible = false;
        continue;
      }
      const [type, wp] = entry;
      const found = this.findNearestStationOfType(type);
      if (!found) {
        beacon.group.visible = false;
        continue;
      }
      beacon.group.visible = true;
      beacon.group.position.set(found.st.x, found.st.y, found.st.z);
      beacon.pillarMat.color.set(wp.colorHex);
      beacon.ringMat.color.set(wp.colorHex);
      beacon.diamondMat.color.set(wp.colorHex);
      beacon.pillarMat.opacity = 0.24 + Math.sin(pulseTime * 3.8 + b) * 0.08;
      beacon.ring.rotation.z = pulseTime * 0.8 + b;
      beacon.ring.position.y = 8 + Math.sin(pulseTime * 2.5 + b) * 2.5;
      beacon.diamond.rotation.y = pulseTime * (dt >= 0 ? 1.6 : 1.0) + b;
      beacon.diamond.position.y = 115 + Math.sin(pulseTime * 2.4 + b) * 14;
    }
  }

  private computeScreenWaypoints(): ScreenWaypointIndicator[] {
    if (this.activeWaypoints.size === 0) return [];
    const results: ScreenWaypointIndicator[] = [];
    this.camera.updateMatrixWorld();

    for (const [type, wp] of this.activeWaypoints.entries()) {
      const found = this.findNearestStationOfType(type);
      if (!found) continue;
      const st = found.st;
      _camTarget.set(st.x, st.y + 42, st.z).project(this.camera);
      let nx = _camTarget.x;
      let ny = _camTarget.y;
      const behind = _camTarget.z > 1;
      if (behind) {
        nx = -nx;
        ny = -ny;
      }
      const rawX = nx * 0.5 + 0.5;
      const rawY = -ny * 0.5 + 0.5;
      const minX = 0.14;
      const maxX = 0.86;
      const minY = 0.16;
      const maxY = 0.72;
      const onScreen = !behind && rawX >= minX && rawX <= maxX && rawY >= minY && rawY <= maxY;
      let sx = rawX;
      let sy = rawY;
      if (!onScreen) {
        const dx = rawX - 0.5;
        const dy = rawY - 0.5;
        const maxScale = Math.max(
          Math.abs(dx) / Math.max(0.001, 0.5 - minX),
          Math.abs(dy) / Math.max(0.001, 0.5 - (minY + 0.02)),
          0.001,
        );
        sx = Math.max(minX, Math.min(maxX, 0.5 + dx / maxScale));
        sy = Math.max(minY, Math.min(maxY, 0.5 + dy / maxScale));
      }
      results.push({
        type,
        label: wp.label,
        stationName: st.name,
        x: sx,
        y: sy,
        onScreen,
        dist: Math.round(found.dist),
        angleDeg: (Math.atan2(rawY - 0.5, rawX - 0.5) * 180) / Math.PI,
        color: wp.colorHex,
        visited: wp.visited,
      });
    }
    return results;
  }

  private emitTelemetry(): void {
    const gate = this.terrain.gates[this.vehicle.activeGateIdx] ?? { x: 0, z: 0 };
    const gateDist = Math.round(
      Math.hypot(gate.x - this.vehicle.posX, gate.z - this.vehicle.posZ),
    );
    const activeDaemons = this.daemons.daemons.filter((d) => d.active).length;
    const playerUnit = this.combat.getUnit(0);

    const snap: TelemetrySnapshot = {
      speedKmh: Math.round(this.vehicle.speedAbs * 3.6),
      gear: this.vehicle.gear,
      rpm: this.vehicle.rpm,
      rpmNorm: this.vehicle.rpmNorm,
      gates: this.vehicle.gates,
      totalGates: this.terrain.gates.length,
      elapsed: this.vehicle.elapsed,
      airHeight: this.vehicle.airHeight,
      maxAir: this.vehicle.maxAir,
      altitude: Math.round(this.vehicle.posY),
      headingDeg: Math.round(((this.vehicle.yaw * 180) / Math.PI + 360) % 360),
      surface: this.vehicle.dominantSurface,
      surfaceLabel: SURFACE_PROPS[this.vehicle.dominantSurface].label,
      tractionPct: Math.round(Math.min(100, this.vehicle.avgTraction * 90)),
      slipPct: Math.round(Math.min(100, this.vehicle.avgSlip * 100)),
      wetnessPct: Math.round(this.weather.wetness * 100),
      weather: this.weather.active,
      weatherMode: this.weather.mode,
      windKmh: Math.round(Math.hypot(this.weather.windX, this.weather.windZ) * 3.6),
      cameraMode: this.cameraMode,
      seed: this.terrain.seed,
      suspension: [
        Math.round(this.vehicle.wheels[0].compression * 100),
        Math.round(this.vehicle.wheels[1].compression * 100),
        Math.round(this.vehicle.wheels[2].compression * 100),
        Math.round(this.vehicle.wheels[3].compression * 100),
      ],
      wheelSurfaces: [
        this.vehicle.wheels[0].surface,
        this.vehicle.wheels[1].surface,
        this.vehicle.wheels[2].surface,
        this.vehicle.wheels[3].surface,
      ],
      activeDaemons,
      liveParticles: this.daemons.liveCount,
      daemons: snapshotDaemons(this.daemons),
      playerX: this.vehicle.posX,
      playerZ: this.vehicle.posZ,
      playerYaw: this.vehicle.yaw,
      gateX: gate.x,
      gateZ: gate.z,
      gateDist,
      trajectoryDropDist: Math.round(this.vehicle.trajectoryDropDist),
      airborne: this.vehicle.airborne,
      inverted: this.vehicle.inverted,
      rollDeg: this.vehicle.rollDeg,
      slopeDeg: this.vehicle.slopeDeg,
      dustSplat: this.dustSplat,
      mudSplat: this.mudSplat,
      waterSplat: this.waterSplat,
      snowSplat: this.snowSplat,
      timeHour: this.timeHour,
      timeMode: this.timeMode,
      isNight: computeSolarState(this.timeHour, this.weather.active).isNight,
      lightsOn: this.areLightsOn(computeSolarState(this.timeHour, this.weather.active).nightAmount),
      rivals: snapshotRivals(this.rivalStates, this.combat.getUnits()),
      playerTeam: 'alpha',
      teamScores: {
        alpha: Math.round(this.combat.teamScores.alpha),
        bravo: Math.round(this.combat.teamScores.bravo),
      },
      teamStations: this.combat.getTeamStationCounts(),
      teamTargetScore: TEAM_TARGET_SCORE,
      winnerTeam: this.combat.winnerTeam,
      hp: Math.round(playerUnit?.hp ?? 400),
      maxHp: playerUnit?.maxHp ?? 400,
      kills: playerUnit?.kills ?? 0,
      deaths: playerUnit?.deaths ?? 0,
      playerCaptures: playerUnit?.captures ?? 0,
      playerPoints: (playerUnit?.kills ?? 0) + (playerUnit?.captures ?? 0) * 10,
      aliveCount: this.combat.getUnits().filter((u) => u.alive).length,
      powerCooldown: Math.max(0, playerUnit?.powerCooldown ?? 0),
      powerMaxCooldown: COMBAT_PROFILES[0].powerCooldown,
      powerWeaponName: COMBAT_PROFILES[0].weaponName,
      superRocketCooldown: Math.max(0, playerUnit?.superRocketCooldown ?? 0),
      superRocketMaxCooldown: SUPER_ROCKET_COOLDOWN,
      autoFire: this.autoFire,
      ejected: this.combat.isCrewOut(0),
      crewReturningCount: (playerUnit?.crew ?? []).filter((c) => c.state !== 'inside').length,
      parts: (() => {
        const raw = playerUnit?.parts ?? createInitialParts();
        return { ...raw, detailed: { ...raw.detailed } };
      })(),
      cratersCount: this.combat.cratersCount,
      killFeed: [...this.combat.getKillFeed()],
      lastKilledBy: this.combat.lastPlayerKilledBy,
      lastKillAssetKind: this.combat.lastPlayerKillAssetKind,
      weaponTier: playerUnit?.weaponTier ?? 1,
      upgradeLevel: playerUnit?.upgradeLevel ?? 0,
      moduleLevels: playerUnit
        ? { ...playerUnit.moduleLevels }
        : { sides: 0, front: 0, back: 0, top: 0, gunner: 0 },
      stationLevels: playerUnit
        ? { ...playerUnit.stationLevels }
        : {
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
          },
      domeProtected: (playerUnit?.upgradeLevel ?? 0) >= 6,
      stationaryArmorActive:
        (playerUnit?.upgradeLevel ?? 0) >= 6 &&
        !this.vehicle.airborne &&
        this.vehicle.speedAbs < 1.5,
      stations: this.combat.getStationSnapshots(),
      statusBanner: this.combat.getStatusBanner(),
      ctf: this.combat.getCtfSnapshot(this.terrain),
      screenFlags: this.computeScreenFlags(),
      droneActive: this.droneTimer > 0,
      droneTimeLeft: Math.ceil(this.droneTimer),
      tireSlowLeft: Math.max(0, playerUnit?.tireSlowTimer ?? 0),
      rolloverRecoveryLeft: Math.max(0, playerUnit?.rolloverRecoveryTimer ?? 0),
      gunnerBoostPct: playerUnit?.gunnerBoostPct ?? 0,
      rocketBoostPct: playerUnit?.rocketBoostPct ?? 0,
      speedBoostPct: playerUnit?.speedBoostPct ?? 0,
      gunsLevel: playerUnit?.gunsLevel ?? 0,
      wheelsLevel: playerUnit?.wheelsLevel ?? 0,
      multishotLevel: playerUnit?.multishotLevel ?? 0,
      jumpLevel: playerUnit?.jumpLevel ?? 0,
      gunsBoostPct: (playerUnit?.gunsLevel ?? 0) * 14,
      wheelsBoostPct: Math.round((playerUnit?.wheelsLevel ?? 0) * 7.5),
      multishotCount: 1 + Math.min(4, Math.floor(((playerUnit?.multishotLevel ?? 0) + 1) / 2)),
      jumpBoostPct: Math.round((playerUnit?.jumpLevel ?? 0) * 14.5),
      shieldLevel: playerUnit?.shieldLevel ?? 0,
      reloadLevel: playerUnit?.reloadLevel ?? 0,
      magnetLevel: playerUnit?.magnetLevel ?? 0,
      regenLevel: playerUnit?.regenLevel ?? 0,
      shieldReducePct: Math.round((playerUnit?.shieldLevel ?? 0) * 4.5),
      reloadBoostPct: (playerUnit?.reloadLevel ?? 0) * 8,
      magnetBoostPct: (playerUnit?.magnetLevel ?? 0) * 12,
      regenPerSec: Number(((playerUnit?.regenLevel ?? 0) * 1.6).toFixed(1)),
      empLevel: playerUnit?.empLevel ?? 0,
      critLevel: playerUnit?.critLevel ?? 0,
      blastLevel: playerUnit?.blastLevel ?? 0,
      empDisruptPct: (playerUnit?.empLevel ?? 0) * 4,
      critBoostPct: (playerUnit?.critLevel ?? 0) * 6,
      blastBoostPct: (playerUnit?.blastLevel ?? 0) * 10,
      superTitanLevel: playerUnit?.superTitanLevel ?? 0,
      superHyperLevel: playerUnit?.superHyperLevel ?? 0,
      superRailLevel: playerUnit?.superRailLevel ?? 0,
      superNovaLevel: playerUnit?.superNovaLevel ?? 0,
      supportOrder: this.supportOrder,
      supportCount: this.escortIds.size,
      totalUnits: this.combat.getUnits().length,
      circleLockActive: this.combat.isCircleLockActive(),
      activeWaypoints: Array.from(this.activeWaypoints.keys()),
      screenWaypoints: this.computeScreenWaypoints(),
      baseHealing: Boolean(playerUnit?.baseHealing),
      chargingStationType: playerUnit?.chargingStationType ?? null,
      chargingStationName: playerUnit?.chargingStationName ?? null,
      chargingStationPct: Math.round(playerUnit?.chargingPct ?? 0),
      chargingTargetLevel: playerUnit?.chargingTargetLevel ?? 0,
      chargingDurationSec: playerUnit?.chargingDurationSec ?? 0,
      lastPowerUp: this.combat.getLastPlayerPowerUp(),
      magnifier: this.combat.getUnitMagnifier(0),
      stationTurretsTotal: this.combat.getStationTurretsTotal(),
      targetStationSiege: this.combat.getNearestEnemyStationSiege(),
      powerStationReport: this.combat.getNearestPowerStationReport(),
      ...this.combat.getDecodeState(),
      ...(() => {
        const nt = this.combat.getNukeTelemetry(this.terrain);
        let nukeTargetScreenX = 0.5;
        let nukeTargetScreenY = 0.5;
        let nukeTargetOnScreen = false;
        let nukeTargetAngleDeg = 0;
        if (nt.nukeTargetStationId !== null && (nt.nukeState === 'locking' || nt.nukeState === 'armed')) {
          const st = this.combat.getStationSnapshots().find((s) => s.id === nt.nukeTargetStationId);
          if (st) {
            const worldY = sampleTerrainHeight(this.terrain, st.x, st.z) + 6.5;
            _camTarget.set(st.x, worldY, st.z).project(this.camera);
            const behind = _camTarget.z > 1;
            let sx = _camTarget.x * 0.5 + 0.5;
            let sy = -_camTarget.y * 0.5 + 0.5;
            if (behind) {
              sx = 1 - sx;
              sy = 1 - sy;
            }
            const onScr = !behind && sx >= 0.05 && sx <= 0.95 && sy >= 0.08 && sy <= 0.9;
            nukeTargetOnScreen = onScr;
            if (onScr) {
              nukeTargetScreenX = sx;
              nukeTargetScreenY = sy;
            } else {
              const dx = sx - 0.5;
              const dy = sy - 0.5;
              const ang = Math.atan2(dy, dx);
              nukeTargetAngleDeg = (ang * 180) / Math.PI;
              const radX = 0.43;
              const radY = 0.36;
              const scale = Math.max(Math.abs(dx / radX), Math.abs(dy / radY), 1);
              nukeTargetScreenX = 0.5 + dx / scale;
              nukeTargetScreenY = 0.5 + dy / scale;
            }
          }
        }
        return {
          ...nt,
          nukeTargetScreenX,
          nukeTargetScreenY,
          nukeTargetOnScreen,
          nukeTargetAngleDeg,
        };
      })(),
      lockTargetId: playerUnit?.lockTargetId ?? null,
      aimAccuracyPct: this.combat.getPlayerAimStats().accuracyPct,
      aimPenaltyPct: Math.round(playerUnit?.aimPenaltyPct ?? 0),
      aimStationary: this.combat.getPlayerAimStats().stationary,
      ...(() => {
        const lockId = playerUnit?.lockTargetId ?? null;
        const lockUnit = lockId !== null ? this.combat.getUnit(lockId) : undefined;
        const lockProg = playerUnit?.lockProgress ?? 0;
        const lockStat = playerUnit?.lockStationary ?? false;
        const rate = lockStat ? 0.5 : 0.5 / 1.5;
        let sx = 0.5;
        let sy = 0.5;
        let onScreen = false;
        if (lockUnit && lockUnit.alive && lockProg > 0.04) {
          _camTarget.set(lockUnit.vehicle.posX, lockUnit.vehicle.posY + 1.2, lockUnit.vehicle.posZ).project(this.camera);
          if (_camTarget.z <= 1) {
            sx = _camTarget.x * 0.5 + 0.5;
            sy = -_camTarget.y * 0.5 + 0.5;
            onScreen = sx >= 0.04 && sx <= 0.96 && sy >= 0.06 && sy <= 0.92;
          }
        }
        const lockStage: 'acquiring' | 'tracking' | 'locked' =
          lockProg >= 0.99 ? 'locked' : lockProg >= 0.45 ? 'tracking' : 'acquiring';
        let lockRangeM = 0;
        let lockTargetHpPct = 0;
        let lockTargetWeakZone: 'front' | 'rear' | 'side' | 'roof' | null = null;
        if (lockUnit && lockUnit.alive && lockProg > 0.04) {
          lockRangeM = Math.round(
            Math.hypot(
              lockUnit.vehicle.posX - this.vehicle.posX,
              lockUnit.vehicle.posZ - this.vehicle.posZ,
            ),
          );
          lockTargetHpPct = Math.round((lockUnit.hp / lockUnit.maxHp) * 100);
          // Determine which armor face of the enemy buggy is exposed toward the player!
          const tx = this.vehicle.posX - lockUnit.vehicle.posX;
          const tz = this.vehicle.posZ - lockUnit.vehicle.posZ;
          const tLen = Math.hypot(tx, tz) || 1;
          const sinT = Math.sin(lockUnit.vehicle.yaw);
          const cosT = Math.cos(lockUnit.vehicle.yaw);
          const lFwd = (tx * sinT + tz * cosT) / tLen;
          const lRight = (tx * cosT - tz * sinT) / tLen;
          if (lFwd > 0.58 && Math.abs(lFwd) >= Math.abs(lRight)) lockTargetWeakZone = 'front';
          else if (lFwd < -0.58 && Math.abs(lFwd) >= Math.abs(lRight)) lockTargetWeakZone = 'rear';
          else lockTargetWeakZone = 'side';
        }
        return {
          lockTargetName: lockUnit && lockUnit.alive && lockProg > 0.04 ? lockUnit.profile.name : null,
          lockProgress: lockProg,
          lockSecondsLeft: lockProg >= 0.99 ? 0 : Math.max(0, (1 - lockProg) / rate),
          lockStationary: lockStat,
          lockPrecisionPct: computeLockPrecisionPct(this.vehicle.speedAbs),
          lockQueuedWeapon: playerUnit?.lockQueuedWeapon ?? null,
          lockScreenX: sx,
          lockScreenY: sy,
          lockOnScreen: onScreen,
          lockStage,
          lockRangeM,
          lockTargetHpPct,
          lockTargetWeakZone,
          incomingMissileLock:
            this.combat.isPlayerLockedByEnemy() || this.combat.hasIncomingRocketOnPlayer(),
          lastHitZone: playerUnit?.lastHitZone ?? null,
          lastHitZoneTimer: playerUnit?.lastHitZoneTimer ?? 0,
        };
      })(),
      ...(() => {
        if (!this.gunnerMode) {
          return {
            gunnerMode: false,
            gunnerZoom: this.gunnerZoom,
            gunnerTrackLock: false,
            gunnerWorldYawDeg: 0,
            gunnerTurretRelDeg: 0,
            gunnerPitchDeg: 0,
            gunnerLeadReady: false,
            gunnerTargets: [] as GunnerTargetMarker[],
          };
        }
        const bSpeed = this.combat.getPlayerBulletSpeed();
        const enemies = this.combat.getEnemyUnitsForPlayer();
        const markers: GunnerTargetMarker[] = [];
        let leadReady = false;
        this.camera.updateMatrixWorld();

        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          const dx = e.vehicle.posX - this.vehicle.posX;
          const dz = e.vehicle.posZ - this.vehicle.posZ;
          const distM = Math.round(Math.hypot(dx, dz));
          if (distM > 420) continue;

          // Project enemy hull center
          _camTarget.set(e.vehicle.posX, e.vehicle.posY + 1.15, e.vehicle.posZ).project(this.camera);
          if (_camTarget.z > 1) continue;
          const sx = _camTarget.x * 0.5 + 0.5;
          const sy = -_camTarget.y * 0.5 + 0.5;
          if (sx < -0.1 || sx > 1.1 || sy < -0.1 || sy > 1.1) continue;

          // Compute genuine 3D ballistic predictive lead intercept!
          const tFlight = distM / Math.max(40, bSpeed);
          const leadWorldX = e.vehicle.posX + e.vehicle.velX * tFlight;
          const leadWorldY = e.vehicle.posY + 1.05 + e.vehicle.velY * tFlight * 0.45;
          const leadWorldZ = e.vehicle.posZ + e.vehicle.velZ * tFlight;
          _camDesired.set(leadWorldX, leadWorldY, leadWorldZ).project(this.camera);
          const lx = _camDesired.z <= 1 ? _camDesired.x * 0.5 + 0.5 : sx;
          const ly = _camDesired.z <= 1 ? -_camDesired.y * 0.5 + 0.5 : sy;

          // Exposed armor zone facing player
          const tLen = Math.hypot(dx, dz) || 1;
          const sinT = Math.sin(e.vehicle.yaw);
          const cosT = Math.cos(e.vehicle.yaw);
          const lFwd = ((-dx) * sinT + (-dz) * cosT) / tLen;
          const lRight = ((-dx) * cosT - (-dz) * sinT) / tLen;
          let weakZone: 'front' | 'rear' | 'side' = 'side';
          if (lFwd > 0.58 && Math.abs(lFwd) >= Math.abs(lRight)) weakZone = 'front';
          else if (lFwd < -0.58 && Math.abs(lFwd) >= Math.abs(lRight)) weakZone = 'rear';

          const isLocked = playerUnit?.lockTargetId === e.profile.id;
          const lockPct = isLocked ? Math.round((playerUnit?.lockProgress ?? 0) * 100) : 0;
          const aligned = Math.hypot(lx - 0.5, ly - 0.5) < 0.048;
          if (aligned) leadReady = true;

          markers.push({
            id: e.profile.id,
            name: e.profile.name,
            team: e.profile.team,
            screenX: sx,
            screenY: sy,
            leadX: lx,
            leadY: ly,
            leadSec: Number(tFlight.toFixed(2)),
            distM,
            speedKmh: Math.round(e.vehicle.speedAbs * 3.6),
            hpPct: Math.round((e.hp / e.maxHp) * 100),
            weakZone,
            isLocked,
            lockPct,
            hasLineOfSight: this.combat.hasLineOfSightPublic(
              this.terrain,
              this.vehicle.posX,
              this.vehicle.posY + 1.9,
              this.vehicle.posZ,
              e.vehicle.posX,
              e.vehicle.posY + 0.9,
              e.vehicle.posZ,
            ),
            alignedOnLead: aligned,
          });
        }
        markers.sort((a, b) => a.distM - b.distM);

        const normDeg = (rad: number) => (((rad * 180) / Math.PI) % 360 + 360) % 360;
        let relDeg = (((this.gunnerWorldYaw - this.vehicle.yaw) * 180) / Math.PI) % 360;
        if (relDeg > 180) relDeg -= 360;
        if (relDeg < -180) relDeg += 360;

        return {
          gunnerMode: true,
          gunnerZoom: this.gunnerZoom,
          gunnerTrackLock: this.gunnerTrackLock,
          gunnerWorldYawDeg: Math.round(normDeg(this.gunnerWorldYaw)),
          gunnerTurretRelDeg: Math.round(relDeg),
          gunnerPitchDeg: Math.round((this.gunnerPitch * 180) / Math.PI),
          gunnerLeadReady: leadReady,
          gunnerTargets: markers,
        };
      })(),
      scoreboard: this.combat.getScoreboard(
        new Map(this.rivalStates.map((r) => [r.id, { role: r.role, aiMode: r.aiMode }])),
      ),
      gunnerStation: (() => {
        if (!this.gunnerMode) return null;
        // The gunner sight sits at screen centre: pick the station closest to it on screen
        let best: { id: number; sx: number; sy: number; d: number } | null = null;
        for (const c of this.combat.getStationCenters()) {
          const distM = Math.hypot(c.x - this.vehicle.posX, c.z - this.vehicle.posZ);
          if (distM > 650) continue;
          _camTarget.set(c.x, c.y + 3.5, c.z).project(this.camera);
          if (_camTarget.z > 1) continue;
          const sx = _camTarget.x * 0.5 + 0.5;
          const sy = -_camTarget.y * 0.5 + 0.5;
          const d = Math.hypot(sx - 0.5, sy - 0.5);
          // Larger and nearer stations can be picked further from the crosshair
          const tol = Math.min(0.2, 0.05 + (c.radius / Math.max(20, distM)) * 0.9);
          if (d > tol) continue;
          if (!best || d < best.d) best = { id: c.id, sx, sy, d };
        }
        if (!best) return null;
        const stats = this.combat.getStationFullStats(best.id, this.vehicle.posX, this.vehicle.posZ);
        return stats ? { ...stats, screenX: best.sx, screenY: best.sy } : null;
      })(),
      garage: this.combat.getPlayerGarageState(),
      driveMode: this.isDriveMode(),
      battle: (() => {
        const pu = this.combat.getUnit(0);
        const units = this.combat.getUnits();
        return {
          alphaMomentum: Math.round(this.combat.teamMomentum.alpha),
          bravoMomentum: Math.round(this.combat.teamMomentum.bravo),
          playerPower: pu?.powerRating ?? 0,
          groupAllies: pu?.groupAllies ?? 0,
          groupEnemies: pu?.groupEnemies ?? 0,
          allyPower: Math.round(pu?.groupAllyPower ?? 0),
          enemyPower: Math.round(pu?.groupEnemyPower ?? 0),
          attackMult: pu ? Math.round(this.combat.getAttackMultiplier(pu) * 100) / 100 : 1,
          lockdownCooldown: Math.ceil(this.combat.getLockdownCooldown()),
          lockdownCooldownMax: this.combat.getLockdownCooldownMax(),
          lockdownActive: units.filter((u) => u.lockdownTimer > 0).length,
          lockdownCombo: pu?.lockdownCombo ?? 0,
          teamSize: this.matchConfig.teamSize,
          postures: getTeamPostures(this.rivalStates),
        };
      })(),
      currentWorldId: this.currentWorldId,
      currentWorldCode: getWorldById(this.currentWorldId).code,
      currentWorldName: getWorldById(this.currentWorldId).name,
      superCarName: getWorldById(this.currentWorldId).superCar.name,
      superCarWeapon: getWorldById(this.currentWorldId).superCar.weaponName,
      superCarAccentHex: getWorldById(this.currentWorldId).superCar.accentHex,
      inHealingGarage: this.inHealingGarage,
      inTerraceView: this.inTerraceView,
      thermalHeatPct: Math.round(this.thermalHeat),
      overdrivePct: Math.round(this.overdrivePct),
      slipstreamActive: this.slipstreamActive,
      relaySignalPct: Math.round(this.relaySignalPct),
      rehabAirPct: Math.round(this.rehabAirPct),
      portalChargePct: Math.round(this.portalChargePct),
      superView: this.superView,
      fullStopLock: this.fullStopLock,
      garageLiftHeight: Math.round(this.garageLiftHeight * 100) / 100,
      ...(() => {
        const gSnap = this.gfx.snapshot(this.activePixelRatio);
        return {
          gfxFps: gSnap.fps,
          gfxTier: gSnap.tier,
          gfxTierLabel: gSnap.tierLabel,
          gfxAuto: gSnap.auto,
          gfxDpr: gSnap.dpr,
          gfxLayers: gSnap.layers,
        };
      })(),
    };

    this.callbacks.onTelemetry(snap);
  }

  public dispose(): void {
    setCustomParticleSink(null);
    setPlatformSampler(null);
    this.gpuBursts?.dispose();
    this.unitOverlays?.dispose();
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.clearHeldInputs);
    if (this.contextLostTimer !== null) {
      window.clearTimeout(this.contextLostTimer);
      this.contextLostTimer = null;
    }
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.combat.dispose();
    this.audio.dispose();
    this.world.dispose();
    this.buggy.dispose();
    this.rivalRigs.forEach((rig) => rig.dispose());
    this.superCarRig?.dispose();
    this.superCarHaloGeo?.dispose();
    this.superCarHaloMat?.dispose();
    this.fullStopShieldGeo?.dispose();
    this.fullStopShieldMat?.dispose();
    this.cubeRT.dispose();
    this.textures.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.trackGeo.dispose();
    this.trackMat.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
