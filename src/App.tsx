import { useCallback, useEffect, useRef, useState } from 'react';
import { Hud } from './components/Hud';
import { PauseModal } from './components/PauseModal';
import { TitleOverlay } from './components/TitleOverlay';
import { SeedEditor } from './components/SeedEditor';
import { DEFAULT_MATCH_CONFIG, type MatchConfig } from './game/matchConfig';
import { SUPER_ROCKET_COOLDOWN, TEAM_TARGET_SCORE, createInitialParts } from './game/combat';
import { AimDuneEngine } from './game/engine';
import type { GraphicsLayerKey } from './game/graphicsGovernor';
import type { TerrainData } from './game/terrain';
import type {
  CameraMode,
  GameState,
  InputState,
  StationType,
  SupportOrder,
  TelemetrySnapshot,
  TimeOfDayMode,
  WeatherMode,
  WheelActionMode,
} from './game/types';

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  speedKmh: 0,
  gear: '1',
  rpm: 1080,
  rpmNorm: 0.12,
  gates: 0,
  totalGates: 15,
  elapsed: 0,
  airHeight: 0,
  maxAir: 0,
  altitude: 3,
  headingDeg: 0,
  surface: 'sand',
  surfaceLabel: 'Soft Sand',
  tractionPct: 68,
  slipPct: 0,
  wetnessPct: 4,
  weather: 'clear',
  weatherMode: 'auto',
  windKmh: 8,
  cameraMode: 'chase',
  seed: 202607,
  suspension: [35, 35, 35, 35],
  wheelSurfaces: ['sand', 'sand', 'sand', 'sand'],
  activeDaemons: 50,
  liveParticles: 0,
  daemons: [],
  playerX: 0,
  playerZ: 0,
  playerYaw: 0,
  gateX: 2,
  gateZ: 46,
  gateDist: 46,
  trajectoryDropDist: 0,
  airborne: false,
  inverted: false,
  rollDeg: 0,
  slopeDeg: 0,
  dustSplat: 0,
  mudSplat: 0,
  waterSplat: 0,
  snowSplat: 0,
  timeHour: 10.6,
  timeMode: 'auto',
  isNight: false,
  lightsOn: false,
  rivals: [],
  playerTeam: 'alpha',
  teamScores: { alpha: 0, bravo: 0 },
  teamStations: { alpha: 0, bravo: 0 },
  teamTargetScore: TEAM_TARGET_SCORE,
  winnerTeam: null,
  hp: 400,
  maxHp: 400,
  kills: 0,
  deaths: 0,
  playerCaptures: 0,
  playerPoints: 0,
  aliveCount: 12,
  powerCooldown: 0,
  powerMaxCooldown: 5.5,
  powerWeaponName: 'Napalm Nova',
  superRocketCooldown: 0,
  superRocketMaxCooldown: SUPER_ROCKET_COOLDOWN,
  autoFire: true,
  ejected: false,
  crewReturningCount: 0,
  parts: createInitialParts(),
  cratersCount: 0,
  killFeed: [],
  weaponTier: 1,
  upgradeLevel: 0,
  moduleLevels: { sides: 0, front: 0, back: 0, top: 0, gunner: 0 },
  stationLevels: {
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
  domeProtected: false,
  stationaryArmorActive: false,
  stations: [],
  statusBanner: null,
  ctf: {
    flagState: 'center',
    carrierId: null,
    carrierName: null,
    carrierTeam: null,
    flagX: -24,
    flagZ: -152,
    alphaFieldFlag: {
      side: 'alpha',
      state: 'home',
      carrierId: null,
      carrierName: null,
      carrierTeam: null,
      padX: -24,
      padY: 18.2,
      padZ: -152,
      x: -24,
      z: -152,
    },
    bravoFieldFlag: {
      side: 'bravo',
      state: 'home',
      carrierId: null,
      carrierName: null,
      carrierTeam: null,
      padX: 24,
      padY: 18.2,
      padZ: 152,
      x: 24,
      z: 152,
    },
    alphaBase: { x: 0, y: 12.8, z: -238, width: 34, depth: 20, flagX: 0, flagZ: -238, radius: 13.0 },
    bravoBase: { x: 0, y: 12.8, z: 238, width: 34, depth: 20, flagX: 0, flagZ: 238, radius: 13.0 },
    centerX: 0,
    centerZ: 0,
  },
  screenFlags: [],
  droneActive: false,
  droneTimeLeft: 0,
  tireSlowLeft: 0,
  rolloverRecoveryLeft: 0,
  gunnerBoostPct: 0,
  rocketBoostPct: 0,
  speedBoostPct: 0,
  gunsLevel: 0,
  wheelsLevel: 0,
  multishotLevel: 0,
  jumpLevel: 0,
  gunsBoostPct: 0,
  wheelsBoostPct: 0,
  multishotCount: 1,
  jumpBoostPct: 0,
  shieldLevel: 0,
  reloadLevel: 0,
  magnetLevel: 0,
  regenLevel: 0,
  shieldReducePct: 0,
  reloadBoostPct: 0,
  magnetBoostPct: 0,
  regenPerSec: 0,
  empLevel: 0,
  critLevel: 0,
  blastLevel: 0,
  empDisruptPct: 0,
  critBoostPct: 0,
  blastBoostPct: 0,
  superTitanLevel: 0,
  superHyperLevel: 0,
  superRailLevel: 0,
  superNovaLevel: 0,
  supportOrder: 'free',
  supportCount: 0,
  totalUnits: 12,
  circleLockActive: false,
  activeWaypoints: [],
  screenWaypoints: [],
  baseHealing: false,
  chargingStationType: null,
  chargingStationName: null,
  chargingStationPct: 0,
  chargingTargetLevel: 0,
  chargingDurationSec: 0,
  lastPowerUp: null,
  lockTargetId: null,
  aimAccuracyPct: 100,
  aimPenaltyPct: 0,
  aimStationary: true,
  lockTargetName: null,
  lockProgress: 0,
  lockSecondsLeft: 0,
  lockStationary: true,
  lockPrecisionPct: 99,
  lockQueuedWeapon: null,
  lockScreenX: 0.5,
  lockScreenY: 0.5,
  lockOnScreen: false,
  lockStage: 'acquiring',
  lockRangeM: 0,
  lockTargetHpPct: 0,
  lockTargetWeakZone: null,
  incomingMissileLock: false,
  lastHitZone: null,
  lastHitZoneTimer: 0,
  gunnerMode: false,
  gunnerZoom: 1,
  gunnerTrackLock: false,
  gunnerWorldYawDeg: 0,
  gunnerTurretRelDeg: 0,
  gunnerPitchDeg: 0,
  gunnerLeadReady: false,
  gunnerTargets: [],
  scoreboard: [],
};

function readBestGates(): number {
  try {
    return Number(localStorage.getItem('aim_dune_best_gates') ?? '0') || 0;
  } catch {
    return 0;
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AimDuneEngine | null>(null);

  const [gameState, setGameState] = useState<GameState>('title');
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [terrainData, setTerrainData] = useState<TerrainData | null>(null);
  const [audioOn, setAudioOn] = useState(false);
  const [audioVol, setAudioVol] = useState(0.72);
  const [sfxVol, setSfxVol] = useState(0.85);
  const [radarOn, setRadarOn] = useState(true);
  const [bestGates, setBestGates] = useState<number>(() => readBestGates());
  const [contextLost, setContextLost] = useState(false);
  const [matchConfig, setMatchConfig] = useState<MatchConfig>(DEFAULT_MATCH_CONFIG);
  const [editorOpen, setEditorOpen] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const seedParam = Number(params.get('seed'));
    const initialSeed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : 202607;
    const autoStart = params.get('autostart') === '1';

    const engine = new AimDuneEngine(container, initialSeed, {
      onTelemetry: (snap) => {
        setTelemetry(snap);
        setBestGates((prev) => {
          if (snap.gates > prev) {
            try {
              localStorage.setItem('aim_dune_best_gates', String(snap.gates));
            } catch {
              // ignore storage failures
            }
            return snap.gates;
          }
          return prev;
        });
      },
      onGameStateChange: (next) => {
        setGameState(next);
        if (next === 'paused' || next === 'title') {
          setAudioOn(false);
        }
      },
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
    });

    engineRef.current = engine;
    if (params.get('debug') === '1') (window as unknown as { __engine?: AimDuneEngine }).__engine = engine;
    setTerrainData(engine.getTerrainData());
    setMatchConfig(engine.getMatchConfig());
    document.body.dataset.state = autoStart ? 'playing' : 'title';

    if (autoStart) {
      engine.startGame(false);
      setAudioOn(false);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startGame();
    setAudioOn(engineRef.current?.isAudioEnabled() ?? false);
  }, []);

  const handleWeatherChange = useCallback((mode: WeatherMode) => {
    engineRef.current?.setWeatherMode(mode);
  }, []);

  const handleRegenerateSeed = useCallback(() => {
    const nextSeed = Math.floor(10000 + Math.random() * 899999);
    engineRef.current?.regenerateTerrain(nextSeed);
    setTerrainData(engineRef.current?.getTerrainData() ?? null);
    if (engineRef.current) setMatchConfig(engineRef.current.getMatchConfig());
  }, []);

  const handleMatchConfigChange = useCallback((cfg: MatchConfig) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.applyMatchConfig(cfg);
    setTerrainData(eng.getTerrainData());
    setMatchConfig(eng.getMatchConfig());
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  const handleSetCamera = useCallback((mode: CameraMode) => {
    engineRef.current?.setCameraMode(mode);
  }, []);

  const handleToggleAudio = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const next = !eng.isAudioEnabled();
    eng.setAudioEnabled(next);
    setAudioOn(next);
  }, []);

  const handleReset = useCallback(() => {
    engineRef.current?.resetVehicle();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleDaemon = useCallback((id: number, active: boolean) => {
    engineRef.current?.setDaemonActive(id, active);
  }, []);

  const handleTouchInput = useCallback((key: keyof InputState, val: number) => {
    engineRef.current?.setTouchInput(key, val);
  }, []);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.setGameState('title');
  }, []);

  const handleSetTimeMode = useCallback((mode: TimeOfDayMode) => {
    engineRef.current?.setTimeMode(mode);
  }, []);

  const handleToggleLights = useCallback(() => {
    engineRef.current?.toggleLights();
  }, []);

  const handleFirePower = useCallback(() => {
    engineRef.current?.firePowerWeapon();
  }, []);

  const handleFireSuper = useCallback(() => {
    engineRef.current?.fireSuperRocket();
  }, []);

  const handleToggleAutoFire = useCallback(() => {
    engineRef.current?.toggleAutoFire();
  }, []);

  const handleRematch = useCallback(() => {
    engineRef.current?.rematch();
  }, []);

  const handleSkipDrone = useCallback(() => {
    engineRef.current?.skipDrone();
  }, []);

  const handleAudioVolChange = useCallback((v: number) => {
    setAudioVol(v);
    engineRef.current?.setMasterVolume(v);
  }, []);

  const handleSfxVolChange = useCallback((v: number) => {
    setSfxVol(v);
    engineRef.current?.setSfxVolume(v);
  }, []);

  const handleToggleRadar = useCallback(() => {
    setRadarOn((prev) => !prev);
  }, []);

  const handleToggleGunner = useCallback(() => {
    engineRef.current?.toggleGunnerMode();
  }, []);

  const handleSetGunnerZoom = useCallback((z: 1 | 2 | 4 | 6) => {
    engineRef.current?.setGunnerZoom(z);
  }, []);

  const handleToggleGunnerTrackLock = useCallback(() => {
    engineRef.current?.toggleGunnerTrackLock();
  }, []);

  const handleSetGunnerManualFire = useCallback((active: boolean) => {
    engineRef.current?.setGunnerManualFire(active);
  }, []);

  const handleCallSupport = useCallback(() => {
    engineRef.current?.callSupport();
  }, []);

  const handleSetSupportOrder = useCallback((order: SupportOrder) => {
    engineRef.current?.setSupportOrder(order);
  }, []);

  const handleToggleWaypoint = useCallback((type: StationType, color: string, label: string) => {
    engineRef.current?.toggleStationWaypoint(type, color, label);
  }, []);

  const handleWarpWorld = useCallback((worldId: number) => {
    engineRef.current?.warpToWorld(worldId);
    setTerrainData(engineRef.current?.getTerrainData() ?? null);
  }, []);

  const handleWarpGarage = useCallback(() => {
    engineRef.current?.warpToGarage();
  }, []);

  const handleExitGarage = useCallback(() => {
    engineRef.current?.exitGarage();
  }, []);

  const handleToggleSuperView = useCallback(() => {
    engineRef.current?.toggleSuperView();
  }, []);

  const handleSetGfxAuto = useCallback((auto: boolean) => {
    engineRef.current?.setGraphicsAuto(auto);
  }, []);

  const handleSetGfxTier = useCallback((tier: number) => {
    engineRef.current?.setGraphicsTier(tier);
  }, []);

  const handleSetGfxLayer = useCallback((key: GraphicsLayerKey, enabled: boolean) => {
    engineRef.current?.setGraphicsLayer(key, enabled);
  }, []);

  const handleSetGaragePick = useCallback((pick: StationType | 'auto') => {
    engineRef.current?.setGaragePick(pick);
  }, []);

  const handleTeamLockdown = useCallback(() => {
    engineRef.current?.triggerTeamLockdown();
  }, []);

  const handleToggleFullStopLock = useCallback(() => {
    engineRef.current?.toggleFullStopLock();
  }, []);

  const handleSetWheelMode = useCallback((mode: WheelActionMode) => {
    engineRef.current?.setWheelMode(mode);
  }, []);

  const handleTriggerNuke = useCallback(() => {
    engineRef.current?.triggerNuke();
  }, []);

  const handleCycleNukeTarget = useCallback((dir: 1 | -1 = 1) => {
    engineRef.current?.cycleNukeTarget(dir);
  }, []);

  const handleCancelNuke = useCallback(() => {
    engineRef.current?.cancelNukeLock();
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#14110f]">
      {/* Isolated WebGL mount container */}
      <div
        ref={mountRef}
        data-testid="aim-dune-canvas"
        className="absolute inset-0 w-full h-full"
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14110f] p-6 text-center">
          <div className="max-w-sm border border-[rgba(255,255,255,0.16)] bg-[#1f1a16] p-6">
            <h1 className="font-display text-xl font-bold text-[#f4efe8]">
              Graphics context lost
            </h1>
            <p className="mt-2 text-sm text-[rgba(244,239,232,0.72)]">
              Reload the page to restore the 3D terrain engine.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 cursor-pointer bg-[#ff6b2b] text-[#14100d] font-bold px-5 py-2.5 text-xs uppercase tracking-wider"
            >
              Reload
            </button>
          </div>
        </div>
      )}

      {gameState === 'title' && (
        <TitleOverlay
          seed={telemetry.seed}
          weatherMode={telemetry.weatherMode}
          onStart={handleStart}
          onWeatherChange={handleWeatherChange}
          onRegenerateSeed={handleRegenerateSeed}
          matchConfig={matchConfig}
          onMatchConfigChange={handleMatchConfigChange}
          onOpenEditor={() => setEditorOpen(true)}
        />
      )}

      {gameState === 'title' && editorOpen && (
        <SeedEditor
          config={matchConfig}
          onClose={() => setEditorOpen(false)}
          onApply={(cfg) => {
            handleMatchConfigChange(cfg);
            setEditorOpen(false);
          }}
        />
      )}

      {gameState === 'playing' && (
        <Hud
          telemetry={telemetry}
          terrain={terrainData}
          audioOn={audioOn}
          audioVol={audioVol}
          sfxVol={sfxVol}
          radarOn={radarOn}
          onAudioVolChange={handleAudioVolChange}
          onSfxVolChange={handleSfxVolChange}
          onToggleRadar={handleToggleRadar}
          onCycleCamera={handleCycleCamera}
          onSetCamera={handleSetCamera}
          onSetWeather={handleWeatherChange}
          onSetTimeMode={handleSetTimeMode}
          onToggleLights={handleToggleLights}
          onToggleAudio={handleToggleAudio}
          onReset={handleReset}
          onPause={handlePause}
          onRegenerateSeed={handleRegenerateSeed}
          onToggleDaemon={handleToggleDaemon}
          onTouchInput={handleTouchInput}
          onFirePower={handleFirePower}
          onFireSuper={handleFireSuper}
          onToggleAutoFire={handleToggleAutoFire}
          onRematch={handleRematch}
          onSkipDrone={handleSkipDrone}
          onToggleGunner={handleToggleGunner}
          onSetGunnerZoom={handleSetGunnerZoom}
          onToggleGunnerTrackLock={handleToggleGunnerTrackLock}
          onSetGunnerManualFire={handleSetGunnerManualFire}
          onCallSupport={handleCallSupport}
          onSetSupportOrder={handleSetSupportOrder}
          onToggleWaypoint={handleToggleWaypoint}
          onWarpWorld={handleWarpWorld}
          onWarpGarage={handleWarpGarage}
          onExitGarage={handleExitGarage}
          onToggleSuperView={handleToggleSuperView}
          onSetGfxAuto={handleSetGfxAuto}
          onSetGfxTier={handleSetGfxTier}
          onSetGfxLayer={handleSetGfxLayer}
          onToggleFullStopLock={handleToggleFullStopLock}
          onTeamLockdown={handleTeamLockdown}
          onSetGaragePick={handleSetGaragePick}
          onSetWheelMode={handleSetWheelMode}
          onTriggerNuke={handleTriggerNuke}
          onCycleNukeTarget={handleCycleNukeTarget}
          onCancelNuke={handleCancelNuke}
        />
      )}

      {gameState === 'paused' && (
        <PauseModal
          gates={telemetry.gates}
          maxAir={telemetry.maxAir}
          elapsed={telemetry.elapsed}
          bestGates={bestGates}
          audioVol={audioVol}
          sfxVol={sfxVol}
          radarOn={radarOn}
          autoAimOn={telemetry.autoFire}
          onAudioVolChange={handleAudioVolChange}
          onSfxVolChange={handleSfxVolChange}
          onToggleRadar={handleToggleRadar}
          onToggleAutoAim={handleToggleAutoFire}
          onResume={handlePause}
          onRestart={() => {
            handleReset();
            handlePause();
          }}
          onNewTerrain={() => {
            handleRegenerateSeed();
            handleStart();
          }}
          onTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}
