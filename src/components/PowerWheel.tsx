import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, X, Zap } from 'lucide-react';
import type { StationLevels, StationType, TelemetrySnapshot, WheelActionMode } from '../game/types';
import { DOOM_COLOR_FAMILIES, getStationDoomColor } from '../game/weaponsMagnifier';

export interface PowerWheelItem {
  key: keyof StationLevels;
  short: string;
  title: string;
  color: string;
  effect: string;
  formatBonus: (level: number) => string;
}

export const POWER_WHEEL_ITEMS: PowerWheelItem[] = [
  {
    key: 'upgrade',
    short: 'ARM',
    title: 'Armory Bay',
    color: '#ffc733',
    effect: 'Upgrades rifle Mk tier, white armor kit & gunner dome',
    formatBonus: (lv) => (lv <= 0 ? 'MK I' : `MK ${lv >= 6 ? 'III' : lv >= 3 ? 'II' : 'I'}`),
  },
  {
    key: 'power_proximity',
    short: 'AIM',
    title: 'Proximity Turret',
    color: '#26dcff',
    effect: 'Boosts auto-gunner accuracy & turret damage per level',
    formatBonus: (lv) => `+${lv * 4}%`,
  },
  {
    key: 'power_rocket',
    short: 'RKT',
    title: 'Rocket Foundry',
    color: '#ff5c24',
    effect: 'Increases rocket impact power & launcher punch',
    formatBonus: (lv) => `+${lv * 4}%`,
  },
  {
    key: 'power_speed',
    short: 'SPD',
    title: 'Turbo Drive',
    color: '#c7ff33',
    effect: 'Raises top driving speed & acceleration torque',
    formatBonus: (lv) => `+${lv * 4}%`,
  },
  {
    key: 'power_guns',
    short: 'GUN',
    title: 'Gun Array',
    color: '#ff3870',
    effect: 'Adds heavier calibre cannons & extra muzzle firepower',
    formatBonus: (lv) => `+${lv * 14}%`,
  },
  {
    key: 'power_wheels',
    short: 'WHL',
    title: 'Wheel System',
    color: '#14f0d1',
    effect: 'Upgrades tires for higher grip, bounce control & speed',
    formatBonus: (lv) => `+${Math.round(lv * 7.5)}%`,
  },
  {
    key: 'power_multishot',
    short: 'MLT',
    title: 'Salvo Splitter',
    color: '#d947f2',
    effect: 'Fires multiple simultaneous projectiles per shot',
    formatBonus: (lv) => `×${1 + Math.min(4, Math.floor((lv + 1) / 2))}`,
  },
  {
    key: 'power_jump',
    short: 'JMP',
    title: 'Jump Thrusters',
    color: '#38c7ff',
    effect: 'Boosts vertical jump thruster height & air clearance',
    formatBonus: (lv) => `+${Math.round(lv * 14.5)}%`,
  },
  {
    key: 'power_shield',
    short: 'SHD',
    title: 'Shield Matrix',
    color: '#4d9eff',
    effect: 'Reduces all incoming hull & armor damage taken',
    formatBonus: (lv) => `-${Math.round(lv * 4.5)}%`,
  },
  {
    key: 'power_reload',
    short: 'OC',
    title: 'Overclock Bay',
    color: '#ff8c24',
    effect: 'Speeds up power & super-rocket cooldown recovery',
    formatBonus: (lv) => `+${lv * 8}%`,
  },
  {
    key: 'power_magnet',
    short: 'MAG',
    title: 'Magnet Core',
    color: '#ad59ff',
    effect: 'Strengthens missile homing curve & lock tracking',
    formatBonus: (lv) => `+${lv * 12}%`,
  },
  {
    key: 'power_regen',
    short: 'REG',
    title: 'Nano Repair',
    color: '#33f585',
    effect: 'Continuously regenerates hull HP in combat',
    formatBonus: (lv) => `+${(lv * 1.6).toFixed(1)}/s`,
  },
  {
    key: 'power_emp',
    short: 'EMP',
    title: 'EMP Coil',
    color: '#808cfa',
    effect: 'Slows & disrupts enemy buggies hit by your weapons',
    formatBonus: (lv) => `+${lv * 4}%`,
  },
  {
    key: 'power_crit',
    short: 'OPT',
    title: 'Optics Bay',
    color: '#fff085',
    effect: 'Raises critical strike chance for bonus burst damage',
    formatBonus: (lv) => `+${lv * 6}%`,
  },
  {
    key: 'power_blast',
    short: 'BLT',
    title: 'Blast Core',
    color: '#fa706b',
    effect: 'Expands splash radius of rockets & explosions',
    formatBonus: (lv) => `+${lv * 10}%`,
  },
  {
    key: 'power_super_titan',
    short: 'TTN',
    title: 'Titan Core [SUPER]',
    color: '#ffe8a3',
    effect: 'Super armor plating: +45 max HP & -3.5% dmg per level',
    formatBonus: (lv) => `+${lv * 45}HP`,
  },
  {
    key: 'power_super_hyper',
    short: 'HYP',
    title: 'Hyper Drive [SUPER]',
    color: '#00ffe1',
    effect: 'Super overdrive: +8% speed, +20% jump & +4% grip',
    formatBonus: (lv) => `+${lv * 8}%S`,
  },
  {
    key: 'power_super_rail',
    short: 'RAL',
    title: 'Rail Cannon [SUPER]',
    color: '#ff2ad4',
    effect: 'Super accelerator: +18% gun dmg & +22 muzzle velocity',
    formatBonus: (lv) => `+${lv * 18}%D`,
  },
  {
    key: 'power_super_nova',
    short: 'NVA',
    title: 'Nova Reactor [SUPER]',
    color: '#ffae00',
    effect: 'Super core: +18% rocket dmg, +12% blast & +10% reload',
    formatBonus: (lv) => `+${lv * 18}%R`,
  },
];

const POWER_META_MAP = new Map<StationType, PowerWheelItem>(
  POWER_WHEEL_ITEMS.map((item) => [item.key, item]),
);

export function getPowerUpMeta(type: StationType | null): PowerWheelItem | null {
  if (!type) return null;
  return POWER_META_MAP.get(type) ?? null;
}

function polarToCartesian(cx: number, cy: number, r: number, angleRad: number) {
  return { x: cx + r * Math.cos(angleRad), y: cy + r * Math.sin(angleRad) };
}

function wedgePath(cx: number, cy: number, rIn: number, rOut: number, startRad: number, endRad: number): string {
  const sOut = polarToCartesian(cx, cy, rOut, startRad);
  const eOut = polarToCartesian(cx, cy, rOut, endRad);
  const eIn = polarToCartesian(cx, cy, rIn, endRad);
  const sIn = polarToCartesian(cx, cy, rIn, startRad);
  const largeArc = endRad - startRad > Math.PI ? 1 : 0;
  return [
    `M ${sOut.x.toFixed(2)} ${sOut.y.toFixed(2)}`,
    `A ${rOut.toFixed(2)} ${rOut.toFixed(2)} 0 ${largeArc} 1 ${eOut.x.toFixed(2)} ${eOut.y.toFixed(2)}`,
    `L ${eIn.x.toFixed(2)} ${eIn.y.toFixed(2)}`,
    `A ${rIn.toFixed(2)} ${rIn.toFixed(2)} 0 ${largeArc} 0 ${sIn.x.toFixed(2)} ${sIn.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

interface PowerWheelProps {
  stationLevels: StationLevels;
  chargingType: StationType | null;
  chargingPct: number;
  flashType: StationType | null;
  size?: number;
  compact?: boolean;
  activeWaypoints?: StationType[];
  onToggleWaypoint?: (type: StationType, color: string, label: string) => void;
  magnifier?: TelemetrySnapshot['magnifier'];
  wheelMode?: WheelActionMode;
  onSetWheelMode?: (mode: WheelActionMode) => void;
  decodingActive?: boolean;
  decodingTargetName?: string | null;
  decodingTargetLevel?: number;
  decodingPct?: number;
  decodingDurationSec?: number;
  decodingHasTarget?: boolean;
  decodingDouble?: boolean;
}

function formatDecodeTime(sec: number): string {
  if (sec < 60) return `${Math.max(0, sec).toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m${s > 0 ? `${s}s` : ''}`;
}

export function PowerWheel({
  stationLevels,
  chargingType,
  chargingPct,
  flashType,
  size = 62,
  compact = false,
  activeWaypoints = [],
  onToggleWaypoint,
  magnifier,
  wheelMode = 'skills',
  onSetWheelMode,
  decodingActive = false,
  decodingTargetName = null,
  decodingTargetLevel = 0,
  decodingPct = 0,
  decodingDurationSec = 0,
  decodingHasTarget = false,
  decodingDouble = false,
}: PowerWheelProps) {
  const [expanded, setExpanded] = useState(false);
  const [hoverKey, setHoverKey] = useState<StationType | null>(null);
  const pinnedSet = useMemo(() => new Set<StationType>(activeWaypoints), [activeWaypoints]);
  const maxTotalLevels = POWER_WHEEL_ITEMS.length * 10;

  const { totalLevels, acquiredCount, enhancementPct } = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const item of POWER_WHEEL_ITEMS) {
      const lv = stationLevels[item.key] ?? 0;
      total += lv;
      if (lv > 0) count += 1;
    }
    const pct = Math.round((total / (POWER_WHEEL_ITEMS.length * 10)) * 100);
    return { totalLevels: total, acquiredCount: count, enhancementPct: pct };
  }, [stationLevels]);

  const activeMeta = getPowerUpMeta(flashType) ?? getPowerUpMeta(chargingType);
  const focusMeta =
    getPowerUpMeta(hoverKey) ??
    getPowerUpMeta(chargingType) ??
    getPowerUpMeta(flashType) ??
    null;

  const cx = 50;
  const cy = 50;
  const rInner = 20;
  const rOuter = 44;
  const step = (Math.PI * 2) / POWER_WHEEL_ITEMS.length;
  const gap = 0.036;

  // Full-screen transparent radial wheel geometry (viewBox 0..400)
  const fx = 200;
  const fy = 200;
  const frIn = 84;
  const frOut = 166;
  const fGap = 0.022;

  return (
    <div className="relative pointer-events-auto">
      {/* Compact corner HUD wrist dial trigger */}
      <button
        type="button"
        tabIndex={-1}
        title="Open full-screen live Power Wheel"
        onClick={(e) => {
          e.currentTarget.blur();
          setExpanded((v) => !v);
        }}
        className={`tac-panel cursor-pointer p-[3px] flex items-center gap-1.5 hover:brightness-115 transition-all ${
          decodingActive ? 'grayscale contrast-125 border-white/90 shadow-[0_0_16px_rgba(255,255,255,0.65)]' : ''
        }`}
        style={
          decodingActive
            ? { borderColor: '#ffffff', backgroundColor: 'rgba(10,10,10,0.92)' }
            : activeMeta
              ? {
                  boxShadow: `0 0 14px ${activeMeta.color}66, inset 0 0 8px ${activeMeta.color}33`,
                  borderColor: activeMeta.color,
                }
              : undefined
        }
      >
        <div
          className="tac-screen relative rounded-full flex items-center justify-center shrink-0"
          style={{ width: size, height: size }}
        >
          <svg viewBox="0 0 100 100" className={`w-full h-full ${decodingActive ? 'grayscale contrast-125' : ''}`}>
            {POWER_WHEEL_ITEMS.map((item, idx) => {
              const start = -Math.PI / 2 + idx * step + gap / 2;
              const end = -Math.PI / 2 + (idx + 1) * step - gap / 2;
              const lv = stationLevels[item.key] ?? 0;
              const isCharging = chargingType === item.key;
              const isFlashing = flashType === item.key;
              const isPinned = pinnedSet.has(item.key);
              const fillR = rInner + ((rOuter - rInner) * Math.max(0, Math.min(10, lv))) / 10;
              const midAng = (start + end) * 0.5;
              const pinPt = polarToCartesian(cx, cy, rOuter + 3.2, midAng);

              return (
                <g key={item.key}>
                  <path
                    d={wedgePath(cx, cy, rInner, rOuter, start, end)}
                    fill={isCharging || isPinned ? `${item.color}32` : 'rgba(20, 42, 34, 0.72)'}
                    stroke={isCharging || isFlashing || isPinned ? item.color : 'rgba(92, 168, 128, 0.22)'}
                    strokeWidth={isCharging || isFlashing || isPinned ? 1.5 : 0.7}
                  />
                  {lv > 0 && (
                    <path
                      d={wedgePath(cx, cy, rInner, fillR, start, end)}
                      fill={item.color}
                      fillOpacity={isFlashing ? 1 : 0.88}
                      stroke={isFlashing ? '#ffffff' : 'none'}
                      strokeWidth={isFlashing ? 1.2 : 0}
                    />
                  )}
                  {isPinned && (
                    <>
                      <path d={wedgePath(cx, cy, rOuter + 0.8, rOuter + 3.1, start, end)} fill={item.color} />
                      <circle cx={pinPt.x} cy={pinPt.y} r="2.1" fill="#ffffff" stroke={item.color} strokeWidth="0.9" />
                    </>
                  )}
                  {isCharging && chargingPct > 0 && (
                    <path
                      d={wedgePath(
                        cx,
                        cy,
                        rOuter + 1.5,
                        rOuter + 4.5,
                        start,
                        start + ((end - start) * Math.min(100, chargingPct)) / 100,
                      )}
                      fill={item.color}
                    />
                  )}
                </g>
              );
            })}
            {decodingActive && (
              <circle
                cx={cx}
                cy={cy}
                r={rOuter + 2.8}
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.8"
                strokeDasharray={`${((Math.max(0, Math.min(100, decodingPct)) / 100) * 2 * Math.PI * (rOuter + 2.8)).toFixed(1)} ${(2 * Math.PI * (rOuter + 2.8)).toFixed(1)}`}
                transform={`rotate(-90 ${cx} ${cy})`}
              />
            )}
            <circle
              cx={cx}
              cy={cy}
              r={rInner - 1.5}
              fill={decodingActive ? 'rgba(6, 6, 6, 0.98)' : 'rgba(8, 22, 18, 0.96)'}
              stroke={decodingActive ? '#ffffff' : activeMeta ? activeMeta.color : 'rgba(116, 224, 168, 0.42)'}
              strokeWidth={decodingActive || activeMeta ? 1.8 : 1.1}
            />
            <text
              x={cx}
              y={49}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={decodingActive ? '#ffffff' : activeMeta ? activeMeta.color : '#e8f8ee'}
              fontSize={decodingActive ? '11.5' : '14.5'}
              fontWeight="800"
              fontFamily="monospace"
            >
              {decodingActive ? `${decodingPct}%` : totalLevels}
            </text>
            <text
              x={cx}
              y={60.5}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={decodingActive ? '#e5e5e5' : '#9fd6b6'}
              fontSize="6.5"
              fontWeight="700"
              fontFamily="monospace"
            >
              {decodingActive ? (decodingDouble ? '2×DEC' : 'DEC') : wheelMode === 'decode' ? 'DECODE' : `+${enhancementPct}%`}
            </text>
          </svg>
        </div>

        {!compact && (
          <div className="pr-1.5 hidden lg:flex flex-col items-start text-left leading-tight font-mono-num">
            <span className="text-[7px] uppercase tracking-[0.08em] text-[#98caa9]">
              DOOM WHEEL
            </span>
            <span className="text-[11px] font-bold text-[#e9faf0] whitespace-nowrap">
              {magnifier && magnifier.multiplier > 1.05 ? (
                <span className={magnifier.tier === 'DOOM' || magnifier.tier === 'OMEGA' ? 'text-[#ff70e2]' : 'text-[#ffae00]'}>
                  ×{magnifier.multiplier.toFixed(2)}
                </span>
              ) : (
                `${acquiredCount}/${POWER_WHEEL_ITEMS.length}`
              )}{' '}
              <span className="text-[8.5px] text-[#78f2ad]">+{enhancementPct}%</span>
            </span>
            <span className="text-[7.5px] uppercase text-[#a8ccb4] whitespace-nowrap max-w-[82px] truncate">
              {magnifier && magnifier.linkedCount >= 2
                ? `${magnifier.tier} · ${magnifier.linkedCount}U · ${magnifier.blendedSkills.length}B`
                : activeMeta
                  ? activeMeta.short + ' ACTIVE'
                  : activeWaypoints.length > 0
                    ? `${activeWaypoints.length} PINNED`
                    : `LV ${totalLevels}/${maxTotalLevels}`}
            </span>
          </div>
        )}
      </button>

      {/* FULL-SCREEN TRANSPARENT LIVE RADIAL COLOR WHEEL (portaled to body for true edge-to-edge overlay) */}
      {expanded && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[radial-gradient(circle_at_50%_50%,rgba(4,8,14,0.18)_0%,rgba(4,8,14,0.52)_100%)] pointer-events-auto"
          onClick={() => setExpanded(false)}
        >
          {/* Floating top-right close button */}
          <button
            type="button"
            aria-label="Close full-screen power wheel"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(false);
            }}
            className="fixed top-4 right-4 cursor-pointer flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-md bg-white/10 hover:bg-white/20 border border-white/25 text-white font-display font-bold text-[11px] uppercase tracking-wider shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
          >
            <X className="w-4 h-4" />
            Close
          </button>

          {/* Subtle top badge + Mode Switcher (SKILLS vs DECODE GUNS) */}
          <div
            className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`pointer-events-none px-4 py-1 rounded-full backdrop-blur-md border font-mono-num text-[9.5px] sm:text-[10.5px] uppercase tracking-[0.12em] whitespace-nowrap flex items-center gap-2 ${
                decodingActive
                  ? 'bg-black/85 border-white/80 text-white'
                  : 'bg-black/45 border-white/25 text-white/95'
              }`}
            >
              <Zap className={`w-3.5 h-3.5 ${decodingActive ? 'text-white' : 'text-[#ffae00]'}`} />
              <span>
                {decodingActive
                  ? `${decodingDouble ? 'DOUBLE DECODING (3s)' : 'DECODING'} ${decodingTargetName ?? 'STATION'} · LV ${decodingTargetLevel} · ${decodingPct}%`
                  : `COLOR WHEEL OF DOOM · MAG ×${(magnifier?.multiplier ?? 1).toFixed(2)} (${magnifier?.tier ?? 'SOLO'}) · ${magnifier?.linkedCount ?? 1}U LINKED`}
              </span>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-full backdrop-blur-md bg-black/75 border border-white/30 shadow-lg">
              <button
                type="button"
                onClick={() => onSetWheelMode?.('skills')}
                className={`cursor-pointer px-3.5 py-1 rounded-full font-display font-extrabold text-[10px] uppercase tracking-wider transition-all ${
                  wheelMode === 'skills'
                    ? 'bg-gradient-to-r from-[#ffae00] to-[#ff3870] text-black shadow-[0_0_12px_rgba(255,174,0,0.5)]'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                Skills
              </button>
              <button
                type="button"
                onClick={() => onSetWheelMode?.('decode')}
                className={`cursor-pointer px-3.5 py-1 rounded-full font-display font-extrabold text-[10px] uppercase tracking-wider transition-all ${
                  wheelMode === 'decode'
                    ? 'bg-white text-black shadow-[0_0_14px_rgba(255,255,255,0.65)]'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                Decode Guns
              </button>
            </div>
            {wheelMode === 'decode' && (
              <span className="font-mono-num text-[8.5px] uppercase tracking-wider text-white/85 bg-black/70 px-2.5 py-0.5 rounded-full border border-white/25 whitespace-nowrap">
                {decodingActive
                  ? decodingDouble
                    ? '2+ teammates · fast 3.0s decode · neutral 30s & guns OFF'
                    : `2× time/level · ${formatDecodeTime(decodingDurationSec)} total · neutral 30s & guns OFF`
                  : decodingHasTarget
                    ? '2+ allies = 3s Double Decode · Solo = 2× time/level'
                    : 'No enemy station to decode — skills amass automatically'}
              </span>
            )}
          </div>

          {/* Transparent oversized radial watch/wrist SVG (turns Black & White while decoding guns!) */}
          <div
            className={`relative w-[min(90vw,82vh,640px)] aspect-square flex items-center justify-center transition-all duration-300 ${
              decodingActive ? 'grayscale contrast-125' : ''
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <svg viewBox="0 0 400 400" className="w-full h-full drop-shadow-[0_0_32px_rgba(0,0,0,0.65)]">
              {/* Outer 6-Color 10-Level Doom Mastery Ring */}
              {DOOM_COLOR_FAMILIES.map((fam, fIdx) => {
                const segStep = (Math.PI * 2) / DOOM_COLOR_FAMILIES.length;
                const segStart = -Math.PI / 2 + fIdx * segStep + 0.04;
                const segEnd = -Math.PI / 2 + (fIdx + 1) * segStep - 0.04;
                const pipStep = (segEnd - segStart) / 10;
                const cLv = magnifier?.colorLevels[fam.id] ?? 0;
                const combLv = magnifier?.combinedColorLevels[fam.id] ?? cLv;
                const labelPt = polarToCartesian(fx, fy, 191, (segStart + segEnd) * 0.5);
                return (
                  <g key={fam.id}>
                    {Array.from({ length: 10 }).map((_, pIdx) => {
                      const pStart = segStart + pIdx * pipStep + 0.006;
                      const pEnd = segStart + (pIdx + 1) * pipStep - 0.006;
                      const filled = pIdx < cLv;
                      const boosted = !filled && pIdx < combLv;
                      return (
                        <path
                          key={pIdx}
                          d={wedgePath(fx, fy, 174, 183, pStart, pEnd)}
                          fill={filled ? fam.hex : boosted ? `${fam.hex}88` : `${fam.hex}1e`}
                          stroke={filled ? '#ffffff' : `${fam.hex}44`}
                          strokeWidth={filled ? 0.6 : 0.35}
                        />
                      );
                    })}
                    <text
                      x={labelPt.x}
                      y={labelPt.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={cLv > 0 ? fam.hex : 'rgba(255,255,255,0.55)'}
                      fontSize="7.2"
                      fontWeight="800"
                      fontFamily="monospace"
                      style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.85)', strokeWidth: 2 }}
                    >
                      {fam.short} {Math.min(10, cLv)}
                    </text>
                  </g>
                );
              })}

              {/* Glowing synergy blend chords connecting active Super Skill color pairs */}
              {magnifier?.blendedSkills.slice(0, 6).map((skill) => {
                const idxA = DOOM_COLOR_FAMILIES.findIndex((f) => f.id === skill.colorA);
                const idxB = DOOM_COLOR_FAMILIES.findIndex((f) => f.id === skill.colorB);
                if (idxA < 0 || idxB < 0) return null;
                const segStep = (Math.PI * 2) / DOOM_COLOR_FAMILIES.length;
                const angA = -Math.PI / 2 + (idxA + 0.5) * segStep;
                const angB = -Math.PI / 2 + (idxB + 0.5) * segStep;
                const ptA = polarToCartesian(fx, fy, frIn - 6, angA);
                const ptB = polarToCartesian(fx, fy, frIn - 6, angB);
                return (
                  <path
                    key={skill.id}
                    d={`M ${ptA.x.toFixed(1)} ${ptA.y.toFixed(1)} Q ${fx} ${fy} ${ptB.x.toFixed(1)} ${ptB.y.toFixed(1)}`}
                    fill="none"
                    stroke={skill.hexA}
                    strokeOpacity="0.45"
                    strokeWidth={Math.min(3.5, 1.2 + skill.level * 0.22)}
                  />
                );
              })}

              <circle
                cx={fx}
                cy={fy}
                r={171}
                fill="none"
                stroke={magnifier?.prismaticDoomActive ? '#ff2ad4' : 'rgba(255,255,255,0.16)'}
                strokeWidth={magnifier?.prismaticDoomActive ? 1.8 : 0.7}
              />

              {POWER_WHEEL_ITEMS.map((item, idx) => {
                const start = -Math.PI / 2 + idx * step + fGap / 2;
                const end = -Math.PI / 2 + (idx + 1) * step - fGap / 2;
                const mid = (start + end) * 0.5;
                const lv = stationLevels[item.key] ?? 0;
                const isCharging = chargingType === item.key;
                const isFlashing = flashType === item.key;
                const isPinned = pinnedSet.has(item.key);
                const isHovered = hoverKey === item.key;
                const fillR = frIn + ((frOut - frIn) * Math.max(0, Math.min(10, lv))) / 10;

                const labelPt = polarToCartesian(fx, fy, (frIn + frOut) * 0.52, mid);
                const lvPt = polarToCartesian(fx, fy, frIn + 15, mid);
                const pinDot = polarToCartesian(fx, fy, frOut + 12, mid);

                return (
                  <g
                    key={item.key}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverKey(item.key)}
                    onMouseLeave={() => setHoverKey((prev) => (prev === item.key ? null : prev))}
                    onClick={() => onToggleWaypoint?.(item.key, item.color, item.short)}
                  >
                    {/* Translucent glass capacity wedge */}
                    <path
                      d={wedgePath(fx, fy, frIn, frOut, start, end)}
                      fill={isHovered || isPinned || isCharging ? `${item.color}38` : `${item.color}16`}
                      stroke={isHovered || isPinned || isCharging || isFlashing ? item.color : `${item.color}66`}
                      strokeWidth={isHovered || isPinned || isCharging ? 2.4 : 1.0}
                      className="transition-all duration-150"
                    />
                    {/* Real-time level fill wedge */}
                    {lv > 0 && (
                      <path
                        d={wedgePath(fx, fy, frIn, fillR, start, end)}
                        fill={item.color}
                        fillOpacity={isHovered || isFlashing ? 0.78 : 0.52}
                        stroke={isFlashing ? '#ffffff' : item.color}
                        strokeWidth={isFlashing ? 1.8 : 0.8}
                      />
                    )}
                    {/* Live charging progress arc around outer edge */}
                    {isCharging && chargingPct > 0 && (
                      <path
                        d={wedgePath(
                          fx,
                          fy,
                          frOut + 2,
                          frOut + 9,
                          start,
                          start + ((end - start) * Math.min(100, chargingPct)) / 100,
                        )}
                        fill={item.color}
                      />
                    )}
                    {/* Active waypoint pin ring */}
                    {isPinned && (
                      <>
                        <path d={wedgePath(fx, fy, frOut + 2, frOut + 7, start, end)} fill={item.color} />
                        <circle
                          cx={pinDot.x}
                          cy={pinDot.y}
                          r="5"
                          fill="#ffffff"
                          stroke={item.color}
                          strokeWidth="2.2"
                        />
                      </>
                    )}
                    {/* Crisp radial station code label */}
                    <text
                      x={labelPt.x}
                      y={labelPt.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#ffffff"
                      fontSize="11.5"
                      fontWeight="800"
                      fontFamily="monospace"
                      style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.72)', strokeWidth: 3 }}
                    >
                      {item.short}
                    </text>
                    {/* Live level indicator inside inner rim */}
                    <text
                      x={lvPt.x}
                      y={lvPt.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={lv > 0 ? '#ffffff' : 'rgba(255,255,255,0.52)'}
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="monospace"
                      style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.72)', strokeWidth: 2 }}
                    >
                      {lv}
                    </text>
                  </g>
                );
              })}

              {/* Outer monochrome decode sweep ring while decoding guns */}
              {decodingActive && (
                <circle
                  cx={fx}
                  cy={fy}
                  r={196}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="5"
                  strokeDasharray={`${((Math.max(0, Math.min(100, decodingPct)) / 100) * 2 * Math.PI * 196).toFixed(1)} ${(2 * Math.PI * 196).toFixed(1)}`}
                  transform={`rotate(-90 ${fx} ${fy})`}
                />
              )}

              {/* Inner transparent frosted hub ring */}
              <circle
                cx={fx}
                cy={fy}
                r={frIn - 4}
                fill={decodingActive ? 'rgba(6, 6, 6, 0.88)' : 'rgba(8, 12, 18, 0.56)'}
                stroke={decodingActive ? '#ffffff' : focusMeta ? focusMeta.color : 'rgba(255,255,255,0.34)'}
                strokeWidth={decodingActive ? '3' : '2'}
              />
            </svg>

            {/* Interactive floating hub readout */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-[38%] text-center flex flex-col items-center justify-center gap-0.5 px-2">
                {decodingActive ? (
                  <>
                    <span className="font-mono-num text-[9px] font-bold uppercase tracking-[0.2em] text-white">
                      {decodingDouble ? 'DOUBLE DECODE' : 'DECODING GUNS'}
                    </span>
                    <span className="font-display font-extrabold text-3xl sm:text-4xl leading-none text-white">
                      {decodingPct}%
                    </span>
                    <span className="font-display font-bold text-xs sm:text-sm text-white/95 uppercase truncate max-w-full">
                      {decodingTargetName ?? 'POWER STATION'}
                    </span>
                    <span className="font-mono-num text-[9px] font-bold text-neutral-300">
                      {decodingDouble ? '2+ ALLIES · 3.0s' : `LV ${decodingTargetLevel} · ${formatDecodeTime(decodingDurationSec)}`}
                    </span>
                    <span className="font-mono-num text-[8px] text-neutral-400">
                      NEUTRAL 30s · GUNS OFF
                    </span>
                  </>
                ) : focusMeta ? (() => {
                  const lv = stationLevels[focusMeta.key] ?? 0;
                  const isPinned = pinnedSet.has(focusMeta.key);
                  const isCharging = chargingType === focusMeta.key;
                  return (
                    <>
                      <span
                        className="font-mono-num text-[9px] font-bold uppercase tracking-widest flex items-center gap-1"
                        style={{ color: focusMeta.color }}
                      >
                        {isPinned && <MapPin className="w-3 h-3" />}
                        {isCharging ? `CHARGING ${chargingPct}%` : isPinned ? 'MARKER PINNED' : focusMeta.short}
                      </span>
                      <span className="font-display font-extrabold text-sm sm:text-base text-white leading-tight">
                        {focusMeta.title}
                      </span>
                      <span className="font-mono-num text-xs font-bold" style={{ color: focusMeta.color }}>
                        LV {lv}/10 · {focusMeta.formatBonus(lv)}
                      </span>
                      <span className="font-mono-num text-[8.5px] sm:text-[9.5px] text-white/80 leading-snug max-w-[160px]">
                        {focusMeta.effect}
                      </span>
                    </>
                  );
                })() : (
                  <>
                    <span className="font-mono-num text-[8px] uppercase tracking-[0.18em] text-[#ffae00]">
                      {magnifier?.prismaticDoomActive ? 'PRISMATIC DOOM' : `WEAPONS MAG · ${magnifier?.tier ?? 'SOLO'}`}
                    </span>
                    <span
                      className={`font-display font-extrabold text-3xl sm:text-4xl leading-none ${
                        magnifier && magnifier.multiplier >= 6
                          ? 'text-[#ff70e2]'
                          : magnifier && magnifier.multiplier >= 2
                            ? 'text-[#ffae00]'
                            : 'text-white'
                      }`}
                    >
                      ×{(magnifier?.multiplier ?? 1).toFixed(2)}
                    </span>
                    <span className="font-mono-num text-[9.5px] font-bold text-[#78f2ad]">
                      {magnifier?.formulaLabel ?? `LV ${totalLevels} (+${enhancementPct}%)`}
                    </span>
                    <span className="font-mono-num text-[8px] text-white/75 mt-0.5">
                      {magnifier
                        ? `${magnifier.linkedCount}U · ${magnifier.blendedSkills.length} SUPER BLENDS · +${magnifier.resonanceBonusPct}%`
                        : `${acquiredCount}/${POWER_WHEEL_ITEMS.length} ACTIVE`}
                    </span>
                    {activeWaypoints.length > 0 && (
                      <span className="font-mono-num text-[7.5px] text-white/60">
                        {activeWaypoints.length} Marker{activeWaypoints.length === 1 ? '' : 's'} Pinned
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Bottom live Blended Super Skills strip */}
          <div
            className="fixed bottom-4 left-1/2 -translate-x-1/2 max-w-[94vw] flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-2xl backdrop-blur-md bg-black/55 border border-white/20"
            onClick={(e) => e.stopPropagation()}
          >
            {magnifier && magnifier.blendedSkills.length > 0 ? (
              magnifier.blendedSkills.slice(0, 5).map((sk) => (
                <div
                  key={sk.id}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/20 font-mono-num text-[9px] text-white"
                >
                  <span className="flex items-center -space-x-1">
                    <span className="w-2.5 h-2.5 rounded-full border border-black" style={{ backgroundColor: sk.hexA }} />
                    <span className="w-2.5 h-2.5 rounded-full border border-black" style={{ backgroundColor: sk.hexB }} />
                  </span>
                  <span className="font-bold whitespace-nowrap">{sk.name}</span>
                  <span className="text-[#78f2ad] font-bold">L{sk.level}</span>
                  <span className="text-white/65 hidden sm:inline">{sk.bonusLabel}</span>
                </div>
              ))
            ) : (
              <span className="font-mono-num text-[9px] text-white/75 uppercase tracking-wider px-2">
                {focusMeta
                  ? `${focusMeta.title} → ${getStationDoomColor(focusMeta.key).label} Family`
                  : 'Level 2+ colors & call teammates to blend Super Skills exponentially'}
              </span>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
