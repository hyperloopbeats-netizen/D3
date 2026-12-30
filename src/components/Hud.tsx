import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Camera,
  CloudRain,
  CloudSnow,
  Compass,
  Crosshair,
  Eye,
  Flag,
  FlagOff,
  Flame,
  Globe,
  Home,
  Layers,
  Lightbulb,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Orbit,
  Pause,
  Radiation,
  Rocket,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sun,
  Sunrise,
  Sunset,
  Target,
  Trophy,
  UserPlus,
  Volume2,
  VolumeX,
  Wind,
  X,
  Users,
} from 'lucide-react';
import type { TerrainData } from '../game/terrain';
import {
  type CameraMode,
  type InputState,
  type PowerUpEvent,
  type StationType,
  type SupportOrder,
  type TelemetrySnapshot,
  type TimeOfDayMode,
  type WeatherMode,
  type WheelActionMode,
} from '../game/types';
import { CarHealthMap, getHitHeatColor } from './CarHealthMap';
import { GunnerOpticHud } from './GunnerOpticHud';
import { KillAssetBadge } from './KillAssetBadge';
import { LensEffects } from './LensEffects';
import { MatchScreen } from './MatchScreen';
import { Mp3Player } from './Mp3Player';
import type { GraphicsLayerKey } from '../game/graphicsGovernor';
import { PowerWheel, getPowerUpMeta } from './PowerWheel';
import { SuperMapAtlas } from './SuperMapAtlas';

interface HudProps {
  telemetry: TelemetrySnapshot;
  terrain: TerrainData | null;
  audioOn: boolean;
  audioVol: number;
  sfxVol: number;
  radarOn: boolean;
  onAudioVolChange: (v: number) => void;
  onSfxVolChange: (v: number) => void;
  onToggleRadar: () => void;
  onCycleCamera: () => void;
  onSetCamera: (mode: CameraMode) => void;
  onSetWeather: (mode: WeatherMode) => void;
  onSetTimeMode: (mode: TimeOfDayMode) => void;
  onToggleLights: () => void;
  onToggleAudio: () => void;
  onReset: () => void;
  onPause: () => void;
  onRegenerateSeed: () => void;
  onToggleDaemon: (id: number, active: boolean) => void;
  onTouchInput: (key: keyof InputState, val: number) => void;
  onFirePower: () => void;
  onFireSuper: () => void;
  onToggleAutoFire: () => void;
  onRematch: () => void;
  onSkipDrone: () => void;
  onToggleGunner: () => void;
  onSetGunnerZoom: (z: 1 | 2 | 4 | 6) => void;
  onToggleGunnerTrackLock: () => void;
  onSetGunnerManualFire: (active: boolean) => void;
  onCallSupport: () => void;
  onSetSupportOrder: (order: SupportOrder) => void;
  onToggleWaypoint: (type: StationType, color: string, label: string) => void;
  onWarpWorld?: (worldId: number) => void;
  onWarpGarage?: () => void;
  onExitGarage?: () => void;
  onToggleSuperView?: () => void;
  onSetGfxAuto?: (auto: boolean) => void;
  onSetGfxTier?: (tier: number) => void;
  onSetGfxLayer?: (key: GraphicsLayerKey, enabled: boolean) => void;
  onToggleFullStopLock?: () => void;
  onTeamLockdown?: () => void;
  onSetGaragePick?: (pick: StationType | 'auto') => void;
  onSetWheelMode?: (mode: WheelActionMode) => void;
  onTriggerNuke?: () => void;
  onCycleNukeTarget?: (dir?: 1 | -1) => void;
  onCancelNuke?: () => void;
}

const CAM_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  cockpit: 'Cockpit',
  hood: 'Hood',
  orbit: 'Orbit',
};

const WEATHER_ORDER: WeatherMode[] = ['auto', 'clear', 'dust', 'rain', 'snow'];
const TIME_MODES: TimeOfDayMode[] = ['auto', 'dawn', 'noon', 'sunset', 'night'];

function formatSolarClock(hourRaw: number): string {
  const hTotal = ((hourRaw % 24) + 24) % 24;
  const h = Math.floor(hTotal);
  const m = Math.floor((hTotal - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function partColor(pct: number): string {
  return getHitHeatColor(pct);
}

type MinimapCache = {
  terrain: TerrainData;
  circular: boolean;
  canvas: HTMLCanvasElement;
};

type RadarZoomMode = 'close' | 'mid' | 'full';

const RADAR_ZOOM_RADIUS: Record<RadarZoomMode, number> = {
  close: 180,
  mid: 380,
  full: 0, // 0 = full world fit
};

const RADAR_ZOOM_LABEL: Record<RadarZoomMode, string> = {
  close: '180M',
  mid: '380M',
  full: 'ALL',
};

function formatChargeDuration(sec: number): string {
  if (sec <= 0) return '0s';
  if (sec < 10) return `${sec.toFixed(1)}s`;
  return `${Math.round(sec)}s`;
}

function getTerrainMapCanvas(
  terrain: TerrainData,
  circularRadar: boolean,
  cacheRef: { current: MinimapCache | null },
): HTMLCanvasElement {
  if (
    cacheRef.current &&
    cacheRef.current.terrain === terrain &&
    cacheRef.current.circular === circularRadar
  ) {
    return cacheRef.current.canvas;
  }

  const size = 384;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d')!;
  const img = octx.createImageData(size, size);
  const gs = terrain.gridSize;

  for (let py = 0; py < size; py++) {
    const gz = Math.min(gs - 1, Math.floor((py / size) * (gs - 1)));
    const gzUp = Math.max(0, gz - 1);
    for (let px = 0; px < size; px++) {
      const gx = Math.min(gs - 1, Math.floor((px / size) * (gs - 1)));
      const gxLeft = Math.max(0, gx - 1);
      const idx = gz * gs + gx;
      const surf = terrain.surfaces[idx];
      const height = terrain.heights[idx];
      const road = terrain.roadMask[idx];
      // Directional relief hillshade + crisp topographic elevation contour lines
      const dhx = height - terrain.heights[gz * gs + gxLeft];
      const dhz = height - terrain.heights[gzUp * gs + gx];
      const hill = Math.max(0.68, Math.min(1.28, 0.96 - (dhx + dhz) * 0.14));
      const contourBand = Math.abs((height % 10) - 5);
      const contour = contourBand < 0.38 ? 1.18 : 1.0;

      let r = 20;
      let g = 52;
      let b = 46;
      if (circularRadar) {
        const shade = Math.max(0.5, Math.min(1.42, (0.72 + height * 0.012) * hill * contour));
        if (surf === 0) { r = 42; g = 88; b = 74; } // cliff/rock
        else if (surf === 2) { r = 24; g = 84; b = 58; } // grass
        else if (surf === 3) { r = 34; g = 54; b = 42; } // mud
        else if (surf === 4) { r = 18; g = 88; b = 122; } // water
        else if (surf === 5) { r = 52; g = 84; b = 70; } // gravel
        else if (surf === 6) { r = 104; g = 148; b = 140; } // snow
        else { r = 24; g = 66; b = 56; } // sand
        if (road > 0.3 && surf !== 4) { r = 82; g = 148; b = 120; }
        const p = (py * size + px) * 4;
        img.data[p] = Math.min(255, Math.round(r * shade));
        img.data[p + 1] = Math.min(255, Math.round(g * shade));
        img.data[p + 2] = Math.min(255, Math.round(b * shade));
        img.data[p + 3] = 255;
      } else {
        const shade = Math.max(0.55, Math.min(1.3, (0.78 + height * 0.012) * hill * contour));
        r = 166; g = 132; b = 92;
        if (surf === 0) { r = 126; g = 82; b = 52; }
        else if (surf === 2) { r = 58; g = 116; b = 52; }
        else if (surf === 3) { r = 68; g = 48; b = 34; }
        else if (surf === 4) { r = 30; g = 112; b = 148; }
        else if (surf === 5) { r = 118; g = 84; b = 60; }
        else if (surf === 6) { r = 204; g = 218; b = 230; }
        if (road > 0.3 && surf !== 4) { r = 222; g = 152; b = 88; }
        const p = (py * size + px) * 4;
        img.data[p] = Math.min(255, Math.round(r * shade));
        img.data[p + 1] = Math.min(255, Math.round(g * shade));
        img.data[p + 2] = Math.min(255, Math.round(b * shade));
        img.data[p + 3] = 255;
      }
    }
  }
  octx.putImageData(img, 0, 0);

  // Secondary trails baked neatly onto cached terrain canvas
  if (terrain.secondaryRoadPoints.length > 1) {
    octx.strokeStyle = circularRadar
      ? 'rgba(130, 250, 198, 0.36)'
      : 'rgba(255, 224, 158, 0.58)';
    octx.lineWidth = 2.0;
    octx.beginPath();
    terrain.secondaryRoadPoints.forEach((pt, idx) => {
      const rx = ((pt.x + terrain.halfSize) / terrain.worldSize) * size;
      const ry = ((pt.z + terrain.halfSize) / terrain.worldSize) * size;
      if (idx === 0) octx.moveTo(rx, ry);
      else octx.lineTo(rx, ry);
    });
    octx.stroke();
  }

  cacheRef.current = { terrain, circular: circularRadar, canvas: off };
  return off;
}

function drawTacticalMinimap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  terrain: TerrainData,
  telemetry: TelemetrySnapshot,
  cacheRef: { current: MinimapCache | null },
  circularRadar = false,
  zoomMode: RadarZoomMode = 'full',
  headingUp = false,
): void {
  const baseCanvas = getTerrainMapCanvas(terrain, circularRadar, cacheRef);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const rMax = Math.min(w, h) * 0.5 - 4;
  const viewRadius =
    circularRadar && RADAR_ZOOM_RADIUS[zoomMode] > 0
      ? RADAR_ZOOM_RADIUS[zoomMode]
      : terrain.halfSize;
  const scale = circularRadar && RADAR_ZOOM_RADIUS[zoomMode] > 0
    ? rMax / viewRadius
    : Math.min(w, h) / terrain.worldSize;
  const centerX = circularRadar && RADAR_ZOOM_RADIUS[zoomMode] > 0 ? telemetry.playerX : 0;
  const centerZ = circularRadar && RADAR_ZOOM_RADIUS[zoomMode] > 0 ? telemetry.playerZ : 0;
  const rotAngle = circularRadar && headingUp ? telemetry.playerYaw - Math.PI : 0;
  const cosA = Math.cos(rotAngle);
  const sinA = Math.sin(rotAngle);

  const project = (wx: number, wz: number): [number, number] => {
    const dx = (wx - centerX) * scale;
    const dz = (wz - centerZ) * scale;
    const rx = dx * cosA - dz * sinA;
    const rz = dx * sinA + dz * cosA;
    return [cx + rx, cy + rz];
  };

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  if (circularRadar) {
    ctx.beginPath();
    ctx.arc(cx, cy, rMax, 0, Math.PI * 2);
    ctx.clip();
  }

  // Fill background for zoomed views extending near arena rim
  ctx.fillStyle = circularRadar ? '#0a1c17' : '#1b1612';
  ctx.fillRect(0, 0, w, h);

  // Transform & draw cached high-DPI terrain map
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotAngle);
  const worldPx = terrain.worldSize * scale;
  const drawX = (-terrain.halfSize - centerX) * scale;
  const drawY = (-terrain.halfSize - centerZ) * scale;
  ctx.drawImage(baseCanvas, drawX, drawY, worldPx, worldPx);
  ctx.restore();

  // Range rings + cardinal grid + distance labels
  if (circularRadar) {
    ctx.strokeStyle = 'rgba(116, 240, 186, 0.24)';
    ctx.lineWidth = 1;
    [0.33, 0.66, 0.99].forEach((f) => {
      ctx.beginPath();
      ctx.arc(cx, cy, rMax * f, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.strokeStyle = 'rgba(116, 240, 186, 0.14)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - rMax);
    ctx.lineTo(cx, cy + rMax);
    ctx.moveTo(cx - rMax, cy);
    ctx.lineTo(cx + rMax, cy);
    ctx.stroke();

    // Subtle distance labels on inner & mid rings
    ctx.font = 'bold 14px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(166, 250, 212, 0.62)';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(viewRadius * 0.33)}m`, cx, cy - rMax * 0.33 + 15);
    ctx.fillText(`${Math.round(viewRadius * 0.66)}m`, cx, cy - rMax * 0.66 + 15);

    // Subtle player FOV cone ahead of buggy
    const [fPx, fPy] = project(telemetry.playerX, telemetry.playerZ);
    const fovHeading = headingUp ? Math.PI * 0.5 : Math.atan2(Math.cos(telemetry.playerYaw), Math.sin(telemetry.playerYaw));
    ctx.save();
    ctx.translate(fPx, fPy);
    const coneLen = rMax * 0.6;
    const coneAngle = headingUp ? -Math.PI * 0.5 : -telemetry.playerYaw + Math.PI * 0.5;
    const fovGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, coneLen);
    fovGrad.addColorStop(0, 'rgba(126, 255, 192, 0.22)');
    fovGrad.addColorStop(1, 'rgba(126, 255, 192, 0.0)');
    ctx.fillStyle = fovGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, coneLen, coneAngle - 0.38, coneAngle + 0.38);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    void fovHeading;
  }

  // Draw dashed carrier-to-base lines BEFORE markers so markers stay crisp on top
  const ctf = telemetry.ctf;
  const nowSec = performance.now() * 0.001;
  const pulse = 0.55 + Math.sin(nowSec * 6.0) * 0.45;
  const drawCarrierLine = (flag: typeof ctf.alphaFieldFlag, base: typeof ctf.alphaBase, col: string) => {
    if (flag.state !== 'carried') return;
    const [fx, fy] = project(flag.x, flag.z);
    const [bx, by] = project(base.flagX, base.flagZ);
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = col;
    ctx.lineWidth = circularRadar ? 2.0 : 1.6;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();
  };
  drawCarrierLine(ctf.bravoFieldFlag, ctf.alphaBase, 'rgba(255, 224, 102, 0.78)');
  drawCarrierLine(ctf.alphaFieldFlag, ctf.bravoBase, 'rgba(255, 110, 96, 0.78)');

  // Distinct station icons with ownership ring, cooldown arc & contested pulse
  const stR = circularRadar ? 9.5 : 8.5;
  for (let i = 0; i < telemetry.stations.length; i++) {
    const st = telemetry.stations[i];
    const [sx, sy] = project(st.x, st.z);
    if (circularRadar && Math.hypot(sx - cx, sy - cy) > rMax + 12) continue;

    const ownerCol =
      st.owner === 'alpha' ? '#3b9eff' : st.owner === 'bravo' ? '#ff4c44' : '#cbd8d0';
    const typeCol =
      st.type === 'heal'
        ? '#32e68e'
        : st.type === 'power_proximity'
          ? '#38e8ff'
          : st.type === 'power_rocket'
            ? '#ff7847'
            : st.type === 'power_speed'
              ? '#c9ff47'
              : st.type === 'power_guns'
                ? '#ff3d71'
                : st.type === 'power_wheels'
                  ? '#14f0d0'
                  : st.type === 'power_multishot'
                    ? '#d946ef'
                    : st.type === 'power_jump'
                      ? '#38bdf8'
                      : st.type === 'power_shield'
                        ? '#60a5fa'
                        : st.type === 'power_reload'
                          ? '#fb923c'
                          : st.type === 'power_magnet'
                            ? '#a855f7'
                            : st.type === 'power_regen'
                              ? '#4ade80'
                              : st.type === 'power_emp'
                                ? '#818cf8'
                                : st.type === 'power_crit'
                                  ? '#fef08a'
                                  : st.type === 'power_blast'
                                    ? '#f87171'
                                    : st.type === 'power_super_titan'
                                      ? '#ffe8a3'
                                      : st.type === 'power_super_hyper'
                                        ? '#00ffe1'
                                        : st.type === 'power_super_rail'
                                          ? '#ff2ad4'
                                          : st.type === 'power_super_nova'
                                            ? '#ffae00'
                                            : '#ffd159';

    const isPinned = telemetry.activeWaypoints.includes(st.type);

    ctx.save();
    ctx.translate(sx, sy);

    if (isPinned) {
      ctx.strokeStyle = typeCol;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, stR + 4.5 + pulse * 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (st.contested) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.45 + pulse * 0.5})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, stR + 3.5 + pulse * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Dark puck + clear CAPTURED vs UNCAPTURED ownership ring & fill
    const isCaptured = st.owner === 'alpha' || st.owner === 'bravo';
    if (isCaptured) {
      // Soft outer ownership halo so captured power stations stand out immediately
      ctx.fillStyle = st.owner === 'alpha' ? 'rgba(59, 158, 255, 0.28)' : 'rgba(255, 76, 68, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, stR + 3.0, 0, Math.PI * 2);
      ctx.fill();

      // Solid team-tinted puck fill
      ctx.fillStyle = st.owner === 'alpha' ? 'rgba(14, 48, 88, 0.92)' : 'rgba(84, 18, 22, 0.92)';
      ctx.strokeStyle = ownerCol;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, stR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny crisp outer captured ring + R/G/B approaching-enemy threat pip (top-right)
      const threatCol =
        st.threatLevel === 'red'
          ? '#ff2638'
          : st.threatLevel === 'blue'
            ? '#28b8ff'
            : '#22ff7a';
      ctx.fillStyle = threatCol;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(stR * 0.72, -stR * 0.72, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny captured team flag/check dot (bottom-left)
      ctx.fillStyle = ownerCol;
      ctx.beginPath();
      ctx.arc(-stR * 0.72, stR * 0.72, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Uncaptured / neutral station: dashed slate border (or glowing white lock ring if decoded neutral for 30s!)
      const lockSec = st.decodedCooldownSec ?? 0;
      ctx.fillStyle = lockSec > 0 ? 'rgba(220, 220, 220, 0.22)' : 'rgba(10, 18, 16, 0.72)';
      ctx.strokeStyle = lockSec > 0 ? '#f4f4f5' : 'rgba(203, 216, 208, 0.55)';
      ctx.lineWidth = lockSec > 0 ? 2.0 : 1.4;
      ctx.setLineDash(lockSec > 0 ? [] : [2.5, 2.5]);
      ctx.beginPath();
      ctx.arc(0, 0, stR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      if (lockSec > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, stR + 2.8, -Math.PI / 2, -Math.PI / 2 + (Math.min(30, lockSec) / 30) * Math.PI * 2);
        ctx.stroke();
      }
    }

    // Pulsing radioactive nuclear target reticle ring on locked power station!
    if (
      telemetry.nukeTargetStationId === st.id &&
      (telemetry.nukeState === 'locking' || telemetry.nukeState === 'armed')
    ) {
      const armed = telemetry.nukeState === 'armed';
      ctx.strokeStyle = armed ? (pulse > 0.5 ? '#ff3322' : '#ffe600') : '#b4ff22';
      ctx.lineWidth = armed ? 2.6 : 2.0;
      const nR = stR + 4.8 + pulse * 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, nR, 0, Math.PI * 2);
      ctx.stroke();
      // Crosshair ticks
      ctx.beginPath();
      ctx.moveTo(-nR - 3, 0); ctx.lineTo(-nR + 2, 0);
      ctx.moveTo(nR - 2, 0); ctx.lineTo(nR + 3, 0);
      ctx.moveTo(0, -nR - 3); ctx.lineTo(0, -nR + 2);
      ctx.moveTo(0, nR - 2); ctx.lineTo(0, nR + 3);
      ctx.stroke();
    }

    // Cooldown arc when recharging
    if (!st.ready && st.cooldownPct > 0.02) {
      ctx.strokeStyle = 'rgba(255, 208, 86, 0.85)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, stR + 2.5, -Math.PI / 2, -Math.PI / 2 + (1 - st.cooldownPct) * Math.PI * 2);
      ctx.stroke();
    }

    // Distinct shape glyph per station type
    ctx.fillStyle = typeCol;
    ctx.strokeStyle = typeCol;
    ctx.lineWidth = 1.9;
    if (st.type === 'heal') {
      ctx.beginPath();
      ctx.moveTo(-4, 0); ctx.lineTo(4, 0);
      ctx.moveTo(0, -4); ctx.lineTo(0, 4);
      ctx.stroke();
    } else if (st.type === 'power_rocket') {
      ctx.beginPath();
      ctx.moveTo(0, -5); ctx.lineTo(4.5, 4); ctx.lineTo(-4.5, 4); ctx.closePath();
      ctx.fill();
    } else if (st.type === 'power_speed') {
      ctx.beginPath();
      ctx.moveTo(-4.5, -3.5); ctx.lineTo(-0.5, 0); ctx.lineTo(-4.5, 3.5);
      ctx.moveTo(0.5, -3.5); ctx.lineTo(4.5, 0); ctx.lineTo(0.5, 3.5);
      ctx.stroke();
    } else if (st.type === 'power_proximity') {
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.type === 'power_guns') {
      // Twin autocannon barrels
      ctx.fillRect(-3.6, -4.5, 2.2, 6.2);
      ctx.fillRect(1.4, -4.5, 2.2, 6.2);
      ctx.fillRect(-4.6, 1.4, 9.2, 2.4);
    } else if (st.type === 'power_wheels') {
      // Thick treaded tire ring + hub
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.type === 'power_multishot') {
      // Three fanned salvo rays
      ctx.beginPath();
      ctx.moveTo(0, 4.5); ctx.lineTo(-4.2, -3.5);
      ctx.moveTo(0, 4.5); ctx.lineTo(0, -4.8);
      ctx.moveTo(0, 4.5); ctx.lineTo(4.2, -3.5);
      ctx.stroke();
    } else if (st.type === 'power_jump') {
      // Stacked upward jump chevrons
      ctx.beginPath();
      ctx.moveTo(-4, 0.5); ctx.lineTo(0, -4); ctx.lineTo(4, 0.5);
      ctx.moveTo(-3.5, 4); ctx.lineTo(0, 0.2); ctx.lineTo(3.5, 4);
      ctx.stroke();
    } else if (st.type === 'power_shield') {
      // Crisp shield crest outline
      ctx.beginPath();
      ctx.moveTo(0, -4.6);
      ctx.lineTo(3.8, -2.8);
      ctx.lineTo(3.2, 1.4);
      ctx.lineTo(0, 4.6);
      ctx.lineTo(-3.2, 1.4);
      ctx.lineTo(-3.8, -2.8);
      ctx.closePath();
      ctx.stroke();
    } else if (st.type === 'power_reload') {
      // Overclock cycle arc + tick
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, -Math.PI * 0.8, Math.PI * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -3.2);
      ctx.moveTo(0, 0);
      ctx.lineTo(2.4, 1.4);
      ctx.stroke();
    } else if (st.type === 'power_magnet') {
      // Horseshoe U-magnet
      ctx.beginPath();
      ctx.arc(0, -0.6, 3.2, 0, Math.PI, false);
      ctx.moveTo(-3.2, -0.6); ctx.lineTo(-3.2, -4.2);
      ctx.moveTo(3.2, -0.6); ctx.lineTo(3.2, -4.2);
      ctx.stroke();
    } else if (st.type === 'power_regen') {
      // Double-ring nano repair cross
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-2.5, 0); ctx.lineTo(2.5, 0);
      ctx.moveTo(0, -2.5); ctx.lineTo(0, 2.5);
      ctx.stroke();
    } else if (st.type === 'power_emp') {
      // Lightning bolt inside fractured EMP arc
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 4.3, -Math.PI * 0.25, Math.PI * 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0.8, -4.0); ctx.lineTo(-1.8, 0.2); ctx.lineTo(0.2, 0.2); ctx.lineTo(-0.8, 4.0);
      ctx.stroke();
    } else if (st.type === 'power_crit') {
      // Precision sniper scope reticle
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-5, 0); ctx.lineTo(-1.8, 0);
      ctx.moveTo(1.8, 0); ctx.lineTo(5, 0);
      ctx.moveTo(0, -5); ctx.lineTo(0, -1.8);
      ctx.moveTo(0, 1.8); ctx.lineTo(0, 5);
      ctx.stroke();
    } else if (st.type === 'power_blast') {
      // 8-ray shockwave starburst
      ctx.lineWidth = 1.6;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const rOut = k % 2 === 0 ? 4.6 : 3.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 1.1, Math.sin(a) * 1.1);
        ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
        ctx.stroke();
      }
    } else if (st.type.startsWith('power_super_')) {
      // Glowing 4-point super star emblem
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
        const rad = k % 2 === 0 ? 5.6 : 2.3;
        if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      // Armory diamond
      ctx.beginPath();
      ctx.moveTo(0, -5); ctx.lineTo(5, 0); ctx.lineTo(0, 5); ctx.lineTo(-5, 0); ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Bases (crisp double rings)
  const drawBase = (base: typeof ctf.alphaBase, col: string) => {
    const [bx, by] = project(base.flagX, base.flagZ);
    if (circularRadar && Math.hypot(bx - cx, by - cy) > rMax + 14) return;
    ctx.strokeStyle = col;
    ctx.lineWidth = circularRadar ? 2.4 : 2.0;
    ctx.beginPath();
    ctx.arc(bx, by, circularRadar ? 11.5 : 9.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `${col}33`;
    ctx.fill();
  };
  drawBase(ctf.alphaBase, '#4fb2ff');
  drawBase(ctf.bravoBase, '#ff5448');

  // Field Flags + pulsing carried ring
  const drawFlag = (flag: typeof ctf.alphaFieldFlag, col: string) => {
    const [fx, fy] = project(flag.x, flag.z);
    if (circularRadar && Math.hypot(fx - cx, fy - cy) > rMax + 8) return;
    if (flag.state === 'carried') {
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(fx, fy, (circularRadar ? 10 : 8) + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(fx, fy);
    ctx.fillStyle = col;
    ctx.strokeStyle = '#07120e';
    ctx.lineWidth = 1.8;
    // Flag pennant icon
    ctx.beginPath();
    ctx.moveTo(-4, 6);
    ctx.lineTo(-4, -7);
    ctx.lineTo(6.5, -3);
    ctx.lineTo(-4, 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  drawFlag(ctf.alphaFieldFlag, '#4fb2ff');
  drawFlag(ctf.bravoFieldFlag, '#ff5448');

  // Vehicles: directional yaw arrows + dimmed × wrecks + gold lock-on diamond
  for (let i = 0; i < telemetry.rivals.length; i++) {
    const rv = telemetry.rivals[i];
    const [rx, ry] = project(rv.x, rv.z);
    if (circularRadar && Math.hypot(rx - cx, ry - cy) > rMax + 8) continue;
    const isAlly = rv.team === telemetry.playerTeam;
    const isLocked = telemetry.lockTargetId !== undefined && telemetry.lockTargetId === rv.id;

    ctx.save();
    ctx.translate(rx, ry);
    if (!rv.alive) {
      ctx.strokeStyle = isAlly ? 'rgba(76, 184, 255, 0.48)' : 'rgba(255, 76, 68, 0.48)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-4, -4); ctx.lineTo(4, 4);
      ctx.moveTo(4, -4); ctx.lineTo(-4, 4);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    if (isLocked) {
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 2.2;
      const d = 10.5 + pulse * 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -d); ctx.lineTo(d, 0); ctx.lineTo(0, d); ctx.lineTo(-d, 0); ctx.closePath();
      ctx.stroke();
    }

    ctx.rotate(-rv.yaw + rotAngle);
    const s = circularRadar ? 1.25 : 0.95;
    ctx.fillStyle = isAlly ? '#48bcff' : '#ff4640';
    ctx.strokeStyle = '#07120e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 6.2 * s);
    ctx.lineTo(-4.4 * s, -4.4 * s);
    ctx.lineTo(0, -2.2 * s);
    ctx.lineTo(4.4 * s, -4.4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Player bright emerald-white directional chevron
  const [px, py] = project(telemetry.playerX, telemetry.playerZ);
  // Subtle dashed 1/4-map nuclear range ring when locking or armed
  if (
    (telemetry.nukeState === 'locking' || telemetry.nukeState === 'armed') &&
    (telemetry.nukeRangeM ?? 0) > 0
  ) {
    const [ex, ey] = project(telemetry.playerX + (telemetry.nukeRangeM ?? 330), telemetry.playerZ);
    const rangePx = Math.hypot(ex - px, ey - py);
    ctx.save();
    ctx.strokeStyle = telemetry.nukeState === 'armed' ? 'rgba(255, 80, 40, 0.7)' : 'rgba(180, 255, 40, 0.58)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(px, py, rangePx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  const pScale = circularRadar ? 1.45 : 1.15;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-telemetry.playerYaw + rotAngle);
  if (telemetry.domeProtected) {
    ctx.strokeStyle = telemetry.stationaryArmorActive ? '#7ef9ff' : 'rgba(240,250,255,0.75)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5 * pScale, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#88ffbe';
  ctx.strokeStyle = '#06140d';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(0, 7.2 * pScale);
  ctx.lineTo(-4.8 * pScale, -4.8 * pScale);
  ctx.lineTo(0, -2.2 * pScale);
  ctx.lineTo(4.8 * pScale, -4.8 * pScale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  // Out-of-range flag rim pips along the circular radar edge so flags are never lost when zoomed in
  if (circularRadar) {
    const drawEdgePip = (wx: number, wz: number, col: string) => {
      const [fx, fy] = project(wx, wz);
      const dx = fx - cx;
      const dy = fy - cy;
      const dist = Math.hypot(dx, dy);
      if (dist <= rMax - 6) return;
      const ang = Math.atan2(dy, dx);
      const ex = cx + Math.cos(ang) * (rMax - 1.5);
      const ey = cy + Math.sin(ang) * (rMax - 1.5);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#07120e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-5, -5);
      ctx.lineTo(-5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    drawEdgePip(ctf.alphaFieldFlag.x, ctf.alphaFieldFlag.z, '#4fb2ff');
    drawEdgePip(ctf.bravoFieldFlag.x, ctf.bravoFieldFlag.z, '#ff5448');

    // Out-of-range pinned Power Wheel station waypoint rim pips
    for (let i = 0; i < telemetry.screenWaypoints.length; i++) {
      const wp = telemetry.screenWaypoints[i];
      let bestDist = Infinity;
      let wx = 0;
      let wz = 0;
      for (let s = 0; s < telemetry.stations.length; s++) {
        const st = telemetry.stations[s];
        if (st.type !== wp.type) continue;
        const d = Math.hypot(st.x - telemetry.playerX, st.z - telemetry.playerZ);
        if (d < bestDist) {
          bestDist = d;
          wx = st.x;
          wz = st.z;
        }
      }
      if (bestDist < Infinity) {
        drawEdgePip(wx, wz, wp.color);
      }
    }

    // Outer subtle bezel ring
    ctx.strokeStyle = 'rgba(130, 248, 192, 0.48)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, rMax, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function SegmentedBar({
  pct,
  segments,
  color,
  emptyColor = 'rgba(72, 130, 102, 0.22)',
  heightClass = 'h-[10px]',
}: {
  pct: number;
  segments: number;
  color: string;
  emptyColor?: string;
  heightClass?: string;
}) {
  const filled = Math.round((Math.max(0, Math.min(100, pct)) / 100) * segments);
  return (
    <div className="flex items-center gap-[2px] w-full">
      {Array.from({ length: segments }).map((_, i) => (
        <span
          key={i}
          className={`flex-1 ${heightClass} rounded-[1px]`}
          style={{
            background: i < filled ? color : emptyColor,
            boxShadow: i < filled ? `0 0 5px ${color}66` : undefined,
          }}
        />
      ))}
    </div>
  );
}

export function Hud({
  telemetry,
  terrain,
  audioOn,
  audioVol,
  sfxVol,
  radarOn,
  onAudioVolChange,
  onSfxVolChange,
  onToggleRadar,
  onCycleCamera,
  onSetCamera,
  onSetWeather,
  onSetTimeMode,
  onToggleLights,
  onToggleAudio,
  onReset,
  onPause,
  onRegenerateSeed,
  onToggleDaemon,
  onTouchInput,
  onFirePower,
  onFireSuper,
  onToggleAutoFire,
  onRematch,
  onSkipDrone,
  onToggleGunner,
  onSetGunnerZoom,
  onToggleGunnerTrackLock,
  onSetGunnerManualFire,
  onCallSupport,
  onSetSupportOrder,
  onToggleWaypoint,
  onWarpWorld,
  onWarpGarage,
  onExitGarage,
  onToggleSuperView,
  onSetGfxAuto,
  onSetGfxTier,
  onSetGfxLayer,
  onToggleFullStopLock,
  onTeamLockdown,
  onSetGaragePick,
  onSetWheelMode,
  onTriggerNuke,
  onCycleNukeTarget,
  onCancelNuke,
}: HudProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'controls' | 'map' | 'daemons'>('controls');
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [gfxOpen, setGfxOpen] = useState(false);
  const [radarZoom, setRadarZoom] = useState<RadarZoomMode>('mid');
  const [radarHeadingUp, setRadarHeadingUp] = useState(true);
  const [steerSliderVal, setSteerSliderVal] = useState<number>(0);
  const [powerUpToast, setPowerUpToast] = useState<PowerUpEvent | null>(null);
  const [powerUpFlash, setPowerUpFlash] = useState(false);
  const lastPowerUpSeqRef = useRef<number>(0);
  const steerPointerRef = useRef<number | null>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniMapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapBaseRef = useRef<MinimapCache | null>(null);
  const miniBaseRef = useRef<MinimapCache | null>(null);
  const clock = formatClock(telemetry.elapsed);

  useEffect(() => {
    const ev = telemetry.lastPowerUp;
    if (!ev || ev.seq === lastPowerUpSeqRef.current) return;
    lastPowerUpSeqRef.current = ev.seq;
    setPowerUpToast(ev);
    setPowerUpFlash(true);
    const flashTimer = window.setTimeout(() => setPowerUpFlash(false), 950);
    const toastTimer = window.setTimeout(() => setPowerUpToast(null), 3200);
    return () => {
      window.clearTimeout(flashTimer);
      window.clearTimeout(toastTimer);
    };
  }, [telemetry.lastPowerUp]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setScoreboardOpen((prev) => !prev);
      } else if (e.code === 'Escape' && scoreboardOpen) {
        setScoreboardOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scoreboardOpen]);

  // Always-visible high-DPI phosphor CRT circular radar
  useEffect(() => {
    if (!radarOn || !miniMapCanvasRef.current || !terrain) return;
    const ctx = miniMapCanvasRef.current.getContext('2d');
    if (!ctx) return;
    drawTacticalMinimap(
      ctx,
      miniMapCanvasRef.current.width,
      miniMapCanvasRef.current.height,
      terrain,
      telemetry,
      miniBaseRef,
      true,
      radarZoom,
      radarHeadingUp,
    );
  }, [radarOn, terrain, telemetry, radarZoom, radarHeadingUp]);

  // Expanded tactical world map inside Menu drawer
  useEffect(() => {
    if (!drawerOpen || drawerTab !== 'map' || !mapCanvasRef.current || !terrain) return;
    const ctx = mapCanvasRef.current.getContext('2d');
    if (!ctx) return;
    drawTacticalMinimap(
      ctx,
      mapCanvasRef.current.width,
      mapCanvasRef.current.height,
      terrain,
      telemetry,
      mapBaseRef,
      false,
      'full',
      false,
    );
  }, [drawerOpen, drawerTab, terrain, telemetry]);

  const hpPct = Math.round((telemetry.hp / Math.max(1, telemetry.maxHp)) * 100);
  const sideArmor = Math.round(Math.min(telemetry.parts.leftSide, telemetry.parts.rightSide));
  const rifleLabel = `MK${telemetry.weaponTier}`;
  const ctf = telemetry.ctf;
  const alphaFlagDist = Math.round(Math.hypot(ctf.alphaFieldFlag.x - telemetry.playerX, ctf.alphaFieldFlag.z - telemetry.playerZ));
  const bravoFlagDist = Math.round(Math.hypot(ctf.bravoFieldFlag.x - telemetry.playerX, ctf.bravoFieldFlag.z - telemetry.playerZ));

  const cycleWeatherQuick = () => {
    const idx = WEATHER_ORDER.indexOf(telemetry.weatherMode);
    onSetWeather(WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length]);
  };

  const WeatherIcon =
    telemetry.weather === 'rain'
      ? CloudRain
      : telemetry.weather === 'snow'
        ? CloudSnow
        : telemetry.weather === 'dust'
          ? Wind
          : Sun;

  const bindTouch = (key: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      onTouchInput(key, 1);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onTouchInput(key, 0);
    },
    onPointerCancel: () => onTouchInput(key, 0),
    onLostPointerCapture: () => onTouchInput(key, 0),
  });

  // Smooth analog horizontal steering slider (-1 full left .. 0 center .. +1 full right)
  const applySteerFromClientX = (el: HTMLDivElement, clientX: number) => {
    const rect = el.getBoundingClientRect();
    const usableHalf = Math.max(16, rect.width * 0.5 - 32);
    const center = rect.left + rect.width * 0.5;
    const raw = Math.max(-1, Math.min(1, (clientX - center) / usableHalf));
    const dead = 0.06;
    if (Math.abs(raw) <= dead) {
      onTouchInput('left', 0);
      onTouchInput('right', 0);
      setSteerSliderVal(0);
    } else if (raw < 0) {
      const mag = (Math.abs(raw) - dead) / (1 - dead);
      onTouchInput('left', mag);
      onTouchInput('right', 0);
      setSteerSliderVal(raw);
    } else {
      const mag = (raw - dead) / (1 - dead);
      onTouchInput('right', mag);
      onTouchInput('left', 0);
      setSteerSliderVal(raw);
    }
  };
  const releaseSteer = () => {
    steerPointerRef.current = null;
    onTouchInput('left', 0);
    onTouchInput('right', 0);
    setSteerSliderVal(0);
  };

  // Build concise live tactical ticker string matching the reference feed bar
  const tacticalSummary = telemetry.statusBanner
    ? telemetry.statusBanner
    : telemetry.killFeed.length > 0
      ? telemetry.killFeed
          .slice(0, 2)
          .map((k) => `${k.killerName} [${k.weapon}] ${k.victimName}`)
          .join(' · ')
      : ctf.alphaFieldFlag.carrierTeam === 'bravo'
        ? `STOP ${ctf.alphaFieldFlag.carrierName} · ${alphaFlagDist}M`
        : ctf.bravoFieldFlag.carrierTeam === 'alpha'
          ? `ESCORT ${ctf.bravoFieldFlag.carrierName} · ${bravoFlagDist}M`
          : `CAPTURE FAME FLAG · ${bravoFlagDist}M`;
  const drive = Boolean(telemetry.driveMode);

  return (
    <>
      <LensEffects
        dustSplat={telemetry.dustSplat}
        mudSplat={telemetry.mudSplat}
        waterSplat={telemetry.waterSplat}
        snowSplat={telemetry.snowSplat}
      />

      {telemetry.gunnerMode && (
        <GunnerOpticHud
          telemetry={telemetry}
          onExitGunner={onToggleGunner}
          onSetZoom={onSetGunnerZoom}
          onToggleTrackLock={onToggleGunnerTrackLock}
          onSetManualFire={onSetGunnerManualFire}
          onFirePower={onFirePower}
          onFireSuper={onFireSuper}
          onTriggerNuke={onTriggerNuke}
        />
      )}

      {/* Brief nuclear detonation white-amber screen flash */}
      {(telemetry.nukeFlashPct ?? 0) > 2 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 pointer-events-none"
          style={{
            background: 'radial-gradient(circle at center, rgba(255,255,230,0.92), rgba(255,190,60,0.65) 55%, rgba(160,255,50,0.28) 100%)',
            opacity: Math.min(0.88, (telemetry.nukeFlashPct ?? 0) / 100),
          }}
        />
      )}

      {/* Screen-edge energy pulse when acquiring a station power-up */}
      {!telemetry.gunnerMode && powerUpFlash && powerUpToast && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-10 pointer-events-none transition-opacity duration-500"
          style={{
            boxShadow: `inset 0 0 90px ${powerUpToast.colorHex}55, inset 0 0 18px ${powerUpToast.colorHex}88`,
          }}
        />
      )}

      <div className={`fixed top-0 left-0 w-[125%] h-[125%] origin-top-left scale-[0.8] z-20 pointer-events-none select-none ${telemetry.gunnerMode ? 'hidden' : ''}`}>
        {/* TOP BAR: Left+Center (Row 1: Hull + CMD/VIEW tabs | Row 2: Wide Skill Charging & Status Box | Row 3: Tactical line) | Right (Circular Radar) */}
        <div className="flex items-start justify-between p-1.5 sm:p-2 gap-1.5">
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            {/* SUB-ROW 1: Hull Box (left) + CMD / VIEW Garage Tab Rows (right) */}
            <div className="flex items-stretch justify-between gap-1.5 min-w-0">
              {/* TOP-LEFT: Compact Hull / Kills / Alive / Subsystems Panel */}
              <div className="tac-panel p-[3px] sm:p-[5px] w-[148px] sm:w-[196px] shrink-0 pointer-events-auto">
                <div className="tac-screen px-1.5 sm:px-2 py-0.5 sm:py-1 flex flex-col justify-between gap-[2px] h-full">
                  <div className="flex items-baseline justify-between gap-1">
                    <div className="leading-none">
                      <div className="text-[6px] sm:text-[6.5px] font-mono-num uppercase tracking-[0.06em] text-[#a7ccb4]">
                        Hull
                      </div>
                      <div className="font-mono-num text-[11px] sm:text-[13px] font-bold mt-[1px] whitespace-nowrap">
                        <span
                          className={
                            hpPct > 50
                              ? 'text-[#67f2a6]'
                              : hpPct > 25
                                ? 'text-[#f2b857]'
                                : 'text-[#ff6256]'
                          }
                        >
                          {telemetry.hp}
                        </span>
                        <span className="text-[8px] sm:text-[9.5px] font-medium text-[rgba(218,242,226,0.72)]">
                          /{telemetry.maxHp}
                        </span>
                      </div>
                    </div>
                    <div className="leading-none">
                      <div className="text-[6px] sm:text-[6.5px] font-mono-num uppercase tracking-[0.06em] text-[#a7ccb4]">
                        Kills
                      </div>
                      <div className="font-mono-num text-[11px] sm:text-[13px] font-bold mt-[1px] text-[#ff6248]">
                        {String(telemetry.kills).padStart(2, '0')}
                      </div>
                    </div>
                    <div className="leading-none">
                      <div className="text-[6px] sm:text-[6.5px] font-mono-num uppercase tracking-[0.06em] text-[#a7ccb4]">
                        Alive
                      </div>
                      <div className="font-mono-num text-[11px] sm:text-[13px] font-bold mt-[1px] text-[#eef8f0] whitespace-nowrap">
                        {String(telemetry.aliveCount).padStart(2, '0')}
                        <span className="text-[8px] sm:text-[9.5px] text-[rgba(218,242,226,0.62)]">/{String(telemetry.totalUnits).padStart(2, '0')}</span>
                      </div>
                    </div>
                  </div>

                  <SegmentedBar
                    pct={hpPct}
                    segments={20}
                    color={hpPct > 50 ? '#5cf29c' : hpPct > 25 ? '#f2b857' : '#ff5e52'}
                    heightClass="h-[4px] sm:h-[5px]"
                  />

                  <div className="flex items-center justify-between text-[6.5px] sm:text-[7.5px] font-mono-num uppercase tracking-[0.02em] text-[#c7e6d1] pt-[1px] border-t border-[rgba(106,232,174,0.16)] whitespace-nowrap">
                    <span>
                      A:{' '}
                      <strong className={telemetry.aimAccuracyPct >= 85 ? 'text-[#67f2a6]' : 'text-[#f2b857]'}>
                        {telemetry.aimAccuracyPct}%
                      </strong>
                    </span>
                    <span>
                      <strong className="text-[#eef8f0]">{rifleLabel}</strong>
                    </span>
                    <span className="text-[#e2f2e8]">{clock}</span>
                  </div>

                  <div className="grid grid-cols-6 gap-0.5 pt-[1px] border-t border-[rgba(106,232,174,0.14)] font-mono-num text-[6px] sm:text-[6.5px] leading-none">
                    {[
                      { lbl: 'H', val: Math.round(telemetry.parts.hull) },
                      { lbl: 'E', val: Math.round(telemetry.parts.engine) },
                      { lbl: 'T', val: Math.round(telemetry.parts.turret) },
                      { lbl: 'D', val: Math.round(telemetry.parts.hood) },
                      { lbl: 'W', val: Math.round(telemetry.parts.wheels) },
                      { lbl: 'A', val: sideArmor },
                    ].map((p) => (
                      <div key={p.lbl} className="flex items-center justify-center gap-[1px] whitespace-nowrap">
                        <span className="text-[rgba(198,228,208,0.62)]">{p.lbl}</span>
                        <span className="font-bold" style={{ color: partColor(p.val) }}>
                          {p.val}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 2 Neat Horizontal Categories (CMD & VIEW) — Garage tab row */}
              <div className="flex flex-col gap-1 items-end justify-center shrink-0 pointer-events-auto min-w-0">
                {/* Category 1: CMD (Menu / Pause / Match) */}
                <div className="tac-panel p-[2px] flex items-center gap-[3px]">
                  <span className="px-1 text-[6.5px] font-mono-num font-bold uppercase tracking-widest text-[#94b8a2] hidden sm:inline">
                    CMD
                  </span>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Open tactical menu"
                    aria-expanded={drawerOpen}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setDrawerOpen((v) => !v);
                    }}
                    className={`tac-btn cursor-pointer px-1.5 sm:px-2 h-[22px] sm:h-[24px] flex items-center justify-center gap-1 text-[8px] sm:text-[9px] font-display font-bold uppercase tracking-[0.05em] ${
                      drawerOpen ? 'tac-btn-auto-on' : 'tac-btn-olive'
                    }`}
                  >
                    <Menu className="w-3 h-3 shrink-0" />
                    <span>Menu</span>
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Pause and open system config"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onPause();
                    }}
                    className="tac-btn tac-btn-olive cursor-pointer px-1.5 sm:px-2 h-[22px] sm:h-[24px] flex items-center justify-center gap-1 text-[8px] sm:text-[9px] font-display font-bold uppercase tracking-[0.05em]"
                  >
                    <Pause className="w-3 h-3 shrink-0" />
                    <span>Pause</span>
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Open Team AIM vs FAME match screen"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setScoreboardOpen((v) => !v);
                    }}
                    className="tac-btn tac-btn-amber cursor-pointer px-1.5 sm:px-2 h-[22px] sm:h-[24px] flex items-center justify-center gap-1 text-[8px] sm:text-[9px] font-display font-bold uppercase tracking-[0.05em]"
                  >
                    <Trophy className="w-3 h-3 shrink-0" />
                    <span>Match</span>
                  </button>
                </div>

                {/* Category 2: VIEW (Worlds / Garage / [EXIT] / Super / Graphics FPS) */}
                <div className="tac-panel p-[2px] flex items-center gap-[3px]">
                  <span className="px-1 text-[6.5px] font-mono-num font-bold uppercase tracking-widest text-[#94b8a2] hidden sm:inline">
                    VIEW
                  </span>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Open 20-World Super Map Atlas"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setAtlasOpen(true);
                    }}
                    className="tac-btn tac-btn-olive cursor-pointer px-1.5 h-[22px] sm:h-[24px] flex items-center justify-center gap-0.5 text-[7.5px] sm:text-[8.5px] font-display font-bold uppercase text-[#ffb86c] hover:brightness-120"
                  >
                    <Globe className="w-2.5 h-2.5 shrink-0" />
                    <span className="hidden sm:inline">Worlds</span>
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Warp to Elevated Healing Garage & Hydraulic Lift"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onWarpGarage?.();
                    }}
                    className={`tac-btn cursor-pointer px-1.5 h-[22px] sm:h-[24px] flex items-center justify-center gap-0.5 text-[7.5px] sm:text-[8.5px] font-display font-bold uppercase hover:brightness-120 ${
                      telemetry.inHealingGarage ? 'tac-btn-auto-on text-[#d8ffe6]' : 'tac-btn-olive text-[#5eead4]'
                    }`}
                  >
                    <Home className="w-2.5 h-2.5 shrink-0" />
                    <span>Garage</span>
                  </button>
                  {telemetry.inHealingGarage && (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Exit Healing Garage back to battlefield"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onExitGarage?.();
                      }}
                      className="tac-btn tac-btn-red cursor-pointer px-2 h-[22px] sm:h-[24px] flex items-center justify-center gap-0.5 text-[7.5px] sm:text-[8.5px] font-display font-extrabold uppercase tracking-wider ring-1 ring-red-300/85 text-white shadow-[0_0_12px_rgba(239,68,68,0.65)] animate-pulse"
                    >
                      <LogOut className="w-2.5 h-2.5 shrink-0" />
                      <span>Exit</span>
                    </button>
                  )}
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Toggle Panoramic Super View [O]"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleSuperView?.();
                    }}
                    className={`tac-btn cursor-pointer px-1.5 h-[22px] sm:h-[24px] flex items-center justify-center gap-0.5 text-[7.5px] sm:text-[8.5px] font-display font-bold uppercase hover:brightness-120 ${
                      telemetry.superView ? 'tac-btn-blue text-sky-100' : 'tac-btn-olive text-[#93c5fd]'
                    }`}
                  >
                    <Eye className="w-2.5 h-2.5 shrink-0" />
                    <span className="hidden sm:inline">Super</span>
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Open Layered 60 FPS Video Graphics Engine"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setGfxOpen((v) => !v);
                    }}
                    className={`tac-btn cursor-pointer px-1.5 h-[22px] sm:h-[24px] flex items-center justify-center gap-0.5 text-[7.5px] sm:text-[8.5px] font-mono-num font-bold uppercase hover:brightness-120 ${
                      gfxOpen ? 'tac-btn-auto-on text-emerald-100' : 'tac-btn-olive text-[#6ee7b7]'
                    }`}
                  >
                    <Layers className="w-2.5 h-2.5 shrink-0" />
                    <span>{telemetry.gfxFps ?? 60}F</span>
                  </button>
                </div>
              </div>
            </div>

            {/* SUB-ROW 2: WIDE SKILL CHARGING & STATUS BOX directly under the whole garage tab row */}
            <div className="tac-panel p-[3px] sm:p-[4px] w-full pointer-events-auto overflow-hidden">
              <div className="tac-screen px-2 sm:px-2.5 py-1 flex flex-col gap-[3px] overflow-hidden">
                {/* Wide header: CTF Score button + active buff badges */}
                <div className="flex items-center justify-between gap-2 min-w-0 shrink-0 border-b border-[rgba(106,232,174,0.16)] pb-[2px]">
                  <button
                    type="button"
                    tabIndex={-1}
                    title="Open Team AIM vs FAME Match Screen [Tab]"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setScoreboardOpen((v) => !v);
                    }}
                    className="cursor-pointer flex items-center gap-1.5 font-mono-num text-[8.5px] sm:text-[9.5px] uppercase hover:brightness-125 shrink-0"
                  >
                    <span className="font-bold text-[#ff9224]">AIM {telemetry.teamScores.alpha}</span>
                    <span className="text-[#ff9224]/80 hidden sm:inline">
                      S:{ctf.alphaFieldFlag.state === 'home' ? 'OK' : 'OUT'}
                    </span>
                    <span className="text-[#7c9487]">/{telemetry.teamTargetScore}</span>
                    <span className="text-[#e2e8f0]/80 hidden sm:inline">
                      N:{ctf.bravoFieldFlag.state === 'home' ? 'OK' : 'OUT'}
                    </span>
                    <span className="font-bold text-[#ff4554]">{telemetry.teamScores.bravo} FAME</span>
                    <Trophy className="w-2.5 h-2.5 text-[#ffd066]" />
                  </button>

                  <div className="flex items-center gap-[3px] overflow-x-auto no-scrollbar min-w-0">
                    {telemetry.domeProtected ? (
                      <span className={`px-1 rounded-[2px] border text-[6.5px] font-mono-num font-bold uppercase whitespace-nowrap ${telemetry.stationaryArmorActive ? 'border-[#7ef9ff] text-[#7ef9ff]' : 'border-[rgba(242,249,255,0.4)] text-[#f2f9ff]'}`}>
                        {telemetry.stationaryArmorActive ? 'DOME 5×' : 'DOME 6/6'}
                      </span>
                    ) : telemetry.upgradeLevel > 0 ? (
                      <span className="px-1 rounded-[2px] border border-[rgba(238,246,251,0.35)] text-[6.5px] font-mono-num font-bold uppercase text-[#eef6fb] whitespace-nowrap">
                        ARM {telemetry.upgradeLevel}/6
                      </span>
                    ) : null}
                    {telemetry.gunnerBoostPct > 0 && <span className="px-1 rounded-[2px] bg-[rgba(126,242,169,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#7ef2a9] whitespace-nowrap">AIM+{telemetry.gunnerBoostPct}%</span>}
                    {telemetry.rocketBoostPct > 0 && <span className="px-1 rounded-[2px] bg-[rgba(255,159,102,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#ff9f66] whitespace-nowrap">RKT+{telemetry.rocketBoostPct}%</span>}
                    {telemetry.speedBoostPct > 0 && <span className="px-1 rounded-[2px] bg-[rgba(216,255,102,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#d8ff66] whitespace-nowrap">SPD+{telemetry.speedBoostPct}%</span>}
                    {telemetry.gunsLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(255,115,152,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#ff7398] whitespace-nowrap">GUN{telemetry.gunsLevel}</span>}
                    {telemetry.wheelsLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(79,255,227,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#4fffe3] whitespace-nowrap">WHL{telemetry.wheelsLevel}</span>}
                    {telemetry.multishotLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(238,128,255,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#ee80ff] whitespace-nowrap">×{telemetry.multishotCount}</span>}
                    {telemetry.jumpLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(102,217,255,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#66d9ff] whitespace-nowrap">JMP+{telemetry.jumpBoostPct}%</span>}
                    {telemetry.shieldLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(140,194,255,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#8cc2ff] whitespace-nowrap">SHD-{telemetry.shieldReducePct}%</span>}
                    {telemetry.reloadLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(255,176,112,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#ffb070] whitespace-nowrap">OC+{telemetry.reloadBoostPct}%</span>}
                    {telemetry.magnetLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(199,146,255,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#c792ff] whitespace-nowrap">MAG+{telemetry.magnetBoostPct}%</span>}
                    {telemetry.regenLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(126,247,168,0.14)] text-[6.5px] font-mono-num font-bold uppercase text-[#7ef7a8] whitespace-nowrap">REG+{telemetry.regenPerSec}</span>}
                    {telemetry.empLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(129,140,248,0.18)] text-[6.5px] font-mono-num font-bold uppercase text-[#a5b4fc] whitespace-nowrap">EMP+{telemetry.empDisruptPct}%</span>}
                    {telemetry.critLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(254,240,138,0.16)] text-[6.5px] font-mono-num font-bold uppercase text-[#fef08a] whitespace-nowrap">OPT+{telemetry.critBoostPct}%</span>}
                    {telemetry.blastLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(248,113,113,0.18)] text-[6.5px] font-mono-num font-bold uppercase text-[#fca5a5] whitespace-nowrap">BLT+{telemetry.blastBoostPct}%</span>}
                    {telemetry.superTitanLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(255,232,163,0.2)] text-[6.5px] font-mono-num font-bold uppercase text-[#ffe8a3] whitespace-nowrap">TTN{telemetry.superTitanLevel}</span>}
                    {telemetry.superHyperLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(0,255,225,0.18)] text-[6.5px] font-mono-num font-bold uppercase text-[#00ffe1] whitespace-nowrap">HYP{telemetry.superHyperLevel}</span>}
                    {telemetry.superRailLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(255,42,212,0.18)] text-[6.5px] font-mono-num font-bold uppercase text-[#ff70e2] whitespace-nowrap">RAL{telemetry.superRailLevel}</span>}
                    {telemetry.superNovaLevel > 0 && <span className="px-1 rounded-[2px] bg-[rgba(255,174,0,0.2)] text-[6.5px] font-mono-num font-bold uppercase text-[#ffae00] whitespace-nowrap">NVA{telemetry.superNovaLevel}</span>}
                    {telemetry.circleLockActive && <span className="px-1 rounded-[2px] border border-[#38f0ff] bg-[rgba(0,200,255,0.2)] text-[6.5px] font-mono-num font-bold uppercase text-[#8ef7ff] whitespace-nowrap animate-pulse">CIRCLE MAX</span>}
                    {telemetry.magnifier && (
                      <span
                        className={`px-1 rounded-[2px] border text-[6.5px] font-mono-num font-bold uppercase whitespace-nowrap ${
                          telemetry.magnifier.tier === 'DOOM' || telemetry.magnifier.tier === 'OMEGA'
                            ? 'border-[#ff2ad4] bg-[rgba(255,42,212,0.22)] text-[#ff99eb]'
                            : telemetry.magnifier.linkedCount >= 2
                              ? 'border-[#ffae00] bg-[rgba(255,174,0,0.2)] text-[#ffd066]'
                              : 'border-white/25 bg-white/10 text-white/80'
                        }`}
                      >
                        MAG ×{telemetry.magnifier.multiplier.toFixed(2)} · {telemetry.magnifier.linkedCount}U
                      </span>
                    )}
                    {(telemetry.stationTurretsTotal ?? 0) > 0 && (
                      <span className="px-1 rounded-[2px] border border-[#ff7a18]/50 bg-[#ff7a18]/15 text-[6.5px] font-mono-num font-bold uppercase text-[#ffb370] whitespace-nowrap">
                        TUR {telemetry.stationTurretsTotal}
                      </span>
                    )}
                  </div>
                </div>

                {/* Wide Skill Charging / Status Readout Area */}
                <div className="min-h-[18px] flex flex-col justify-center gap-[2px] overflow-hidden">
                  {telemetry.winnerTeam ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-extrabold text-[10px] sm:text-[12px] tracking-[0.08em] uppercase text-[#e8fff0] truncate">
                        {telemetry.winnerTeam === 'alpha' ? 'Team AIM Victory!' : 'Team FAME Victory!'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onRematch();
                        }}
                        className="tac-btn tac-btn-amber cursor-pointer px-2.5 py-0.5 text-[9px] font-display font-bold uppercase tracking-wider shrink-0"
                      >
                        Rematch
                      </button>
                    </div>
                  ) : telemetry.nukeState === 'locking' || telemetry.nukeState === 'armed' ? (
                    <div className="flex flex-col gap-[3px]">
                      <div className="flex items-center justify-between gap-2 text-[8.5px] sm:text-[9.5px] font-mono-num uppercase whitespace-nowrap">
                        <span
                          className={`truncate font-bold flex items-center gap-1 ${
                            telemetry.nukeState === 'armed' ? 'text-[#ffe600] animate-pulse' : 'text-[#b4ff22]'
                          }`}
                        >
                          <Radiation className="w-3 h-3 shrink-0" />
                          {telemetry.nukeState === 'armed'
                            ? `NUKE ARMED → ${telemetry.nukeTargetName ?? 'STATION'}`
                            : `NUKE LOCK-ON → ${telemetry.nukeTargetName ?? 'STATION'}`}
                        </span>
                        <div className="flex items-center gap-1 shrink-0 pointer-events-auto">
                          <span className="text-[#f4ffe0] font-bold">
                            {telemetry.nukeTargetDistM ?? 0}m/{telemetry.nukeRangeM ?? 330}m
                          </span>
                          {(telemetry.nukeStationsInRange ?? 0) > 1 && onCycleNukeTarget && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onCycleNukeTarget(1);
                              }}
                              className="cursor-pointer px-1.5 py-[1px] rounded-[2px] border border-[#b4ff22]/60 bg-[#1a2e08] text-[7.5px] font-bold text-[#d9f99d] hover:brightness-125"
                            >
                              NEXT [K]
                            </button>
                          )}
                          {onCancelNuke && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onCancelNuke();
                              }}
                              className="cursor-pointer px-1.5 py-[1px] rounded-[2px] border border-red-400/60 bg-red-950/75 text-[7.5px] font-bold text-red-200 hover:brightness-125"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[7.5px] sm:text-[8.5px] font-mono-num leading-none text-[#e5f8c8]">
                        <span className="truncate">
                          {telemetry.nukeState === 'armed'
                            ? 'READY FOR MANUAL LAUNCH · Resets station to neutral (30s lock)'
                            : `10s manual load · ${(telemetry.nukeLockSec ?? 0).toFixed(1)}s / ${(telemetry.nukeLockDurationSec ?? 10).toFixed(1)}s · 1/vehicle`}
                        </span>
                        <span className="shrink-0 font-bold" style={{ color: telemetry.nukeState === 'armed' ? '#ff4433' : '#b4ff22' }}>
                          {telemetry.nukeState === 'armed' ? 'PRESS [N] TO FIRE' : `${telemetry.nukeLockPct ?? 0}%`}
                        </span>
                      </div>
                      <SegmentedBar
                        pct={telemetry.nukeLockPct ?? 0}
                        segments={24}
                        color={telemetry.nukeState === 'armed' ? '#ff3b2f' : '#b4ff22'}
                        heightClass="h-[6px]"
                      />
                    </div>
                  ) : telemetry.incomingMissileLock ? (
                    <div className="flex items-center gap-1.5 px-1.5 py-[2px] rounded-[2px] bg-[rgba(92,28,16,0.92)] border border-[#ff7048] text-[8.5px] sm:text-[9.5px] font-mono-num font-bold uppercase text-[#ffbc99]">
                      <AlertTriangle className="w-3 h-3 text-[#ff8248] shrink-0" />
                      <span className="truncate">WARNING: MISSILE LOCK INCOMING</span>
                    </div>
                  ) : telemetry.decodingActive ? (
                    <div className="flex flex-col gap-[3px] grayscale contrast-125">
                      <div className="flex items-center justify-between gap-2 text-[8.5px] sm:text-[9.5px] font-mono-num uppercase whitespace-nowrap">
                        <span className="truncate font-bold text-white">
                          {telemetry.decodingDouble ? 'DOUBLE DECODE (3s)' : 'DECODING GUNS'} · {telemetry.decodingTargetName ?? 'STATION'}
                        </span>
                        <span className="text-white font-bold shrink-0">
                          {telemetry.decodingDouble ? '2+ ALLIES' : `LV ${telemetry.decodingTargetLevel ?? 1}`} · {telemetry.decodingPct ?? 0}% · {formatChargeDuration(telemetry.decodingDurationSec ?? 0)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[7.5px] sm:text-[8.5px] font-mono-num leading-none text-neutral-300">
                        <span className="truncate">
                          {telemetry.decodingDouble
                            ? 'Fast double decoding — neutral 30s & guns deactivated'
                            : 'Wheel locked B&W · neutral 30s & guns deactivated'}
                        </span>
                        <span className="shrink-0 font-bold text-white">
                          {telemetry.decodingDouble ? '3.0s' : '2× / LV'}
                        </span>
                      </div>
                      <SegmentedBar
                        pct={telemetry.decodingPct ?? 0}
                        segments={24}
                        color="#ffffff"
                        heightClass="h-[6px]"
                      />
                    </div>
                  ) : telemetry.chargingStationName ? (() => {
                    const meta = getPowerUpMeta(telemetry.chargingStationType);
                    const accent = meta?.color ?? '#38e8ff';
                    const curLv = Math.max(0, telemetry.chargingTargetLevel - 1);
                    const nextLv = telemetry.chargingTargetLevel;
                    return (
                      <div className="flex flex-col gap-[3px]">
                        <div className="flex items-center justify-between gap-2 text-[8.5px] sm:text-[9.5px] font-mono-num uppercase whitespace-nowrap">
                          <span className="truncate font-bold" style={{ color: accent }}>
                            {meta ? `${meta.title} · ` : ''}
                            {telemetry.chargingStationName}
                          </span>
                          <span style={{ color: accent }} className="font-bold shrink-0">
                            {nextLv > 0
                              ? `LV ${curLv}→${nextLv} · ${telemetry.chargingStationPct}% · ${formatChargeDuration(telemetry.chargingDurationSec)}`
                              : `${telemetry.chargingStationPct}%`}
                          </span>
                        </div>
                        {meta && (
                          <div className="flex items-center justify-between gap-2 text-[7.5px] sm:text-[8.5px] font-mono-num leading-none text-[#d6f5e3]">
                            <span className="truncate">{meta.effect}</span>
                            {nextLv > 0 && (
                              <span className="shrink-0 font-bold" style={{ color: accent }}>
                                {meta.formatBonus(curLv)} → {meta.formatBonus(nextLv)}
                              </span>
                            )}
                          </div>
                        )}
                        <SegmentedBar
                          pct={telemetry.chargingStationPct}
                          segments={24}
                          color={accent}
                          heightClass="h-[6px]"
                        />
                      </div>
                    );
                  })() : telemetry.baseHealing ? (
                    <div className="flex items-center gap-1.5 px-1.5 py-[2px] rounded-[2px] bg-[rgba(18,58,38,0.88)] border border-[rgba(74,222,128,0.65)] text-[8px] sm:text-[9px] font-mono-num font-bold uppercase text-[#7ef7a8]">
                      <span className="truncate">BASE REPAIR BAY — HEALING HULL &amp; ALL PARTS</span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-[1px] text-[8px] sm:text-[9px] font-mono-num uppercase leading-tight overflow-hidden">
                      {telemetry.ejected && (
                        <span className="flex items-center gap-1 text-[#ffd8a3] font-bold">
                          <ShieldAlert className="w-3 h-3 text-[#ff9f43]" />
                          Crew Returning ({telemetry.crewReturningCount})
                        </span>
                      )}
                      {telemetry.rolloverRecoveryLeft > 0.1 && (
                        <span className="text-[#ffb08a] font-bold">
                          Rollover Recovery {telemetry.rolloverRecoveryLeft.toFixed(1)}s
                        </span>
                      )}
                      {telemetry.tireSlowLeft > 0.1 && (
                        <span className="text-[#ffd580] font-bold">
                          Tire Slow {telemetry.tireSlowLeft.toFixed(1)}s
                        </span>
                      )}
                      {telemetry.lastHitZone && telemetry.lastHitZoneTimer > 0 && (
                        <span className="text-[#ffe4b8] font-bold">
                          {telemetry.lastHitZone === 'front'
                            ? 'Front Hit · 1.35× DMG'
                            : telemetry.lastHitZone === 'rear'
                              ? 'Rear Hit · 1.40× DMG'
                              : telemetry.lastHitZone === 'side'
                                ? 'Side Armor · 0.65× DMG'
                                : 'Roof Hit · 1.0× DMG'}
                        </span>
                      )}
                      {!telemetry.ejected &&
                        telemetry.rolloverRecoveryLeft <= 0.1 &&
                        telemetry.tireSlowLeft <= 0.1 &&
                        !(telemetry.lastHitZone && telemetry.lastHitZoneTimer > 0) &&
                        (telemetry.killFeed.length > 0 ? (
                          <div className="flex items-center gap-2.5 overflow-hidden min-w-0">
                            {telemetry.killFeed.slice(0, 3).map((k) => (
                              <span key={k.id} className="inline-flex items-center gap-1 whitespace-nowrap text-[8px] sm:text-[8.5px]">
                                <strong style={{ color: k.killerColor }}>{k.killerName}</strong>
                                <KillAssetBadge kind={k.assetKind} weapon={k.weapon} flagDrop={k.flagDrop} />
                                <strong style={{ color: k.victimColor }}>{k.victimName}</strong>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[rgba(182,218,196,0.75)] truncate">
                            {drive
                              ? 'FREE DRIVE · NO WEAPONS, TURRETS OR STATIONS · GARAGE RAMPS ARE OPEN'
                              : ctf.alphaFieldFlag.carrierTeam === 'bravo'
                              ? `INTERCEPT ${ctf.alphaFieldFlag.carrierName} · ${alphaFlagDist}M`
                              : ctf.bravoFieldFlag.carrierTeam === 'alpha'
                                ? `ESCORT ${ctf.bravoFieldFlag.carrierName} · ${bravoFlagDist}M`
                                : `OBJECTIVE: CAPTURE FAME FLAG · ${bravoFlagDist}M · BASE HEALS & REPAIRS`}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* SUB-ROW 3: Hazard-striped TACTICAL message line */}
            <div className="h-[19px] sm:h-[22px] flex items-stretch min-w-0">
              <div className="tac-panel overflow-hidden flex items-stretch w-full min-w-0">
                <span className="tac-hazard w-1.5 shrink-0" />
                <div className="px-2 bg-[rgba(14,22,18,0.92)] flex items-center gap-1.5 text-[7.5px] sm:text-[9px] font-mono-num font-bold uppercase tracking-[0.04em] text-[#e6f2ea] truncate w-full min-w-0">
                  <AlertTriangle className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#f0b940] shrink-0" />
                  <span className="text-[#f0b940] shrink-0">TACTICAL:</span>
                  <span className="truncate">{drive ? 'Explore the map: hills, mesas, lakes and the central garage' : tacticalSummary}</span>
                </div>
                <span className="tac-hazard w-1.5 shrink-0" />
              </div>
            </div>
          </div>

          {/* TOP-RIGHT: Compact Circular Phosphor CRT Radar */}
          <div className="flex items-start gap-1.5 shrink-0 pointer-events-auto">

            {/* Compact High-DPI Circular Phosphor CRT Radar + tucked zoom/heading chips */}
            {radarOn && !drawerOpen && (
              <div className="flex flex-col gap-1 items-stretch">
                <div className="tac-panel p-[4px] sm:p-[5px] w-[96px] sm:w-[114px]">
                  <button
                    type="button"
                    tabIndex={-1}
                    title="Open full tactical map & systems"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setDrawerTab('map');
                      setDrawerOpen(true);
                    }}
                    className="tac-screen cursor-pointer relative aspect-square w-full overflow-hidden rounded-[4px] flex items-center justify-center hover:brightness-110 transition-all"
                  >
                    <canvas
                      ref={miniMapCanvasRef}
                      width={220}
                      height={220}
                      className="w-[86px] h-[86px] sm:w-[102px] sm:h-[102px] rounded-full block"
                    />
                    {/* Live sweeping CRT radar wedge */}
                    <div
                      className="tac-radar-sweep pointer-events-none absolute inset-[2px] rounded-full"
                      style={{
                        background:
                          'conic-gradient(from 0deg, rgba(102,255,176,0.22) 0deg, rgba(102,255,176,0.0) 58deg, transparent 360deg)',
                      }}
                    />
                    {!radarHeadingUp && (
                      <span className="pointer-events-none absolute top-[1px] left-1/2 -translate-x-1/2 font-mono-num text-[7px] font-bold text-[#b8ffd9] drop-shadow">
                        N
                      </span>
                    )}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    tabIndex={-1}
                    title="Cycle radar zoom (180M / 380M / ALL)"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setRadarZoom((z) => (z === 'close' ? 'mid' : z === 'mid' ? 'full' : 'close'));
                    }}
                    className="cursor-pointer px-1 h-[18px] rounded-[3px] border border-[rgba(116,240,186,0.38)] bg-[rgba(10,28,22,0.92)] font-mono-num text-[7px] sm:text-[7.5px] font-bold text-[#8cf5c4] hover:brightness-125"
                  >
                    {RADAR_ZOOM_LABEL[radarZoom]}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    title="Toggle Heading-Up vs North-Up radar"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setRadarHeadingUp((h) => !h);
                    }}
                    className="cursor-pointer px-1 h-[18px] rounded-[3px] border border-[rgba(116,240,186,0.38)] bg-[rgba(10,28,22,0.92)] font-mono-num text-[7px] sm:text-[7.5px] font-bold text-[#8cf5c4] hover:brightness-125"
                  >
                    {radarHeadingUp ? 'HDG' : 'NTH'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* PRE-MATCH DRONE RECON BANNER */}
        {telemetry.droneActive && (
          <div className="fixed bottom-32 md:bottom-24 left-1/2 -translate-x-1/2 pointer-events-auto tac-panel p-1.5 flex items-center gap-2.5">
            <div className="tac-screen px-3 py-1 font-display font-bold text-[11px] uppercase tracking-[0.12em] text-[#ffd88a] whitespace-nowrap">
              Drone Recon · {telemetry.droneTimeLeft}s
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onSkipDrone();
              }}
              className="tac-btn tac-btn-amber cursor-pointer px-3 py-1 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap"
            >
              Skip [Space]
            </button>
          </div>
        )}

        {/* WAYPOINT BADGES matching reference component sheet (`CAPTURE 285M` amber / `DEFEND 338M ▸` steel blue) */}
        {!drive && !telemetry.droneActive &&
          telemetry.screenFlags.map((sf) => {
            const isBravoAttack = sf.side === 'bravo';
            return (
              <div
                key={sf.side}
                className="fixed pointer-events-none -translate-x-1/2 -translate-y-1/2 z-10"
                style={{
                  left: `${(sf.x * 100).toFixed(2)}%`,
                  top: `${(sf.y * 100).toFixed(2)}%`,
                }}
              >
                <div
                  className="px-2 py-1 rounded-[3px] border flex items-center gap-1 shadow-[0_3px_10px_rgba(0,0,0,0.55)] font-mono-num text-[9px] sm:text-[10px] font-bold uppercase leading-none whitespace-nowrap"
                  style={{
                    background: isBravoAttack
                      ? 'linear-gradient(180deg, rgba(186,28,46,0.92), rgba(112,18,32,0.94))'
                      : 'linear-gradient(180deg, rgba(24,26,32,0.92), rgba(184,84,12,0.94))',
                    borderColor: sf.state === 'carried' ? '#ffe066' : isBravoAttack ? '#e2e8f0' : '#ff9224',
                    color: '#fff6ea',
                  }}
                >
                  <Flag className="w-2.5 h-2.5 shrink-0" />
                  <span>{sf.actionLabel ?? sf.label}</span>
                  <span>{sf.dist}M</span>
                  {sf.state === 'carried' && <span className="text-[#ffe066]">●</span>}
                  {!sf.onScreen && (
                    <span
                      className="inline-block text-[10px] leading-none"
                      style={{ transform: `rotate(${sf.angleDeg}deg)` }}
                    >
                      ▸
                    </span>
                  )}
                </div>
              </div>
            );
          })}

        {/* COLORED POWER WHEEL WAYPOINT MARKERS (stay visible until toggled off or visited & left) */}
        {!drive && !telemetry.droneActive &&
          telemetry.screenWaypoints.map((wp) => (
            <div
              key={wp.type}
              className="fixed pointer-events-none -translate-x-1/2 -translate-y-1/2 z-10"
              style={{
                left: `${(wp.x * 100).toFixed(2)}%`,
                top: `${(wp.y * 100).toFixed(2)}%`,
              }}
            >
              <div
                className="px-2 py-1 rounded-[4px] border-[1.5px] flex items-center gap-1 shadow-[0_4px_14px_rgba(0,0,0,0.65)] font-mono-num text-[9px] sm:text-[10px] font-bold uppercase leading-none whitespace-nowrap backdrop-blur-sm"
                style={{
                  background: 'rgba(10, 18, 16, 0.86)',
                  borderColor: wp.color,
                  color: wp.color,
                  boxShadow: `0 0 12px ${wp.color}66`,
                }}
              >
                <MapPin className="w-3 h-3 shrink-0" />
                <span>{wp.label}</span>
                <span className="text-[#f4fbf6]">{wp.dist}M</span>
                {wp.visited && <span className="text-[#67f2a6] text-[8px]">✓</span>}
                {!wp.onScreen && (
                  <span
                    className="inline-block text-[10px] leading-none"
                    style={{ transform: `rotate(${wp.angleDeg}deg)` }}
                  >
                    ▸
                  </span>
                )}
              </div>
            </div>
          ))}

        {/* PROJECTED NUCLEAR LOCK-ON RETICLE */}
        {!drive && !telemetry.droneActive &&
          (telemetry.nukeState === 'locking' || telemetry.nukeState === 'armed') &&
          telemetry.nukeTargetStationId !== null && (
            <div
              className="fixed pointer-events-none -translate-x-1/2 -translate-y-1/2 z-20"
              style={{
                left: `${((telemetry.nukeTargetScreenX ?? 0.5) * 100).toFixed(2)}%`,
                top: `${((telemetry.nukeTargetScreenY ?? 0.5) * 100).toFixed(2)}%`,
              }}
            >
              <div
                className={`px-2 py-1 rounded-[4px] border-2 flex items-center gap-1.5 font-mono-num text-[9.5px] font-extrabold uppercase whitespace-nowrap shadow-[0_0_20px_rgba(180,255,34,0.65)] ${
                  telemetry.nukeState === 'armed'
                    ? 'bg-[rgba(90,14,10,0.9)] border-[#ffe600] text-[#ffe600] animate-pulse'
                    : 'bg-[rgba(18,32,6,0.88)] border-[#b4ff22] text-[#d9ff70]'
                }`}
              >
                <Radiation className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {telemetry.nukeState === 'armed'
                    ? `FIRE [N] · ${telemetry.nukeTargetName ?? ''}`
                    : `NUKE ${telemetry.nukeLockPct ?? 0}% · ${telemetry.nukeTargetName ?? ''}`}
                </span>
                <span className="text-white">{telemetry.nukeTargetDistM ?? 0}M</span>
                {!telemetry.nukeTargetOnScreen && (
                  <span
                    className="inline-block text-[10px] leading-none"
                    style={{ transform: `rotate(${telemetry.nukeTargetAngleDeg ?? 0}deg)` }}
                  >
                    ▸
                  </span>
                )}
              </div>
            </div>
          )}

        {/* LOWER RIGHT-SIDE GLOWING SQUAD COMMAND BUTTONS (cleanly above Nuke strip & symmetrical 3x3 button grid) */}
        {!drive && !telemetry.droneActive && (
          <div className="fixed right-[max(8px,env(safe-area-inset-right))] sm:right-[max(12px,env(safe-area-inset-right))] bottom-[calc(max(10px,env(safe-area-inset-bottom))+170px)] sm:bottom-[calc(max(10px,env(safe-area-inset-bottom))+172px)] md:bottom-[142px] z-20 flex flex-col gap-1.5 pointer-events-auto touch-none">
            <div className="flex items-center justify-end gap-1 pr-0.5 pointer-events-none">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_#67e8f9] animate-pulse" />
              <span className="font-mono-num text-[7px] sm:text-[7.5px] font-bold uppercase tracking-[0.18em] text-[#b8f4ff] drop-shadow">
                Squad
              </span>
            </div>

            <button
              type="button"
              tabIndex={-1}
              title="Call a teammate to travel together (click again at full squad to release)"
              onClick={(e) => {
                e.currentTarget.blur();
                onCallSupport();
              }}
              className={`group cursor-pointer relative overflow-hidden flex items-center gap-2 pl-1.5 pr-2.5 h-[38px] sm:h-[42px] rounded-xl backdrop-blur-md border transition-all active:scale-95 ${
                telemetry.supportCount > 0
                  ? 'bg-[#082c38]/82 hover:bg-[#0c3c4c]/88 border-cyan-300/85 text-cyan-50 shadow-[0_0_20px_rgba(34,211,238,0.48),inset_0_1px_0_rgba(200,250,255,0.4)]'
                  : 'bg-[#0b161c]/74 hover:bg-[#102530]/82 border-cyan-400/35 text-white shadow-[0_6px_16px_rgba(0,0,0,0.45)]'
              }`}
            >
              <span className="w-[26px] h-[26px] sm:w-[28px] sm:h-[28px] rounded-lg flex items-center justify-center bg-cyan-400/20 border border-cyan-300/70 shadow-[0_0_12px_rgba(34,211,238,0.65),inset_0_0_8px_rgba(103,232,249,0.4)]">
                <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#8cf8ff] drop-shadow-[0_0_6px_#22d3ee]" />
              </span>
              <div className="hidden sm:flex flex-col items-start leading-none">
                <span className="font-display font-extrabold text-[9.5px] uppercase tracking-[0.08em]">Call</span>
                <span className="font-mono-num text-[7px] text-cyan-200/80 uppercase mt-[2px]">Escort</span>
              </div>
              <span className="font-mono-num text-[9px] font-bold text-[#aef7ff] bg-cyan-400/20 border border-cyan-300/40 px-1.5 py-0.5 rounded-md">
                {telemetry.supportCount}/{Math.max(1, Math.floor(telemetry.totalUnits / 2) - 1)}
              </span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              title="Order support squad to stay & cover current position"
              onClick={(e) => {
                e.currentTarget.blur();
                onSetSupportOrder('cover');
              }}
              className={`cursor-pointer relative overflow-hidden flex items-center gap-2 pl-1.5 pr-2.5 h-[36px] sm:h-[40px] rounded-xl backdrop-blur-md border transition-all active:scale-95 ${
                telemetry.supportOrder === 'cover'
                  ? 'bg-[#083022]/85 border-emerald-300/90 text-emerald-50 shadow-[0_0_20px_rgba(52,211,153,0.52),inset_0_1px_0_rgba(209,250,229,0.4)]'
                  : 'bg-[#0a1714]/74 hover:bg-[#0f2920]/82 border-emerald-400/35 text-white shadow-[0_6px_16px_rgba(0,0,0,0.45)]'
              }`}
            >
              <span className="w-[26px] h-[26px] sm:w-[28px] sm:h-[28px] rounded-lg flex items-center justify-center bg-emerald-400/20 border border-emerald-300/65 shadow-[0_0_12px_rgba(52,211,153,0.6),inset_0_0_8px_rgba(110,231,183,0.35)]">
                <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#7ef7c3] drop-shadow-[0_0_6px_#34d399]" />
              </span>
              <div className="hidden sm:flex flex-col items-start leading-none">
                <span className="font-display font-extrabold text-[9.5px] uppercase tracking-[0.08em]">Cover</span>
                <span className="font-mono-num text-[7px] text-emerald-200/75 uppercase mt-[2px]">Hold Zone</span>
              </div>
              {telemetry.supportOrder === 'cover' && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_#34d399] animate-pulse" />
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              title="Order support squad to attack forward / locked position"
              onClick={(e) => {
                e.currentTarget.blur();
                onSetSupportOrder('attack');
              }}
              className={`cursor-pointer relative overflow-hidden flex items-center gap-2 pl-1.5 pr-2.5 h-[36px] sm:h-[40px] rounded-xl backdrop-blur-md border transition-all active:scale-95 ${
                telemetry.supportOrder === 'attack'
                  ? 'bg-[#361d06]/88 border-amber-300/90 text-amber-50 shadow-[0_0_20px_rgba(251,191,36,0.52),inset_0_1px_0_rgba(254,243,199,0.4)]'
                  : 'bg-[#1a130b]/74 hover:bg-[#2a1c0c]/82 border-amber-400/35 text-white shadow-[0_6px_16px_rgba(0,0,0,0.45)]'
              }`}
            >
              <span className="w-[26px] h-[26px] sm:w-[28px] sm:h-[28px] rounded-lg flex items-center justify-center bg-amber-400/20 border border-amber-300/65 shadow-[0_0_12px_rgba(251,191,36,0.62),inset_0_0_8px_rgba(253,224,71,0.35)]">
                <Crosshair className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#ffd978] drop-shadow-[0_0_6px_#f59e0b]" />
              </span>
              <div className="hidden sm:flex flex-col items-start leading-none">
                <span className="font-display font-extrabold text-[9.5px] uppercase tracking-[0.08em]">Attack</span>
                <span className="font-mono-num text-[7px] text-amber-200/75 uppercase mt-[2px]">Strike</span>
              </div>
              {telemetry.supportOrder === 'attack' && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_8px_#fbbf24] animate-pulse" />
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              title="Tight circular locked formation at MAX aim & defense systems"
              onClick={(e) => {
                e.currentTarget.blur();
                onSetSupportOrder('circle');
              }}
              className={`cursor-pointer relative overflow-hidden flex items-center gap-2 pl-1.5 pr-2.5 h-[36px] sm:h-[40px] rounded-xl backdrop-blur-md border transition-all active:scale-95 ${
                telemetry.supportOrder === 'circle'
                  ? 'bg-[#093245]/90 border-sky-200 text-sky-50 shadow-[0_0_24px_rgba(56,240,255,0.65),inset_0_1px_0_rgba(224,242,254,0.45)] ring-1 ring-cyan-200/80'
                  : 'bg-[#0a1620]/74 hover:bg-[#0f2636]/82 border-sky-400/35 text-white shadow-[0_6px_16px_rgba(0,0,0,0.45)]'
              }`}
            >
              <span className="w-[26px] h-[26px] sm:w-[28px] sm:h-[28px] rounded-lg flex items-center justify-center bg-sky-400/20 border border-sky-300/70 shadow-[0_0_14px_rgba(56,189,248,0.68),inset_0_0_8px_rgba(125,211,252,0.4)]">
                <Orbit className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#85e8ff] drop-shadow-[0_0_6px_#38bdf8] ${telemetry.supportOrder === 'circle' ? 'animate-spin' : ''}`} />
              </span>
              <div className="hidden sm:flex flex-col items-start leading-none">
                <span className="font-display font-extrabold text-[9.5px] uppercase tracking-[0.08em]">Circle</span>
                <span className="font-mono-num text-[7px] text-sky-200/80 uppercase mt-[2px]">Max Ring</span>
              </div>
              <span className={`font-mono-num text-[7px] font-bold px-1 py-0.5 rounded border ${
                telemetry.supportOrder === 'circle'
                  ? 'border-cyan-200 bg-cyan-300/25 text-cyan-50'
                  : 'border-sky-300/35 bg-sky-400/10 text-sky-200/80'
              }`}>
                MAX
              </span>
            </button>
          </div>
        )}

        {/* TARGETING & LOCK-ON RETICLE + TRACKING READOUT matching component sheet */}
        {!drive && !telemetry.droneActive && telemetry.lockTargetName && telemetry.lockProgress > 0.04 && (
          <>
            {telemetry.lockOnScreen && (
              <div
                className="fixed pointer-events-none -translate-x-1/2 -translate-y-1/2 z-20"
                style={{
                  left: `${(telemetry.lockScreenX * 100).toFixed(2)}%`,
                  top: `${(telemetry.lockScreenY * 100).toFixed(2)}%`,
                }}
              >
                <div className="w-[48px] h-[48px] relative">
                  {(() => {
                    const col =
                      telemetry.lockProgress >= 0.99
                        ? '#5cf29c'
                        : telemetry.lockStationary
                          ? '#55f0d6'
                          : '#f5b041';
                    return (
                      <>
                        <span className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2" style={{ borderColor: col }} />
                        <span className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2" style={{ borderColor: col }} />
                        <span className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2" style={{ borderColor: col }} />
                        <span className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2" style={{ borderColor: col }} />
                        <span className="absolute inset-[11px] rounded-full border border-dashed opacity-80" style={{ borderColor: col }} />
                        <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full" style={{ background: col }} />
                      </>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Phosphor CRT 3-Stage Tracking Banner clear of the right radar panel */}
            <div className="fixed top-[170px] sm:top-[24%] left-2 sm:left-1/2 sm:-translate-x-1/2 pointer-events-none z-20 max-w-[calc(100vw-138px)] sm:max-w-[320px]">
              {(() => {
                const stageCol =
                  telemetry.lockStage === 'locked'
                    ? '#5cf29c'
                    : telemetry.lockStage === 'tracking'
                      ? '#4be8da'
                      : '#f2b857';
                const stageText =
                  telemetry.lockStage === 'locked'
                    ? 'LOCKED'
                    : telemetry.lockStage === 'tracking'
                      ? 'TRACKING'
                      : 'ACQUIRING';
                const weakBadge =
                  telemetry.lockTargetWeakZone === 'rear'
                    ? 'REAR 1.4×'
                    : telemetry.lockTargetWeakZone === 'front'
                      ? 'FRONT 1.35×'
                      : telemetry.lockTargetWeakZone === 'side'
                        ? 'SIDE 0.65×'
                        : null;
                return (
                  <div
                    className="bg-[rgba(10,26,22,0.86)] border rounded-[4px] px-2 py-1.5 flex items-center gap-2 shadow-[0_6px_20px_rgba(0,0,0,0.48)]"
                    style={{ borderColor: `${stageCol}88` }}
                  >
                    <Crosshair className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" style={{ color: stageCol }} />
                    <div className="flex flex-col gap-0.5 min-w-[146px] sm:min-w-[196px]">
                      <div className="flex items-center justify-between gap-2 font-mono-num text-[9.5px] sm:text-[10.5px] font-bold uppercase tracking-[0.06em] leading-none">
                        <span style={{ color: stageCol }}>
                          {stageText} · {telemetry.lockTargetName}
                        </span>
                        <span className="text-[#c8f5dc] text-[8.5px]">
                          {telemetry.lockRangeM}M
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-[8px] uppercase text-[#a6f2cb] whitespace-nowrap">
                          {telemetry.lockPrecisionPct}%
                        </span>
                        <div className="flex-1 min-w-[54px]">
                          <SegmentedBar
                            pct={telemetry.lockProgress * 100}
                            segments={10}
                            color={stageCol}
                            heightClass="h-[5px]"
                          />
                        </div>
                        <span className="font-mono-num text-[8px] text-[#dbffea]">
                          {Math.round(telemetry.lockProgress * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 font-mono-num text-[7.5px] uppercase leading-none text-[#b5dec6]">
                        <span>HP {telemetry.lockTargetHpPct}%</span>
                        {weakBadge && (
                          <span
                            className="font-bold"
                            style={{
                              color:
                                telemetry.lockTargetWeakZone === 'side' ? '#7be0d6' : '#ff9e78',
                            }}
                          >
                            {weakBadge}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </>
        )}

        {/* MENU / TACTICAL SYSTEMS DRAWER */}
        {drawerOpen && (
          <aside
            aria-label="Tactical menu and systems"
            className="tac-panel fixed top-[58px] sm:top-[64px] right-2 sm:right-3.5 bottom-28 w-[min(324px,calc(100vw-16px))] p-2 flex flex-col pointer-events-auto z-30 overflow-hidden"
          >
            <div className="flex items-center justify-between gap-1 pb-2 border-b border-[rgba(20,26,20,0.7)]">
              <div className="flex items-center gap-1">
                {(['controls', 'map', 'daemons'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setDrawerTab(tab)}
                    className={`tac-btn cursor-pointer px-2.5 py-1 text-[10px] font-display font-bold uppercase tracking-wider ${
                      drawerTab === tab ? 'tac-btn-auto-on' : 'tac-btn-olive'
                    }`}
                  >
                    {tab === 'controls' ? 'Sys' : tab === 'map' ? 'Map' : `30 D (${telemetry.liveParticles})`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setDrawerOpen(false)}
                className="tac-btn tac-btn-olive cursor-pointer p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {drawerTab === 'controls' ? (
              <div className="flex-1 overflow-y-auto pt-2 flex flex-col gap-2.5">
                {/* Quick Utility Grid */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={onCycleCamera}
                    className="tac-btn tac-btn-olive cursor-pointer py-2 flex flex-col items-center gap-0.5 text-[9px] font-mono-num uppercase"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#ffb47a]" />
                    <span>{CAM_LABELS[telemetry.cameraMode]}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cycleWeatherQuick}
                    className="tac-btn tac-btn-olive cursor-pointer py-2 flex flex-col items-center gap-0.5 text-[9px] font-mono-num uppercase"
                  >
                    <WeatherIcon className="w-3.5 h-3.5 text-[#88c8ff]" />
                    <span>{telemetry.weather}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleLights}
                    className={`tac-btn cursor-pointer py-2 flex flex-col items-center gap-0.5 text-[9px] font-mono-num uppercase ${
                      telemetry.lightsOn ? 'tac-btn-amber' : 'tac-btn-olive'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span>{telemetry.lightsOn ? 'Lgt On' : 'Lgt Off'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleAudio}
                    className={`tac-btn cursor-pointer py-2 flex flex-col items-center gap-0.5 text-[9px] font-mono-num uppercase ${
                      audioOn ? 'tac-btn-auto-on' : 'tac-btn-olive'
                    }`}
                  >
                    {audioOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span>{audioOn ? 'Sound' : 'Muted'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onReset}
                    className="tac-btn tac-btn-olive cursor-pointer py-2 flex flex-col items-center gap-0.5 text-[9px] font-mono-num uppercase"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#67f2a6]" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setScoreboardOpen(true);
                    }}
                    className="tac-btn tac-btn-olive cursor-pointer py-2 flex flex-col items-center gap-0.5 text-[9px] font-mono-num uppercase"
                  >
                    <Trophy className="w-3.5 h-3.5 text-[#ffd066]" />
                    <span>Board</span>
                  </button>
                </div>

                {/* Music Player */}
                <div className="tac-screen px-2.5 py-2 flex items-center justify-between">
                  <span className="font-mono-num text-[9.5px] uppercase text-[#a8d8bc]">MP3 Radio Deck</span>
                  <Mp3Player />
                </div>

                {/* Volume & Radar Quick Settings */}
                <div className="tac-screen px-2.5 py-2 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-[9px] uppercase text-[#b8dfc5] w-14">Audio</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(audioVol * 100)}
                      onChange={(e) => onAudioVolChange(Number(e.target.value) / 100)}
                      className="tac-range flex-1"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-[9px] uppercase text-[#b8dfc5] w-14">SFX</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(sfxVol * 100)}
                      onChange={(e) => onSfxVolChange(Number(e.target.value) / 100)}
                      className="tac-range flex-1"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={onToggleRadar}
                      className={`tac-btn cursor-pointer px-3 py-1 text-[9.5px] font-mono-num uppercase ${
                        radarOn ? 'tac-btn-auto-on' : 'tac-btn-olive'
                      }`}
                    >
                      Radar: {radarOn ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={onToggleAutoFire}
                      className={`tac-btn cursor-pointer px-3 py-1 text-[9.5px] font-mono-num uppercase ${
                        telemetry.autoFire ? 'tac-btn-auto-on' : 'tac-btn-olive'
                      }`}
                    >
                      Auto-Aim: {telemetry.autoFire ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                {/* Daylight & Weather Selectors */}
                <div className="tac-screen px-2.5 py-2 flex flex-col gap-2">
                  <div>
                    <div className="flex items-center justify-between text-[9px] font-mono-num uppercase text-[#9fd2b4] mb-1">
                      <span className="flex items-center gap-1">
                        {telemetry.isNight ? (
                          <Moon className="w-3 h-3 text-[#8bb4e8]" />
                        ) : telemetry.timeHour < 8 ? (
                          <Sunrise className="w-3 h-3 text-[#f4aa6e]" />
                        ) : telemetry.timeHour > 16.5 ? (
                          <Sunset className="w-3 h-3 text-[#f08358]" />
                        ) : (
                          <Sun className="w-3 h-3 text-[#ffd98a]" />
                        )}
                        Daylight
                      </span>
                      <span>{formatSolarClock(telemetry.timeHour)}</span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {TIME_MODES.map((tm) => (
                        <button
                          key={tm}
                          type="button"
                          onClick={() => onSetTimeMode(tm)}
                          className={`cursor-pointer py-1 rounded-[3px] text-[8.5px] uppercase font-mono-num font-bold ${
                            telemetry.timeMode === tm
                              ? 'bg-[#67f2a6] text-[#0c1c14]'
                              : 'bg-[rgba(255,255,255,0.08)] text-[#c6e2cf]'
                          }`}
                        >
                          {tm}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-mono-num uppercase text-[#9fd2b4] mb-1">
                      Weather
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {WEATHER_ORDER.map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onSetWeather(mode)}
                          className={`cursor-pointer py-1 rounded-[3px] text-[8.5px] uppercase font-mono-num font-bold ${
                            telemetry.weatherMode === mode
                              ? 'bg-[#66c2ff] text-[#0b1926]'
                              : 'bg-[rgba(255,255,255,0.08)] text-[#c6e2cf]'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-mono-num uppercase text-[#9fd2b4] mb-1">
                      Camera
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(['chase', 'cockpit', 'hood', 'orbit'] as CameraMode[]).map((cm) => (
                        <button
                          key={cm}
                          type="button"
                          onClick={() => onSetCamera(cm)}
                          className={`cursor-pointer py-1 rounded-[3px] text-[8.5px] uppercase font-mono-num font-bold ${
                            telemetry.cameraMode === cm
                              ? 'bg-[#f0a84a] text-[#1a1308]'
                              : 'bg-[rgba(255,255,255,0.08)] text-[#c6e2cf]'
                          }`}
                        >
                          {cm}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onRegenerateSeed}
                  className="tac-btn tac-btn-olive cursor-pointer py-2 text-[10px] font-mono-num uppercase tracking-wider"
                >
                  New Eroded World (Seed {telemetry.seed % 10000})
                </button>
              </div>
            ) : drawerTab === 'map' ? (
              <div className="pt-2 flex flex-col gap-2 overflow-y-auto">
                <div className="tac-screen relative p-1">
                  <canvas ref={mapCanvasRef} width={320} height={320} className="w-full h-auto block rounded-[2px]" />
                  <div className="mt-1 flex items-center justify-between text-[9px] font-mono-num text-[#b8e2c6]">
                    <span className="flex items-center gap-1">
                      <Compass className="w-3 h-3 text-[#67f2a6]" />
                      {telemetry.headingDeg}° · Alt {telemetry.altitude}m
                    </span>
                    <span>Roll {telemetry.rollDeg}°</span>
                  </div>
                  <div className="mt-1.5 pt-1 border-t border-[rgba(106,232,174,0.16)] grid grid-cols-3 gap-x-2 gap-y-0.5 font-mono-num text-[7.5px] uppercase text-[#c8e8d4]">
                    <span className="text-[#32e68e]">+ Heal</span>
                    <span className="text-[#ffd159]">◆ Armory</span>
                    <span className="text-[#38e8ff]">◎ Prox</span>
                    <span className="text-[#ff7847]">▲ Rocket</span>
                    <span className="text-[#c9ff47]">» Speed</span>
                    <span className="text-[#ff3d71]">‖ Guns</span>
                    <span className="text-[#14f0d0]">◉ Wheels</span>
                    <span className="text-[#d946ef]">⫝ Multi</span>
                    <span className="text-[#38bdf8]">⇪ Jump</span>
                    <span className="text-[#60a5fa]">⛨ Shield</span>
                    <span className="text-[#fb923c]">⟲ Ovrclk</span>
                    <span className="text-[#a855f7]">∪ Magnet</span>
                    <span className="text-[#4ade80]">⊕ Regen</span>
                    <span className="text-[#818cf8]">ϟ EMP</span>
                    <span className="text-[#fef08a]">⌖ Optics</span>
                    <span className="text-[#f87171]">✹ Blast</span>
                    <span className="text-[#ffe8a3]">★ Titan</span>
                    <span className="text-[#00ffe1]">★ Hyper</span>
                    <span className="text-[#ff2ad4]">★ Rail</span>
                    <span className="text-[#ffae00]">★ Nova</span>
                    <span className="text-[#ffd54a]">◇ Lock</span>
                  </div>
                </div>
                <div className="tac-screen p-2 grid grid-cols-4 gap-1 font-mono-num text-[9px]">
                  {(['FL', 'FR', 'RL', 'RR'] as const).map((lbl, i) => (
                    <div key={lbl} className="flex flex-col gap-0.5">
                      <div className="flex justify-between text-[#b8e2c6]">
                        <span>{lbl}</span>
                        <span>{telemetry.suspension[i]}%</span>
                      </div>
                      <SegmentedBar
                        pct={telemetry.suspension[i]}
                        segments={6}
                        color={telemetry.suspension[i] > 80 ? '#ff6256' : '#67f2a6'}
                        heightClass="h-[4px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto pt-2 flex flex-col gap-1">
                {telemetry.daemons.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onToggleDaemon(d.id, !d.active)}
                    className={`tac-screen cursor-pointer w-full text-left px-2 py-1.5 ${
                      d.active ? '' : 'opacity-45'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[9.5px] font-mono-num">
                      <span className="text-[#dcf2e2] truncate">
                        {String(d.id).padStart(2, '0')} · {d.name}
                      </span>
                      <span className="text-[#67f2a6] shrink-0 ml-1">{d.flowRate}/s</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}

        {/* MatchScreen & SuperMapAtlas are rendered full-bleed outside the scaled HUD wrapper below */}

        {/* TRANSPARENT HEALING GARAGE BAR — positioned cleanly ABOVE the bottom buttons */}
        {telemetry.inHealingGarage && !drawerOpen && !scoreboardOpen && !atlasOpen && !gfxOpen && !telemetry.gunnerMode && (
          <div className="pointer-events-none fixed bottom-[calc(max(10px,env(safe-area-inset-bottom))+142px)] left-[max(8px,env(safe-area-inset-left))] sm:left-[max(10px,env(safe-area-inset-left))] max-w-[calc(100%-96px)] md:bottom-[104px] md:left-1/2 md:-translate-x-1/2 md:max-w-[540px] z-30 rounded-lg border border-teal-300/45 bg-black/22 backdrop-blur-xs shadow-[0_4px_18px_rgba(0,0,0,0.28)]">
            <div className="px-2.5 py-1.5 flex items-center gap-2 sm:gap-3">
              <div className="flex flex-col leading-tight min-w-0">
                <div className="flex items-center gap-1.5">
                  <Shield className="w-3 h-3 text-teal-200 shrink-0 drop-shadow" />
                  <span className="font-display text-[9px] sm:text-[10px] font-extrabold uppercase tracking-[0.08em] text-teal-50 truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    {(telemetry.garageLiftHeight ?? 0) > 0.25
                      ? `Lift +${(telemetry.garageLiftHeight ?? 0).toFixed(1)}m · Servicing`
                      : telemetry.inTerraceView
                        ? 'Garage Bay · On Lift'
                        : '5× Healing Garage'}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-2 font-mono-num text-[7.5px] sm:text-[8.5px] text-white/95 whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  <span>HP {Math.round(telemetry.hp)}/{Math.round(telemetry.maxHp)}</span>
                  <span className="text-amber-200 font-bold">WPN +100%</span>
                  <span className="text-sky-200 font-bold">ARM {telemetry.upgradeLevel}/6</span>
                  <span className="text-lime-200 hidden sm:inline">
                    {telemetry.hp < telemetry.maxHp ? 'REPAIR 5×' : 'READY'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleSuperView?.()}
                  className={`tac-btn pointer-events-auto cursor-pointer shrink-0 px-2 py-1 text-[8px] sm:text-[8.5px] font-display font-bold uppercase tracking-wider ${
                    telemetry.superView ? 'tac-btn-blue text-sky-100' : 'tac-btn-auto-on text-[#d8ffe6]'
                  }`}
                >
                  {telemetry.superView ? 'Exit View' : 'Super View'}
                </button>
                <button
                  type="button"
                  onClick={() => onExitGarage?.()}
                  className="tac-btn tac-btn-red pointer-events-auto cursor-pointer shrink-0 px-2.5 py-1 text-[8px] sm:text-[8.5px] font-display font-extrabold uppercase tracking-wider flex items-center gap-1 ring-1 ring-red-300/80 text-white shadow-[0_0_12px_rgba(239,68,68,0.55)]"
                >
                  <LogOut className="w-2.5 h-2.5 shrink-0" />
                  <span>Exit Garage</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {drive && !telemetry.gunnerMode && (
          <div className="pointer-events-none fixed top-[150px] left-1/2 -translate-x-1/2 z-30 border border-amber-200/70 bg-black/45 px-3 py-1 font-display text-[11px] font-extrabold uppercase tracking-[0.1em] text-amber-50">
            Free drive · {Math.round(telemetry.speedKmh ?? 0)} km/h · {Math.max(0, (telemetry.totalUnits ?? 1) - 1)} other buggies
          </div>
        )}

        {/* NO-FIRE ZONE badge on the garage deck and ramps */}
        {!drive && telemetry.garage?.inSafeZone && !telemetry.gunnerMode && (
          <div className="pointer-events-none fixed top-[150px] left-1/2 -translate-x-1/2 z-30 border border-teal-300/70 bg-black/45 px-3 py-1 font-display text-[11px] font-extrabold uppercase tracking-[0.1em] text-teal-100">
            No-fire zone · garage
          </div>
        )}

        {/* GARAGE PARKING SPOTS: automatic skill upgrades, player's pick or weakest first */}
        {!drive && telemetry.garage?.onDeck && !drawerOpen && !scoreboardOpen && !atlasOpen && !gfxOpen && !telemetry.gunnerMode && (
          <GarageParkingPanel garage={telemetry.garage} onPick={(p) => onSetGaragePick?.(p)} />
        )}

        {/* COMPACT SYSTEM 1 (THERMAL / SLIPSTREAM) & WORLD READOUT */}
        <div className="pointer-events-none fixed bottom-2 left-1/2 -translate-x-1/2 hidden md:flex items-center gap-2 rounded-md border border-white/12 bg-[#090c12]/80 px-2.5 py-1 backdrop-blur-sm font-mono-num text-[9px] text-white/80 z-20">
          <span className="text-[#ff9c3b] font-bold">
            {telemetry.currentWorldCode ?? 'W-01'} {telemetry.currentWorldName ?? 'Helios Basin'}
          </span>
          <span className="text-white/30">|</span>
          <span style={{ color: telemetry.superCarAccentHex ?? '#ff7a18' }} className="font-bold">
            {telemetry.superCarName ?? 'SOLARIS TITAN'}
          </span>
          <span className="text-white/30">|</span>
          <span className={telemetry.thermalHeatPct && telemetry.thermalHeatPct > 75 ? 'text-red-400 font-bold' : 'text-amber-300'}>
            HEAT {telemetry.thermalHeatPct ?? 0}%
          </span>
          <span className="text-sky-300">
            OD {telemetry.overdrivePct ?? 0}%
          </span>
          {telemetry.slipstreamActive && (
            <span className="text-cyan-300 font-bold animate-pulse">
              SLIPSTREAM
            </span>
          )}
          <span className="text-white/30">|</span>
          <span className="text-teal-300">
            RELAY {telemetry.relaySignalPct ?? 88}%
          </span>
          <span className="text-emerald-300">
            {telemetry.activeDaemons} DAEMONS
          </span>
        </div>

        {/* FLIP UPRIGHT CALLOUT */}
        {telemetry.inverted && (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onReset();
            }}
            className="tac-btn tac-btn-red fixed bottom-44 md:bottom-28 left-1/2 -translate-x-1/2 pointer-events-auto cursor-pointer px-4 py-2 text-xs font-display font-bold uppercase tracking-wider flex items-center gap-2"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Flip Upright [R]
          </button>
        )}

        {/* DESKTOP BOTTOM-LEFT: Green-to-Maroon Buggy Hit Map */}
        <div className="fixed bottom-4 left-4 hidden md:block">
          <CarHealthMap
            parts={telemetry.parts}
            lastHitZone={telemetry.lastHitZoneTimer > 0 ? telemetry.lastHitZone : null}
            upgradeLevel={telemetry.upgradeLevel}
            moduleLevels={telemetry.moduleLevels}
            domeProtected={telemetry.domeProtected}
            stationaryArmorActive={telemetry.stationaryArmorActive}
          />
        </div>

        {/* MOBILE LEFT: Compact toggleable Green-to-Maroon Buggy Hit Map */}
        {!drawerOpen && !scoreboardOpen && !atlasOpen && !gfxOpen && !telemetry.gunnerMode && (
          <div
            className={`fixed left-[max(8px,env(safe-area-inset-left))] sm:left-[max(10px,env(safe-area-inset-left))] md:hidden z-20 ${
              telemetry.inHealingGarage
                ? 'bottom-[calc(max(10px,env(safe-area-inset-bottom))+198px)]'
                : 'bottom-[calc(max(10px,env(safe-area-inset-bottom))+134px)]'
            }`}
          >
            <CarHealthMap
              compact
              parts={telemetry.parts}
              lastHitZone={telemetry.lastHitZoneTimer > 0 ? telemetry.lastHitZone : null}
              upgradeLevel={telemetry.upgradeLevel}
              moduleLevels={telemetry.moduleLevels}
              domeProtected={telemetry.domeProtected}
              stationaryArmorActive={telemetry.stationaryArmorActive}
            />
          </div>
        )}

        {/* SPEEDOMETER + POWER WHEEL: Strictly separated left zone above steering slider (mobile) and neatly beside armor map (desktop) */}
        <div className="fixed bottom-[calc(max(10px,env(safe-area-inset-bottom))+74px)] left-[max(8px,env(safe-area-inset-left))] sm:left-[max(10px,env(safe-area-inset-left))] md:bottom-4 md:left-[174px] flex items-end gap-1.5 sm:gap-2 z-20">
          <div className="relative flex flex-col gap-1">
            {powerUpToast && (
              <div
                className="tac-panel p-[2px] absolute bottom-[calc(100%+6px)] left-0 pointer-events-none whitespace-nowrap shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
                style={{ borderColor: powerUpToast.colorHex }}
              >
                <div className="tac-screen px-2 py-1 flex items-center gap-1.5 font-mono-num uppercase leading-none">
                  <span
                    className="inline-block w-2 h-2 rounded-full shrink-0"
                    style={{ background: powerUpToast.colorHex, boxShadow: `0 0 8px ${powerUpToast.colorHex}` }}
                  />
                  <span className="text-[9px] font-bold" style={{ color: powerUpToast.colorHex }}>
                    {powerUpToast.name} LV {powerUpToast.level}
                  </span>
                  <span className="text-[8.5px] font-bold text-[#eefcf3]">
                    {powerUpToast.gainLabel}
                  </span>
                </div>
              </div>
            )}
            <div
              className="tac-panel p-[3px] sm:p-[4px] w-[96px] sm:w-[132px] md:w-[216px] transition-shadow duration-300"
              style={
                powerUpFlash && powerUpToast
                  ? {
                      boxShadow: `0 0 18px ${powerUpToast.colorHex}88, inset 0 0 8px ${powerUpToast.colorHex}44`,
                      borderColor: powerUpToast.colorHex,
                    }
                  : undefined
              }
            >
              <div className="tac-screen px-2 sm:px-2.5 py-1 flex flex-col gap-[3px]">
                <div className="flex items-baseline justify-between gap-1 whitespace-nowrap">
                  <div className="flex items-baseline gap-0.5">
                    <span className="font-mono-num text-[17px] sm:text-[19px] md:text-[26px] font-bold leading-none text-[#e8f8ee]">
                      {telemetry.speedKmh}
                    </span>
                    <span className="text-[7px] sm:text-[8px] md:text-[9.5px] font-mono-num font-bold uppercase text-[#a8ccb4]">
                      KM/H
                    </span>
                  </div>
                  <span className="font-mono-num text-[8px] sm:text-[9px] md:text-[11px] font-bold text-[#dbeee0]">
                    {telemetry.rpm.toLocaleString()}
                    <span className="hidden md:inline text-[9px] text-[#a0c2ac] ml-0.5">RPM</span>
                  </span>
                </div>
                <div className="h-[4px] md:h-[5px] w-full bg-[rgba(10,20,16,0.9)] rounded-[1px] overflow-hidden border border-[rgba(100,220,158,0.2)]">
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: `${Math.max(8, Math.round(telemetry.rpmNorm * 100))}%`,
                      background:
                        powerUpFlash && powerUpToast
                          ? powerUpToast.colorHex
                          : 'linear-gradient(90deg, #4ae890 0%, #a5df64 62%, #f0a84a 100%)',
                    }}
                  />
                </div>
                {/* Live dash enhancement readout ticks */}
                <div className="hidden md:flex items-center justify-between gap-1 pt-[1px] font-mono-num text-[7px] uppercase leading-none text-[#a8ccb4]">
                  <span className={telemetry.speedBoostPct > 0 ? 'text-[#c7ff33] font-bold' : ''}>
                    SPD+{telemetry.speedBoostPct}%
                  </span>
                  <span className={telemetry.wheelsLevel > 0 ? 'text-[#14f0d1] font-bold' : ''}>
                    W{telemetry.wheelsLevel}
                  </span>
                  <span className={telemetry.jumpLevel > 0 ? 'text-[#38c7ff] font-bold' : ''}>
                    J{telemetry.jumpLevel}
                  </span>
                  <span className={telemetry.shieldLevel > 0 ? 'text-[#4d9eff] font-bold' : ''}>
                    S{telemetry.shieldLevel}
                  </span>
                  <span className={telemetry.reloadLevel > 0 ? 'text-[#ff8c24] font-bold' : ''}>
                    OC{telemetry.reloadLevel}
                  </span>
                  <span className={telemetry.multishotCount > 1 ? 'text-[#d947f2] font-bold' : ''}>
                    ×{telemetry.multishotCount}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive radial Power Wheel — desktop & tablet */}
          <div className="hidden md:block">
            <PowerWheel
              stationLevels={telemetry.stationLevels}
              chargingType={telemetry.chargingStationType}
              chargingPct={telemetry.chargingStationPct}
              flashType={powerUpFlash && powerUpToast ? powerUpToast.type : null}
              size={60}
              activeWaypoints={telemetry.activeWaypoints}
              onToggleWaypoint={onToggleWaypoint}
              magnifier={telemetry.magnifier}
              wheelMode={telemetry.wheelMode}
              onSetWheelMode={onSetWheelMode}
              decodingActive={telemetry.decodingActive}
              decodingTargetName={telemetry.decodingTargetName}
              decodingTargetLevel={telemetry.decodingTargetLevel}
              decodingPct={telemetry.decodingPct}
              decodingDurationSec={telemetry.decodingDurationSec}
              decodingHasTarget={telemetry.decodingHasTarget}
              decodingDouble={telemetry.decodingDouble}
            />
          </div>
          {/* Compact radial Power Wheel — mobile (clean gap from right-side action cluster) */}
          <div className="md:hidden">
            <PowerWheel
              stationLevels={telemetry.stationLevels}
              chargingType={telemetry.chargingStationType}
              chargingPct={telemetry.chargingStationPct}
              flashType={powerUpFlash && powerUpToast ? powerUpToast.type : null}
              size={40}
              compact
              activeWaypoints={telemetry.activeWaypoints}
              onToggleWaypoint={onToggleWaypoint}
              magnifier={telemetry.magnifier}
              wheelMode={telemetry.wheelMode}
              onSetWheelMode={onSetWheelMode}
              decodingActive={telemetry.decodingActive}
              decodingTargetName={telemetry.decodingTargetName}
              decodingTargetLevel={telemetry.decodingTargetLevel}
              decodingPct={telemetry.decodingPct}
              decodingDurationSec={telemetry.decodingDurationSec}
              decodingHasTarget={telemetry.decodingHasTarget}
              decodingDouble={telemetry.decodingDouble}
            />
          </div>
        </div>

        {/* Non-blocking Enemy Superstructure Siege Bar (requires 2+ teammates to breach!) */}
        {!drive && telemetry.targetStationSiege && !drawerOpen && !scoreboardOpen && !atlasOpen && !gfxOpen && !telemetry.gunnerMode && (
          <div className="fixed bottom-[126px] md:bottom-[72px] left-1/2 -translate-x-1/2 z-10 pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-xl backdrop-blur-md bg-black/65 border border-white/25 font-mono-num text-[9px] text-white shadow-lg">
            <div className="flex flex-col gap-0.5 min-w-[185px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wider text-[#ff7a85] truncate">
                  {telemetry.targetStationSiege.name} · T{telemetry.targetStationSiege.turretLevel}
                </span>
                <span className={telemetry.targetStationSiege.shieldedSolo ? 'text-[#ffd066] font-bold' : 'text-[#38f0ff] font-bold'}>
                  {telemetry.targetStationSiege.shieldedSolo ? 'SHIELDED 12%' : 'BREACH!'}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, Math.min(100, (telemetry.targetStationSiege.hp / Math.max(1, telemetry.targetStationSiege.maxHp)) * 100))}%`,
                    backgroundColor: telemetry.targetStationSiege.shieldedSolo ? '#ffaa00' : '#38f0ff',
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[7.5px] text-white/75">
                <span>{telemetry.targetStationSiege.hp}/{telemetry.targetStationSiege.maxHp} HP</span>
                <span>{telemetry.targetStationSiege.allyCount}/2+ ALLIES · {telemetry.targetStationSiege.distM}m</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[7px] text-white/70 border-t border-white/10 pt-0.5">
                <span className="text-[#ffd066]">ARM {telemetry.targetStationSiege.armorPct ?? 0}%</span>
                <span className="text-[#ff6b7a]">LOCK {telemetry.targetStationSiege.activeLocks ?? 0}</span>
                <span>DMG {telemetry.targetStationSiege.damageDealt ?? 0}/{telemetry.targetStationSiege.damageTaken ?? 0}</span>
                <span className="text-[#38f0ff]">K{telemetry.targetStationSiege.kills ?? 0}</span>
              </div>
              <div className={`text-[7.5px] font-bold ${telemetry.targetStationSiege.overheated ? 'text-[#7ef9a9]' : 'text-white/75'}`}>
                {telemetry.targetStationSiege.weaponLabel}
                {telemetry.targetStationSiege.overheated ? ' · OVERHEATED, PUSH NOW' : ''}
              </div>
            </div>
            {telemetry.targetStationSiege.shieldedSolo && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCallSupport();
                  onSetSupportOrder('attack');
                }}
                className="pointer-events-auto cursor-pointer px-2 py-1 rounded-lg bg-[#ff7a18] hover:brightness-115 text-black font-display font-extrabold text-[9px] uppercase tracking-wider whitespace-nowrap"
              >
                Call Squad
              </button>
            )}
          </div>
        )}

        {/* Non-blocking Power Station Gun & Damage Report Card */}
        {!drive && !telemetry.garage?.onDeck && !telemetry.targetStationSiege && telemetry.powerStationReport && !drawerOpen && !scoreboardOpen && !atlasOpen && !gfxOpen && !telemetry.gunnerMode && (() => {
          const rpt = telemetry.powerStationReport;
          const hpPct = Math.max(0, Math.min(100, (rpt.hp / Math.max(1, rpt.maxHp)) * 100));
          const teamLabel = rpt.owner === 'alpha' ? 'AIM' : rpt.owner === 'bravo' ? 'FAME' : 'NEUTRAL';
          const accent = rpt.owner === 'alpha' ? '#38f0ff' : rpt.owner === 'bravo' ? '#ff6b7a' : '#ffd066';
          const bandColor =
            rpt.lastRangeBand === 'CLOSE'
              ? '#ff6b7a'
              : rpt.lastRangeBand === 'MID'
                ? '#ffd066'
                : rpt.lastRangeBand === 'LONG'
                  ? '#38f0ff'
                  : 'rgba(255,255,255,0.5)';
          return (
            <div className="fixed bottom-[126px] md:bottom-[72px] left-1/2 -translate-x-1/2 z-10 pointer-events-none flex flex-col gap-0.5 min-w-[215px] max-w-[300px] px-3 py-1.5 rounded-xl backdrop-blur-md bg-black/62 border border-white/22 font-mono-num text-[8.5px] text-white shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wider truncate" style={{ color: accent }}>
                  {rpt.name} · T{rpt.turretLevel}
                </span>
                <span className="flex items-center gap-1.5 shrink-0 text-[7.5px] font-bold">
                  <span className="flex items-center gap-0.5 px-1 py-0.25 rounded bg-black/55 border border-white/15" title="Approaching enemy RGB threat indicator">
                    <span className={`w-2 h-2 rounded-full ${rpt.threatLevel === 'red' ? 'bg-[#ff2638] shadow-[0_0_6px_#ff2638]' : 'bg-[#3a1216]'}`} />
                    <span className={`w-2 h-2 rounded-full ${rpt.threatLevel === 'green' || !rpt.threatLevel ? 'bg-[#22ff7a] shadow-[0_0_6px_#22ff7a]' : 'bg-[#0c2d19]'}`} />
                    <span className={`w-2 h-2 rounded-full ${rpt.threatLevel === 'blue' ? 'bg-[#28b8ff] shadow-[0_0_6px_#28b8ff]' : 'bg-[#0b2336]'}`} />
                  </span>
                  <span style={{ color: accent }}>{teamLabel}</span>
                  <span className="px-1 rounded bg-white/10" style={{ color: bandColor }}>
                    {(rpt.decodedCooldownSec ?? 0) > 0 ? `OFF ${rpt.decodedCooldownSec}s` : rpt.lastRangeBand}
                  </span>
                </span>
              </div>
              <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{ width: `${hpPct}%`, backgroundColor: accent }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[7.5px] text-white/80">
                <span>HP {rpt.hp}/{rpt.maxHp}</span>
                <span className="text-[#ffd066]">ARM {rpt.armorPct}%</span>
                <span className="text-[#ff6b7a]">LOCK {rpt.activeLocks}</span>
                <span>{rpt.distM}m</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[7px] text-white/75 border-t border-white/12 pt-0.5">
                <span className="text-[#7ef9a9]">OUT {rpt.damageDealt}</span>
                <span className="text-[#ff9c7a]">IN {rpt.damageTaken}</span>
                <span>HITS {rpt.hitsLanded}/{rpt.shotsFired}</span>
                <span className="text-[#38f0ff]">K {rpt.kills}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[7px] text-white/75">
                <span className="font-bold">{rpt.weaponLabel}</span>
                <span className={rpt.overheated ? 'text-[#ff6b7a] font-bold' : ''}>
                  {rpt.overheated ? 'OVERHEATED' : `HEAT ${rpt.heatPct ?? 0}%`}
                </span>
              </div>
              {rpt.lastTargetName && (
                <div className="text-[7px] text-white/70 truncate">
                  TARGET: <span className="text-white font-bold uppercase">{rpt.lastTargetName}</span>
                </div>
              )}
            </div>
          );
        })()}

        {/* DESKTOP BOTTOM-RIGHT: Complementary Weapon Select Card + Action Strip (with proper LOCK 2x button) */}
        {!drive && telemetry.battle && (
          <div className="fixed left-[172px] bottom-[92px] hidden md:block pointer-events-none z-10">
            <BattleStrip battle={telemetry.battle} />
          </div>
        )}
        {!drive && (<div className="fixed bottom-4 right-4 hidden md:flex flex-col items-end gap-2 pointer-events-auto">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Full Stop Lock: freeze vehicle, raise shields, 2x weapon power [H]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullStopLock?.();
              }}
              className={`tac-btn cursor-pointer px-3 py-2 text-[10.5px] font-display font-extrabold uppercase tracking-wider flex items-center gap-1.5 ${
                telemetry.fullStopLock
                  ? 'tac-btn-auto-on ring-2 ring-cyan-300 text-cyan-50 shadow-[0_0_18px_rgba(34,211,238,0.65)] animate-pulse'
                  : 'tac-btn-amber ring-1 ring-amber-300/50 text-[#fff3cf]'
              }`}
            >
              <Shield className={`w-3.5 h-3.5 ${telemetry.fullStopLock ? 'text-cyan-200 drop-shadow-[0_0_6px_#22d3ee]' : 'text-amber-200'}`} />
              {telemetry.fullStopLock ? 'LOCKED [H]' : 'LOCK 2× [H]'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Squad lockdown: nearby teammates brace at 3x damage and systems [Y]"
              disabled={(telemetry.battle?.lockdownCooldown ?? 0) > 0}
              onClick={(e) => {
                e.currentTarget.blur();
                onTeamLockdown?.();
              }}
              className={`tac-btn cursor-pointer px-3 py-2 text-[10.5px] font-display font-extrabold uppercase tracking-wider flex items-center gap-1.5 ${
                (telemetry.battle?.lockdownActive ?? 0) > 0
                  ? 'tac-btn-amber ring-2 ring-amber-300 shadow-[0_0_16px_rgba(255,176,32,0.6)] text-[#fff3cf]'
                  : (telemetry.battle?.lockdownCooldown ?? 0) > 0
                    ? 'tac-btn-olive opacity-65'
                    : 'tac-btn-amber ring-1 ring-amber-300/50 text-[#fff3cf]'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-amber-200" />
              {(telemetry.battle?.lockdownCooldown ?? 0) > 0
                ? `SQUAD ${telemetry.battle?.lockdownCooldown}s`
                : 'SQUAD LOCK 3× [Y]'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleGunner();
              }}
              className="tac-btn tac-btn-blue cursor-pointer px-3 py-2 text-[10.5px] font-display font-bold uppercase tracking-wider flex items-center gap-1.5 ring-1 ring-[#38f0ff]/60"
            >
              <Target className="w-3.5 h-3.5 text-[#7ef9ff]" />
              Gunner [V]
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleAutoFire();
              }}
              className={`tac-btn cursor-pointer px-3 py-2 text-[10.5px] font-display font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                telemetry.autoFire ? 'tac-btn-auto-on' : 'tac-btn-olive'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              Auto [G]
            </button>
            <button
              type="button"
              tabIndex={-1}
              {...bindTouch('jump')}
              className="tac-btn tac-btn-blue cursor-pointer px-3 py-2 text-[10.5px] font-display font-bold uppercase tracking-wider flex items-center gap-1"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              Jump [J]
            </button>
            <button
              type="button"
              tabIndex={-1}
              disabled={telemetry.powerCooldown > 0.05}
              onClick={(e) => {
                e.currentTarget.blur();
                onFirePower();
              }}
              className={`tac-btn cursor-pointer px-3 py-2 text-[10.5px] font-display font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                telemetry.powerCooldown <= 0.05 ? 'tac-btn-red' : 'tac-btn-olive opacity-60 cursor-not-allowed'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              {telemetry.lockQueuedWeapon === 'power'
                ? `${Math.round(telemetry.lockProgress * 100)}%`
                : telemetry.powerCooldown <= 0.05
                  ? 'PWR [E]'
                  : `${telemetry.powerCooldown.toFixed(1)}s`}
            </button>
            <button
              type="button"
              tabIndex={-1}
              disabled={telemetry.superRocketCooldown > 0.05}
              onClick={(e) => {
                e.currentTarget.blur();
                onFireSuper();
              }}
              className={`tac-btn cursor-pointer px-3.5 py-2 text-[10.5px] font-display font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                telemetry.superRocketCooldown <= 0.05 ? 'tac-btn-amber' : 'tac-btn-olive opacity-65 cursor-not-allowed'
              }`}
            >
              <Rocket className="w-3.5 h-3.5" />
              {telemetry.lockQueuedWeapon === 'super'
                ? `${Math.round(telemetry.lockProgress * 100)}%`
                : telemetry.superRocketCooldown <= 0.05
                  ? 'SUP [B]'
                  : `${telemetry.superRocketCooldown.toFixed(1)}s`}
            </button>
            {onTriggerNuke && (
              <button
                type="button"
                tabIndex={-1}
                disabled={telemetry.nukeState === 'spent' || telemetry.nukeState === 'in_flight'}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerNuke();
                }}
                title="Tactical Nuclear Warhead: 1 per vehicle lifetime · 10s manual lock · 1/4 map range · Resets station to neutral [N]"
                className={`tac-btn cursor-pointer px-3.5 py-2 text-[10.5px] font-display font-extrabold uppercase tracking-wider flex items-center gap-1.5 ${
                  telemetry.nukeState === 'armed'
                    ? 'tac-btn-red ring-2 ring-[#ffe600] text-[#fff8c2] shadow-[0_0_20px_rgba(255,68,34,0.85)] animate-pulse'
                    : telemetry.nukeState === 'locking'
                      ? 'bg-[#2a4208] border border-[#b4ff22] text-[#d9f99d]'
                      : telemetry.nukeState === 'spent' || telemetry.nukeState === 'in_flight'
                        ? 'tac-btn-olive opacity-45 cursor-not-allowed'
                        : 'bg-[#23330a] border border-[#9be824] text-[#d8ff78] hover:brightness-120'
                }`}
              >
                <Radiation className="w-3.5 h-3.5" />
                {telemetry.nukeState === 'armed'
                  ? 'FIRE NUKE [N]'
                  : telemetry.nukeState === 'locking'
                    ? `LOCK ${(telemetry.nukeLockSec ?? 0).toFixed(1)}s`
                    : telemetry.nukeState === 'in_flight'
                      ? 'IN FLIGHT'
                      : telemetry.nukeState === 'spent'
                        ? 'NUKE SPENT'
                        : 'NUKE [N]'}
              </button>
            )}
          </div>

          {/* Exact Weapon Select Card matching component sheet */}
          <div className="tac-panel p-[5px] w-[224px]">
            <div className="tac-screen px-2.5 py-1.5 flex items-center justify-between gap-2">
              <div className="leading-tight">
                <div className="text-[8px] font-mono-num uppercase text-[#9cc2aa]">
                  Weapon Select:
                </div>
                <div className="font-display font-bold text-[12px] tracking-[0.06em] uppercase text-[#e6f8ec]">
                  Rifle {rifleLabel}
                </div>
                <div className="font-mono-num text-[9.5px] text-[#c2e4cc]">
                  AMMO: <span className="text-[#67f2a6] font-bold">∞</span>
                </div>
              </div>
              {/* Brass bullet stack graphic */}
              <div className="flex items-end gap-[3px]" aria-hidden="true">
                {[1, 2, 3, 4].map((b) => (
                  <div key={b} className="flex flex-col items-center">
                    <span className="w-[5px] h-[6px] rounded-t-full bg-[#e6b355]" />
                    <span className="w-[5px] h-[14px] bg-[#c8983e] border-t border-[#785820]" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>)}

        {/* MOBILE COMPACT NUKE LAUNCHER STRIP directly above the symmetrical 3×3 grid */}
        {!drive && onTriggerNuke && (
          <div className="fixed bottom-[calc(max(10px,env(safe-area-inset-bottom))+134px)] right-[max(8px,env(safe-area-inset-right))] sm:right-[max(10px,env(safe-area-inset-right))] flex items-center gap-1 pointer-events-auto md:hidden z-20">
            <button
              type="button"
              aria-label="Squad lockdown [Y]"
              disabled={(telemetry.battle?.lockdownCooldown ?? 0) > 0}
              onClick={(e) => {
                e.currentTarget.blur();
                onTeamLockdown?.();
              }}
              className={`tac-btn px-2 h-[28px] text-[8.5px] font-display font-bold uppercase flex items-center gap-1 ${
                (telemetry.battle?.lockdownCooldown ?? 0) > 0 ? 'tac-btn-olive opacity-65' : 'tac-btn-amber text-[#fff3cf]'
              }`}
            >
              <Users className="w-3 h-3" />
              {(telemetry.battle?.lockdownCooldown ?? 0) > 0 ? `${telemetry.battle?.lockdownCooldown}s` : 'Squad 3×'}
            </button>
            {(telemetry.nukeState === 'locking' || telemetry.nukeState === 'armed') && (telemetry.nukeStationsInRange ?? 0) > 1 && onCycleNukeTarget && (
              <button
                type="button"
                aria-label="Cycle nuclear target station"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleNukeTarget(1);
                }}
                className="tac-btn bg-[#1f3306] border border-[#a3e635] px-2 h-[28px] text-[8.5px] font-display font-bold uppercase text-[#d9f99d]"
              >
                TGT
              </button>
            )}
            {(telemetry.nukeState === 'locking' || telemetry.nukeState === 'armed') && onCancelNuke && (
              <button
                type="button"
                aria-label="Cancel nuclear lock"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCancelNuke();
                }}
                className="tac-btn bg-[#3a1210] border border-red-400/70 px-2 h-[28px] text-[9px] font-bold text-red-200"
              >
                ×
              </button>
            )}
            <button
              type="button"
              aria-label="Tactical Nuclear Warhead [N]"
              disabled={telemetry.nukeState === 'spent' || telemetry.nukeState === 'in_flight'}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerNuke();
              }}
              className={`tac-btn px-2.5 h-[28px] text-[9px] font-display font-extrabold uppercase tracking-wider flex items-center gap-1 whitespace-nowrap ${
                telemetry.nukeState === 'armed'
                  ? 'tac-btn-red ring-2 ring-[#ffe600] text-[#fff8c2] shadow-[0_0_16px_rgba(255,68,34,0.85)] animate-pulse'
                  : telemetry.nukeState === 'locking'
                    ? 'bg-[#2a4208] border border-[#b4ff22] text-[#d9f99d]'
                    : telemetry.nukeState === 'spent' || telemetry.nukeState === 'in_flight'
                      ? 'tac-btn-olive opacity-45'
                      : 'bg-[#23330a] border border-[#9be824] text-[#d8ff78]'
              }`}
            >
              <Radiation className="w-3 h-3 shrink-0" />
              <span>
                {telemetry.nukeState === 'armed'
                  ? 'FIRE NUKE'
                  : telemetry.nukeState === 'locking'
                    ? `LOCK ${(telemetry.nukeLockSec ?? 0).toFixed(0)}/10s`
                    : telemetry.nukeState === 'in_flight'
                      ? 'AWAY'
                      : telemetry.nukeState === 'spent'
                        ? 'USED'
                        : 'NUKE'}
              </span>
            </button>
          </div>
        )}

        {/* MOBILE UNIFIED 3×3 SYMMETRICAL BUTTON GRID — all 9 buttons identical size & aligned */}
        <div className="fixed bottom-[max(10px,env(safe-area-inset-bottom))] right-[max(8px,env(safe-area-inset-right))] sm:right-[max(10px,env(safe-area-inset-right))] grid grid-cols-4 gap-1 pointer-events-auto touch-none md:hidden z-20">
          {/* GAS: 3x the area of a standard button, full grid height in column 4 under the right thumb */}
          <button
            type="button"
            aria-label="Throttle gas"
            {...bindTouch('gas')}
            className="tac-btn tac-btn-gas col-start-4 row-start-1 row-span-3 w-[62px] sm:w-[70px] h-full text-[13px] sm:text-[14px] font-display font-extrabold uppercase tracking-[0.06em] flex items-center justify-center touch-none whitespace-nowrap"
          >
            Gas
          </button>
          {/* Row 1: GUN | AUTO | JUMP */}
          <button
            type="button"
            aria-label="Manual gunner optic view"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleGunner();
            }}
            className="tac-btn tac-btn-blue w-[62px] sm:w-[70px] h-[40px] sm:h-[42px] text-[8.5px] sm:text-[9.5px] font-display font-bold uppercase tracking-wide flex items-center justify-center gap-1 whitespace-nowrap ring-1 ring-[#38f0ff]/55"
          >
            <Target className="w-3 h-3 shrink-0 text-[#7ef9ff]" />
            <span>Gun</span>
          </button>
          <button
            type="button"
            aria-label="Toggle auto-gunner"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAutoFire();
            }}
            className={`tac-btn w-[62px] sm:w-[70px] h-[40px] sm:h-[42px] text-[8.5px] sm:text-[9.5px] font-display font-bold uppercase tracking-wide flex items-center justify-center gap-1 whitespace-nowrap ${
              telemetry.autoFire ? 'tac-btn-auto-on' : 'tac-btn-olive'
            }`}
          >
            <Crosshair className="w-3 h-3 shrink-0" />
            <span>Auto</span>
          </button>
          <button
            type="button"
            aria-label="Jump"
            {...bindTouch('jump')}
            className="tac-btn tac-btn-blue w-[62px] sm:w-[70px] h-[40px] sm:h-[42px] text-[8.5px] sm:text-[9.5px] font-display font-bold uppercase tracking-wide flex items-center justify-center gap-1 touch-none whitespace-nowrap"
          >
            <ArrowUp className="w-3 h-3 shrink-0" />
            <span>Jump</span>
          </button>

          {/* Row 2: LOCK 2× | PWR | SUP */}
          <button
            type="button"
            aria-label="Full Stop Lock: freeze vehicle, raise shields, 2x weapon power [H]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullStopLock?.();
            }}
            className={`tac-btn w-[62px] sm:w-[70px] h-[40px] sm:h-[42px] text-[8px] sm:text-[9px] font-display font-extrabold uppercase tracking-tight flex items-center justify-center gap-0.5 whitespace-nowrap ${
              telemetry.fullStopLock
                ? 'tac-btn-auto-on ring-1 ring-cyan-300 text-cyan-50 shadow-[0_0_16px_rgba(34,211,238,0.6)] animate-pulse'
                : 'tac-btn-amber text-[#fff3cf]'
            }`}
          >
            <Shield className={`w-2.5 h-2.5 shrink-0 ${telemetry.fullStopLock ? 'text-cyan-200' : 'text-amber-200'}`} />
            <span>{telemetry.fullStopLock ? 'LOCKED' : 'LOCK 2×'}</span>
          </button>
          <button
            type="button"
            aria-label="Fire power rocket"
            disabled={telemetry.powerCooldown > 0.05}
            onClick={(e) => {
              e.currentTarget.blur();
              onFirePower();
            }}
            className={`tac-btn w-[62px] sm:w-[70px] h-[40px] sm:h-[42px] text-[8.5px] sm:text-[9.5px] font-display font-bold uppercase tracking-wide flex items-center justify-center gap-1 font-mono-num whitespace-nowrap ${
              telemetry.powerCooldown <= 0.05 ? 'tac-btn-red' : 'tac-btn-olive opacity-65'
            }`}
          >
            <Flame className="w-3 h-3 shrink-0" />
            <span>
              {telemetry.lockQueuedWeapon === 'power'
                ? `${Math.round(telemetry.lockProgress * 100)}%`
                : telemetry.powerCooldown <= 0.05
                  ? 'PWR'
                  : `${telemetry.powerCooldown.toFixed(0)}s`}
            </span>
          </button>
          <button
            type="button"
            aria-label="Launch Super Rocket"
            disabled={telemetry.superRocketCooldown > 0.05}
            onClick={(e) => {
              e.currentTarget.blur();
              onFireSuper();
            }}
            className={`tac-btn w-[62px] sm:w-[70px] h-[40px] sm:h-[42px] text-[8.5px] sm:text-[9.5px] font-display font-bold uppercase tracking-wide flex items-center justify-center gap-1 font-mono-num whitespace-nowrap ${
              telemetry.superRocketCooldown <= 0.05 ? 'tac-btn-amber' : 'tac-btn-olive opacity-65'
            }`}
          >
            <Rocket className="w-3 h-3 shrink-0" />
            <span>
              {telemetry.lockQueuedWeapon === 'super'
                ? `${Math.round(telemetry.lockProgress * 100)}%`
                : telemetry.superRocketCooldown <= 0.05
                  ? 'SUP'
                  : `${telemetry.superRocketCooldown.toFixed(0)}s`}
            </span>
          </button>

          {/* Row 3: DRIFT | BRK (two cells wide); GAS fills column 4 */}
          <button
            type="button"
            aria-label="Handbrake drift"
            {...bindTouch('handbrake')}
            className="tac-btn tac-btn-blue w-[62px] sm:w-[70px] h-[40px] sm:h-[42px] text-[8.5px] sm:text-[9.5px] font-display font-bold uppercase tracking-wide flex items-center justify-center touch-none whitespace-nowrap"
          >
            Drift
          </button>
          <button
            type="button"
            aria-label="Brake or reverse"
            {...bindTouch('brake')}
            className="tac-btn tac-btn-red col-span-2 w-full h-[40px] sm:h-[42px] text-[8.5px] sm:text-[9.5px] font-display font-bold uppercase tracking-wide flex items-center justify-center touch-none whitespace-nowrap"
          >
            Brk
          </button>
        </div>

        {/* MOBILE BOTTOM-LEFT STEERING SLIDER (fits cleanly beside the 3×3 button grid with zero overlap) */}
        <div className="fixed bottom-[max(10px,env(safe-area-inset-bottom))] left-[max(8px,env(safe-area-inset-left))] right-[278px] sm:right-[312px] flex items-end gap-2 pointer-events-none md:hidden z-20">
          <div
            role="slider"
            aria-label="Steering slider"
            aria-valuemin={-100}
            aria-valuemax={100}
            aria-valuenow={Math.round(steerSliderVal * 100)}
            tabIndex={-1}
            onPointerDown={(e) => {
              e.preventDefault();
              steerPointerRef.current = e.pointerId;
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
              applySteerFromClientX(e.currentTarget, e.clientX);
            }}
            onPointerMove={(e) => {
              if (steerPointerRef.current !== e.pointerId) return;
              e.preventDefault();
              applySteerFromClientX(e.currentTarget, e.clientX);
            }}
            onPointerUp={(e) => {
              if (steerPointerRef.current !== e.pointerId) return;
              e.preventDefault();
              releaseSteer();
            }}
            onPointerCancel={releaseSteer}
            onLostPointerCapture={releaseSteer}
            className="tac-panel relative flex-1 min-w-[88px] max-w-[320px] h-[64px] flex items-center justify-between px-3 pointer-events-auto touch-none overflow-hidden"
          >
            {/* Hazard warning strips along top & bottom edges */}
            <span className="tac-hazard absolute top-0 left-4 w-9 h-[3px] opacity-80 pointer-events-none" />
            <span className="tac-hazard absolute top-0 right-4 w-9 h-[3px] opacity-80 pointer-events-none" />
            <span className="tac-hazard absolute bottom-0 left-4 w-9 h-[3px] opacity-80 pointer-events-none" />
            <span className="tac-hazard absolute bottom-0 right-4 w-9 h-[3px] opacity-80 pointer-events-none" />

            {/* Recessed inner track with calibrated tick ruler */}
            <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-[4px] bg-[#161c17] border border-[rgba(180,200,180,0.22)] pointer-events-none">
              {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((t) => (
                <span
                  key={t}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 bg-[rgba(205,222,206,0.48)]"
                  style={{
                    left: `${50 + t * 11.5}%`,
                    width: t === 0 ? '2.5px' : '1.5px',
                    height: t === 0 ? '18px' : '9px',
                  }}
                />
              ))}
            </div>

            <span
              className={`relative z-10 text-sm font-bold ${
                steerSliderVal < -0.1 ? 'text-[#67f2a6]' : 'text-[#cad6ca]'
              }`}
            >
              ◀
            </span>
            <span
              className={`relative z-10 text-sm font-bold ${
                steerSliderVal > 0.1 ? 'text-[#67f2a6]' : 'text-[#cad6ca]'
              }`}
            >
              ▶
            </span>

            {/* Tactile bolted rectangular thumb handle */}
            <span
              className="absolute top-1/2 w-[32px] h-[44px] -translate-x-1/2 -translate-y-1/2 rounded-[5px] border-[1.5px] border-[#111512] shadow-[0_4px_12px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(235,245,235,0.45)] pointer-events-none flex items-center justify-center gap-[3px]"
              style={{
                left: `${50 + steerSliderVal * 34}%`,
                background: 'linear-gradient(180deg, #687369 0%, #3d453e 100%)',
                transition: steerPointerRef.current === null ? 'left 90ms ease-out' : 'none',
              }}
            >
              <span className="w-[2px] h-[22px] rounded-full bg-[#e4eee5]/70" />
              <span className="w-[3px] h-[26px] rounded-full bg-[#e4eee5] shadow-[0_0_4px_rgba(0,0,0,0.5)]" />
              <span className="w-[2px] h-[22px] rounded-full bg-[#e4eee5]/70" />
            </span>
          </div>

          {/* COMPACT SLIM LIVE SCORE BOX (wide mobile screens beside slider) */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Live score and flag status"
            onClick={(e) => {
              e.currentTarget.blur();
              setScoreboardOpen((v) => !v);
            }}
            className="tac-panel hidden min-[560px]:flex shrink-0 h-[40px] w-[72px] p-[2px] pointer-events-auto cursor-pointer overflow-hidden"
          >
            <div className="tac-screen w-full h-full px-1 flex flex-col items-center justify-center gap-[1px] leading-none">
              <div className="flex items-center justify-center gap-1 font-mono-num text-[9.5px] font-bold tracking-tight whitespace-nowrap">
                <span className="text-[#ff9224]">{telemetry.teamScores.alpha}</span>
                <span className="text-[#7d9c8c] text-[7.5px]">:</span>
                <span className="text-[#ff4554]">{telemetry.teamScores.bravo}</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 font-mono-num text-[6.5px] font-bold uppercase whitespace-nowrap">
                <span
                  className={`flex items-center gap-[1px] ${
                    ctf.alphaFieldFlag.state === 'home' ? 'text-[#ff9224]' : 'text-[#f2b857]'
                  }`}
                >
                  {ctf.alphaFieldFlag.state === 'home' ? (
                    <Flag className="w-2 h-2 shrink-0 fill-[#ff9224]" />
                  ) : (
                    <FlagOff className="w-2 h-2 shrink-0" />
                  )}
                  <span>S</span>
                </span>
                <span
                  className={`flex items-center gap-[1px] ${
                    ctf.bravoFieldFlag.state === 'home' ? 'text-[#ff6259]' : 'text-[#f2b857]'
                  }`}
                >
                  {ctf.bravoFieldFlag.state === 'home' ? (
                    <Flag className="w-2 h-2 shrink-0 fill-[#ff6259]" />
                  ) : (
                    <FlagOff className="w-2 h-2 shrink-0" />
                  )}
                  <span>N</span>
                </span>
              </div>
            </div>
          </button>
        </div>
      </div>

      <MatchScreen
        open={scoreboardOpen}
        winnerTeam={telemetry.winnerTeam}
        teamScores={telemetry.teamScores}
        teamStations={telemetry.teamStations}
        targetScore={telemetry.teamTargetScore}
        scoreboard={telemetry.scoreboard}
        alphaFlagState={ctf.alphaFieldFlag.state}
        bravoFlagState={ctf.bravoFieldFlag.state}
        onClose={() => setScoreboardOpen(false)}
        onRematch={() => {
          setScoreboardOpen(false);
          onRematch();
        }}
      />

      <SuperMapAtlas
        open={atlasOpen}
        currentWorldId={telemetry.currentWorldId ?? 0}
        portalChargePct={telemetry.portalChargePct ?? 72}
        onClose={() => setAtlasOpen(false)}
        onWarpWorld={(id) => onWarpWorld?.(id)}
      />

      {/* LAYERED 60 FPS VIDEO GRAPHICS ENGINE PANEL (Always sharp DOM outside scaled HUD) */}
      {gfxOpen && (
        <div className="fixed top-14 right-3 z-50 w-[268px] rounded-xl border border-emerald-400/35 bg-[#0a0f16]/95 p-3 text-[#f4efe8] shadow-2xl backdrop-blur-md select-none">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <div className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-emerald-300" />
              <span className="font-display text-xs font-extrabold uppercase tracking-wider">
                Video Graphics Engine
              </span>
            </div>
            <button
              type="button"
              onClick={() => setGfxOpen(false)}
              className="cursor-pointer p-1 rounded hover:bg-white/10 text-white/70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-2.5 flex items-center justify-between text-[10px] font-mono-num">
            <span className="text-emerald-300 font-bold">
              {telemetry.gfxFps ?? 60} FPS · {telemetry.gfxTierLabel ?? 'BALANCED'}
            </span>
            <span className="text-white/60">DPR {telemetry.gfxDpr ?? 1}×</span>
          </div>

          {/* Auto 60 FPS toggle + Quality Tier Selector */}
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSetGfxAuto?.(!(telemetry.gfxAuto ?? true))}
              className={`cursor-pointer flex-1 py-1.5 rounded text-[10px] font-display font-bold uppercase tracking-wider border ${
                telemetry.gfxAuto ?? true
                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                  : 'border-white/15 bg-white/5 text-white/70'
              }`}
            >
              {(telemetry.gfxAuto ?? true) ? 'Auto 60 FPS ON' : 'Manual Mode'}
            </button>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-1">
            {['SURV', 'LOW', 'PERF', 'BAL', 'HIGH', 'ULTRA'].map((lbl, idx) => {
              const active = (telemetry.gfxTier ?? 3) === idx;
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => onSetGfxTier?.(idx)}
                  className={`cursor-pointer py-1 rounded text-[9px] font-mono-num font-bold uppercase border ${
                    active
                      ? 'border-amber-400 bg-amber-500/30 text-amber-100'
                      : 'border-white/10 bg-white/5 text-white/65 hover:bg-white/10'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>

          {/* Individual 3D Video Layer Switches (HUD & Menus stay untouched!) */}
          <div className="mt-2.5 pt-2 border-t border-white/10">
            <div className="text-[9px] font-display uppercase tracking-widest text-white/50 mb-1.5">
              Render Layers (HUD Always Sharp)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['background', 'Background'],
                  ['terrain', 'Terrain'],
                  ['vehicles', 'Vehicles'],
                  ['explosions', 'Explosions'],
                  ['lighting', 'Lighting'],
                ] as Array<[GraphicsLayerKey, string]>
              ).map(([key, label]) => {
                const on = telemetry.gfxLayers?.[key] ?? true;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onSetGfxLayer?.(key, !on)}
                    className={`cursor-pointer px-2 py-1 rounded text-[10px] font-display font-semibold uppercase tracking-wide border flex items-center justify-between ${
                      on
                        ? 'border-teal-400/50 bg-teal-500/20 text-teal-100'
                        : 'border-white/10 bg-black/40 text-white/40 line-through'
                    }`}
                  >
                    <span>{label}</span>
                    <span className={`w-1.5 h-1.5 rounded-full ${on ? 'bg-teal-300' : 'bg-white/25'}`} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const POSTURE_LABELS: Record<string, string> = {
  balanced: 'Balanced',
  aggressive: 'Siege',
  defensive: 'Hold',
  expand: 'Expand',
  flag_rush: 'Flag rush',
};

/** Group odds and team momentum readout (numbers from battleMath.ts). */
function BattleStrip({ battle }: { battle: NonNullable<TelemetrySnapshot['battle']> }) {
  const mult = battle.attackMult;
  const multColor = mult >= 1.02 ? 'text-[#5ef29e]' : mult <= 0.98 ? 'text-[#ff8a8a]' : 'text-[#e6f8ec]';
  return (
    <div className="tac-screen px-2.5 py-1.5 min-w-[236px] font-mono-num text-[9.5px] text-[#c2e4cc]">
      <div className="flex items-center justify-between gap-2">
        <span className="uppercase text-[8px] text-[#9cc2aa]">Battle momentum · {battle.teamSize}v{battle.teamSize}</span>
        <span className={`font-bold text-[11px] ${multColor}`}>DMG ×{mult.toFixed(2)}</span>
      </div>
      <div className="mt-1 flex items-center gap-1.5">
        <span className="w-9 text-[#ff9b4a] font-bold">AIM</span>
        <span className="flex-1 h-[5px] bg-white/10">
          <span className="block h-full bg-[#ff8c1a]" style={{ width: `${battle.alphaMomentum}%` }} />
        </span>
        <span className="w-6 text-right">{battle.alphaMomentum}</span>
      </div>
      <div className="mt-0.5 flex items-center gap-1.5">
        <span className="w-9 text-[#ff6b75] font-bold">FAME</span>
        <span className="flex-1 h-[5px] bg-white/10">
          <span className="block h-full bg-[#ff3b47]" style={{ width: `${battle.bravoMomentum}%` }} />
        </span>
        <span className="w-6 text-right">{battle.bravoMomentum}</span>
      </div>
      <div className="mt-1 flex justify-between gap-2">
        <span>
          Fight {battle.groupAllies}v{battle.groupEnemies}
          {battle.groupEnemies > 0 ? ` · P${battle.allyPower} vs P${battle.enemyPower}` : ' · no contact'}
        </span>
        <span className="text-[#ffe08a]">P{battle.playerPower}</span>
      </div>
      {battle.postures && (
        <div className="mt-0.5 flex justify-between gap-2 text-[8.5px] uppercase">
          <span>AIM plan: <span className="text-[#ffb36b]">{POSTURE_LABELS[battle.postures.alpha] ?? battle.postures.alpha}</span></span>
          <span>FAME plan: <span className="text-[#ff8a92]">{POSTURE_LABELS[battle.postures.bravo] ?? battle.postures.bravo}</span></span>
        </div>
      )}
      {(battle.lockdownActive > 0 || battle.lockdownCombo > 0) && (
        <div className="mt-0.5 text-[#ffb020] font-bold">
          Lockdown {battle.lockdownActive} locked{battle.lockdownCombo > 0 ? ` · combo +${battle.lockdownCombo}` : ''}
        </div>
      )}
    </div>
  );
}

const GARAGE_SKILL_LABELS: Array<[StationType, string]> = [
  ['power_guns', 'Guns'],
  ['power_shield', 'Shield'],
  ['power_speed', 'Speed'],
  ['power_rocket', 'Rockets'],
  ['power_regen', 'Regen'],
  ['power_wheels', 'Wheels'],
  ['power_multishot', 'Multishot'],
  ['power_jump', 'Jump'],
  ['power_reload', 'Overclock'],
  ['power_magnet', 'Magnet'],
  ['power_emp', 'EMP'],
  ['power_crit', 'Optics'],
  ['power_blast', 'Blast'],
  ['power_proximity', 'Proximity'],
];

/** Parking-spot panel shown on the garage deck: progress and which skill to upgrade. */
function GarageParkingPanel({
  garage,
  onPick,
}: {
  garage: NonNullable<TelemetrySnapshot['garage']>;
  onPick: (pick: StationType | 'auto') => void;
}) {
  const label = (k: StationType | null) => GARAGE_SKILL_LABELS.find(([t]) => t === k)?.[1] ?? '—';
  const status =
    garage.cooldownSec > 0
      ? `Spots rest your buggy for ${garage.cooldownSec}s`
      : garage.spot === null
        ? `Stop in a free spot (${garage.spotsFree}/${garage.spotsTotal} free)`
        : garage.levelsThisVisit >= garage.maxPerVisit
          ? 'Visit complete'
          : `Spot ${garage.spot + 1} · upgrading ${label(garage.nextSkill)} ${garage.progressPct}%`;
  return (
    <div className="pointer-events-auto fixed top-[182px] right-[max(8px,env(safe-area-inset-right))] md:right-4 z-30 w-[268px] max-w-[calc(100vw-16px)] tac-screen px-2.5 py-2 font-mono-num text-[10px] text-[#d8f4e6]">
      <div className="flex items-center justify-between">
        <span className="font-display font-bold text-[11px] uppercase tracking-[0.06em] text-teal-100">Garage parking</span>
        <span>{garage.levelsThisVisit}/{garage.maxPerVisit} levels</span>
      </div>
      <div className="mt-1 h-[5px] bg-white/10">
        <span className="block h-full bg-teal-300" style={{ width: `${garage.spot === null ? 0 : garage.progressPct}%` }} />
      </div>
      <div className="mt-1 text-[9.5px]">{status}</div>
      <div className="mt-1.5 text-[8.5px] uppercase text-[#9cc2aa]">Upgrade</div>
      <div className="mt-0.5 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onPick('auto');
          }}
          className={`tac-btn px-2 py-1 text-[9px] font-bold uppercase ${garage.pick === 'auto' ? 'tac-btn-auto-on' : 'tac-btn-olive'}`}
        >
          Auto · weakest
        </button>
        {GARAGE_SKILL_LABELS.map(([t, l]) => (
          <button
            key={t}
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onPick(t);
            }}
            className={`tac-btn px-1.5 py-1 text-[9px] font-bold uppercase ${garage.pick === t ? 'tac-btn-auto-on' : 'tac-btn-olive'}`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
