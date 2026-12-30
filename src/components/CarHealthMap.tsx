import { useState } from 'react';
import { Shield, ChevronDown, ChevronUp } from 'lucide-react';
import {
  CAR_PART_KEYS,
  CAR_PART_LABELS,
  type CarPartKey,
  type ModuleLevels,
  type PartDamageState,
} from '../game/types';

interface CarHealthMapProps {
  parts: PartDamageState;
  lastHitZone?: 'front' | 'rear' | 'side' | 'roof' | null;
  upgradeLevel?: number;
  moduleLevels?: ModuleLevels;
  domeProtected?: boolean;
  stationaryArmorActive?: boolean;
  /** Compact toggleable mode suited for mobile viewports */
  compact?: boolean;
}

const HEAT_STOPS: Array<{ pct: number; r: number; g: number; b: number }> = [
  { pct: 0, r: 74, g: 8, b: 20 },     // Deep maroon (destroyed / critical hit)
  { pct: 12, r: 127, g: 20, b: 36 },  // Maroon-crimson
  { pct: 24, r: 196, g: 36, b: 40 },  // Dark red
  { pct: 40, r: 235, g: 102, b: 34 }, // Orange
  { pct: 62, r: 240, g: 200, b: 42 }, // Amber-yellow
  { pct: 82, r: 138, g: 222, b: 58 }, // Lime
  { pct: 100, r: 34, g: 197, b: 94 }, // Vivid green (intact)
];

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/** Smooth continuous color gradient from green (100% intact) to deep maroon (0% destroyed). */
export function getHitHeatColor(hp: number): string {
  const clamped = Math.max(0, Math.min(100, hp));
  for (let i = 0; i < HEAT_STOPS.length - 1; i++) {
    const lo = HEAT_STOPS[i];
    const hi = HEAT_STOPS[i + 1];
    if (clamped <= hi.pct) {
      const t = (clamped - lo.pct) / Math.max(0.001, hi.pct - lo.pct);
      const r = lerpChannel(lo.r, hi.r, t);
      const g = lerpChannel(lo.g, hi.g, t);
      const b = lerpChannel(lo.b, hi.b, t);
      return `rgb(${r}, ${g}, ${b})`;
    }
  }
  return 'rgb(34, 197, 94)';
}

function getPartStroke(hp: number): string {
  const clamped = Math.max(0, Math.min(100, hp));
  if (clamped <= 5) return '#b9384a';
  if (clamped < 22) return '#ff6464';
  if (clamped < 45) return '#ffb27a';
  if (clamped < 72) return '#fff0a3';
  return '#a8f0c6';
}

function getSeverityLabel(hp: number): string {
  if (hp <= 0) return 'OUT';
  if (hp < 18) return 'MAROON';
  if (hp < 35) return 'SEVERE';
  if (hp < 58) return 'HEAVY';
  if (hp < 82) return 'LIGHT';
  return 'OK';
}

interface PartShape {
  key: CarPartKey;
  x: number;
  y: number;
  w: number;
  h: number;
  rx?: number;
}

// Top-down cutaway mapping all 20 damageable components onto a clean 120×168 chassis diagram
const PART_SHAPES: PartShape[] = [
  // Front & Rear bumpers
  { key: 'frontBumper', x: 24, y: 10, w: 72, h: 10, rx: 3 },
  { key: 'rearBumper', x: 24, y: 148, w: 72, h: 10, rx: 3 },

  // 4 Wheels / Tires
  { key: 'tireFL', x: 8, y: 26, w: 15, h: 28, rx: 4 },
  { key: 'tireFR', x: 97, y: 26, w: 15, h: 28, rx: 4 },
  { key: 'tireRL', x: 6, y: 108, w: 17, h: 32, rx: 4 },
  { key: 'tireRR', x: 97, y: 108, w: 17, h: 32, rx: 4 },

  // Front radiator + hood + engine bay
  { key: 'radiator', x: 34, y: 22, w: 52, h: 8, rx: 2 },
  { key: 'leftFender', x: 24, y: 24, w: 8, h: 34, rx: 2 },
  { key: 'rightFender', x: 88, y: 24, w: 8, h: 34, rx: 2 },
  { key: 'hood', x: 34, y: 32, w: 52, h: 26, rx: 3 },
  { key: 'engine', x: 46, y: 36, w: 28, h: 18, rx: 2 },

  // Windshield louvers
  { key: 'windshield', x: 32, y: 60, w: 56, h: 11, rx: 2 },

  // Doors / Side armor plates
  { key: 'leftDoor', x: 22, y: 62, w: 9, h: 46, rx: 2 },
  { key: 'rightDoor', x: 89, y: 62, w: 9, h: 46, rx: 2 },

  // Roll cage & central turret
  { key: 'roofCage', x: 33, y: 73, w: 54, h: 36, rx: 4 },
  { key: 'turret', x: 47, y: 79, w: 26, h: 22, rx: 11 },

  // Transmission tunnel / rear mechanical bay
  { key: 'transmission', x: 48, y: 111, w: 24, h: 14, rx: 2 },
  { key: 'ammoRack', x: 30, y: 112, w: 16, h: 18, rx: 2 },
  { key: 'fuelTank', x: 74, y: 112, w: 16, h: 18, rx: 2 },
  { key: 'exhaust', x: 36, y: 132, w: 48, h: 13, rx: 3 },
];

export function CarHealthMap({
  parts,
  lastHitZone = null,
  upgradeLevel = 0,
  moduleLevels,
  domeProtected = false,
  stationaryArmorActive = false,
  compact = false,
}: CarHealthMapProps) {
  const [expanded, setExpanded] = useState(!compact);
  const [hovered, setHovered] = useState<CarPartKey | null>(null);

  const detailed = parts.detailed;
  const damagedCount = CAR_PART_KEYS.reduce(
    (acc, k) => acc + ((detailed?.[k] ?? 100) < 82 ? 1 : 0),
    0,
  );
  const destroyedCount = CAR_PART_KEYS.reduce(
    (acc, k) => acc + ((detailed?.[k] ?? 100) <= 12 ? 1 : 0),
    0,
  );
  const avgPct = Math.round(
    CAR_PART_KEYS.reduce((acc, k) => acc + (detailed?.[k] ?? 100), 0) / CAR_PART_KEYS.length,
  );
  const worstHp = Math.round(
    CAR_PART_KEYS.reduce((min, k) => Math.min(min, detailed?.[k] ?? 100), 100),
  );

  const activeKey = hovered;
  const activeHp = activeKey ? Math.round(detailed?.[activeKey] ?? 100) : null;

  return (
    <div
      className={`tac-panel overflow-hidden pointer-events-auto p-1 ${
        compact ? (expanded ? 'w-[138px]' : 'w-[116px]') : 'w-[148px]'
      }`}
    >
      <div className="tac-screen overflow-hidden">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            setExpanded((v) => !v);
          }}
          className="w-full cursor-pointer px-1.5 py-1 flex items-center justify-between text-[8.5px] uppercase tracking-[0.08em] font-bold text-[#d9ebe0] hover:bg-[rgba(120,255,170,0.08)] transition-colors"
        >
          <span className="flex items-center gap-1 min-w-0">
            <Shield className="w-3 h-3 shrink-0" style={{ color: getHitHeatColor(worstHp) }} />
            <span className="truncate">{compact ? 'Hit Map' : 'Buggy Hit Map'}</span>
          </span>
          <span
            className="flex items-center gap-0.5 font-mono-num text-[9.5px] shrink-0"
            style={{ color: getHitHeatColor(avgPct) }}
          >
            {avgPct}%
            {expanded ? (
              <ChevronDown className="w-2.5 h-2.5 text-[#82a895]" />
            ) : (
              <ChevronUp className="w-2.5 h-2.5 text-[#82a895]" />
            )}
          </span>
        </button>

        {/* Mini inline hit-map preview strip when collapsed on mobile */}
        {!expanded && (
          <div className="px-1.5 pb-1 flex items-center gap-1.5 border-t border-[rgba(120,180,150,0.16)] pt-0.5">
            <svg
              viewBox="0 0 120 168"
              className="w-[18px] h-[24px] shrink-0"
              aria-hidden="true"
            >
              {PART_SHAPES.map((shape) => {
                const hp = Math.round(detailed?.[shape.key] ?? 100);
                return (
                  <rect
                    key={shape.key}
                    x={shape.x}
                    y={shape.y}
                    width={shape.w}
                    height={shape.h}
                    rx={shape.rx ?? 2}
                    fill={getHitHeatColor(hp)}
                  />
                );
              })}
            </svg>
            <div className="flex flex-col flex-1 min-w-0 gap-[2px]">
              <div
                className="h-[4px] w-full rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, #22c55e 0%, #a3e635 28%, #facc15 50%, #f97316 68%, #dc2626 84%, #4a0814 100%)',
                }}
              />
              <span className="font-mono-num text-[6.5px] uppercase text-[#c7ddd0] truncate leading-none">
                {destroyedCount > 0
                  ? `${destroyedCount} CRIT`
                  : damagedCount > 0
                    ? `${damagedCount} HIT`
                    : 'ALL GREEN'}
              </span>
            </div>
          </div>
        )}

        {expanded && (
          <div className="px-2 pb-1.5 pt-1 flex flex-col items-center gap-1 border-t border-[rgba(120,180,150,0.22)]">
            <svg
              viewBox="0 0 120 168"
              className={compact ? 'w-[100px] h-[138px] select-none' : 'w-[116px] h-[160px] select-none'}
              role="img"
              aria-label="Buggy 20-part green-to-maroon hit map"
            >
              {/* Subtle silhouette frame */}
              <rect
                x="22"
                y="18"
                width="76"
                height="132"
                rx="10"
                fill="rgba(8,22,20,0.82)"
                stroke="rgba(120,210,170,0.28)"
                strokeWidth="1"
              />
              {/* Front arrow notch */}
              <polygon
                points="60,2 55,9 65,9"
                fill={lastHitZone === 'front' ? '#ff6a5a' : 'rgba(255,255,255,0.4)'}
              />

              {/* Directional armor highlight outlines when hit */}
              {lastHitZone === 'front' && (
                <rect x="20" y="8" width="80" height="16" rx="4" fill="none" stroke="#ff4d57" strokeWidth="2.2" />
              )}
              {lastHitZone === 'rear' && (
                <rect x="20" y="144" width="80" height="16" rx="4" fill="none" stroke="#ff4d57" strokeWidth="2.2" />
              )}
              {lastHitZone === 'side' && (
                <>
                  <rect x="19" y="56" width="14" height="58" rx="3" fill="none" stroke="#4fd1c5" strokeWidth="2" />
                  <rect x="87" y="56" width="14" height="58" rx="3" fill="none" stroke="#4fd1c5" strokeWidth="2" />
                </>
              )}

              {PART_SHAPES.map((shape) => {
                const hp = Math.round(detailed?.[shape.key] ?? 100);
                const isHover = hovered === shape.key;
                const hitIntensity = 1 - hp / 100;
                const fillColor = getHitHeatColor(hp);
                return (
                  <g
                    key={shape.key}
                    onMouseEnter={() => setHovered(shape.key)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => setHovered((prev) => (prev === shape.key ? null : shape.key))}
                    className="cursor-pointer"
                  >
                    <title>{`${CAR_PART_LABELS[shape.key]}: ${hp}% (${getSeverityLabel(hp)})`}</title>
                    <rect
                      x={shape.x}
                      y={shape.y}
                      width={shape.w}
                      height={shape.h}
                      rx={shape.rx ?? 2}
                      fill={fillColor}
                      fillOpacity={hp <= 0 ? 0.96 : shape.key === 'hood' ? 0.62 : 0.9}
                      stroke={isHover ? '#ffffff' : getPartStroke(hp)}
                      strokeWidth={isHover ? 2 : hitIntensity > 0.55 ? 1.3 : 0.9}
                      style={
                        hitIntensity > 0.55
                          ? { filter: `drop-shadow(0 0 ${hitIntensity > 0.8 ? 3.5 : 2}px ${fillColor})` }
                          : undefined
                      }
                    />
                  </g>
                );
              })}

              {/* Gun barrel indicator on turret */}
              <line
                x1="60"
                y1="79"
                x2="60"
                y2="52"
                stroke="rgba(255,255,255,0.78)"
                strokeWidth="2.2"
                strokeLinecap="round"
                pointerEvents="none"
              />
            </svg>

            {/* Continuous Green → Maroon Hit Severity Legend */}
            <div className="w-full flex flex-col gap-[2px]">
              <div
                className="h-[5px] w-full rounded-full border border-white/15"
                style={{
                  background:
                    'linear-gradient(90deg, #22c55e 0%, #a3e635 24%, #facc15 46%, #f97316 66%, #dc2626 83%, #7f1424 93%, #4a0814 100%)',
                }}
              />
              <div className="flex items-center justify-between text-[6.5px] font-mono-num uppercase tracking-wider leading-none">
                <span className="text-[#4ade80]">OK</span>
                <span className="text-[#facc15]">HIT</span>
                <span className="text-[#f47284]">CRIT</span>
              </div>
            </div>

            <div className="w-full flex items-center justify-between text-[8.5px] font-mono-num px-0.5 leading-tight min-h-[13px]">
              {activeKey && activeHp !== null ? (
                <>
                  <span className="text-[#f2f4f7] truncate max-w-[76px]">
                    {CAR_PART_LABELS[activeKey]}
                  </span>
                  <span className="font-bold" style={{ color: getHitHeatColor(activeHp) }}>
                    {activeHp === 0 ? 'OUT' : `${activeHp}%`}
                  </span>
                </>
              ) : (
                <>
                  <span
                    className="font-bold"
                    style={{ color: getHitHeatColor(worstHp) }}
                  >
                    {destroyedCount > 0 ? `${destroyedCount} Crit` : damagedCount > 0 ? `${damagedCount} Hit` : 'All OK'}
                  </span>
                  <span className="text-[rgba(240,242,245,0.58)]">
                    {getSeverityLabel(worstHp)}
                  </span>
                </>
              )}
            </div>

            <div className="w-full grid grid-cols-3 gap-0.5 text-[7px] font-mono-num uppercase leading-none pt-0.5 border-t border-[rgba(255,255,255,0.08)]">
              <div
                className={`rounded-[3px] px-1 py-0.5 text-center border ${
                  lastHitZone === 'front'
                    ? 'bg-[rgba(196,36,40,0.42)] border-[#ff6464] text-[#ffe2df] font-bold'
                    : 'bg-[rgba(255,255,255,0.04)] border-transparent text-[#f59f95]'
                }`}
              >
                F 1.35×
              </div>
              <div
                className={`rounded-[3px] px-1 py-0.5 text-center border ${
                  lastHitZone === 'side'
                    ? 'bg-[rgba(79,209,197,0.28)] border-[#6de6da] text-[#d9fffa] font-bold'
                    : 'bg-[rgba(255,255,255,0.04)] border-transparent text-[#7be0d6]'
                }`}
              >
                S 0.65×
              </div>
              <div
                className={`rounded-[3px] px-1 py-0.5 text-center border ${
                  lastHitZone === 'rear'
                    ? 'bg-[rgba(127,20,36,0.55)] border-[#ff6464] text-[#ffe2df] font-bold'
                    : 'bg-[rgba(255,255,255,0.04)] border-transparent text-[#f59f95]'
                }`}
              >
                R 1.4×
              </div>
            </div>

            {/* 6-Module White Armor Kit & Dome 5× Stationary Shield Strip */}
            <div className="w-full pt-1 border-t border-[rgba(255,255,255,0.08)] flex flex-col gap-1">
              <div className="flex items-center justify-between text-[7px] font-mono-num uppercase leading-none">
                <span className="text-[#dce9f2]">White Armor</span>
                <span
                  className={`font-bold ${
                    stationaryArmorActive
                      ? 'text-[#7ef9ff]'
                      : domeProtected
                        ? 'text-[#eef7ff]'
                        : 'text-[#a6c4b2]'
                  }`}
                >
                  {domeProtected ? (stationaryArmorActive ? 'DOME 5×' : 'DOME 6/6') : `LV ${upgradeLevel}/6`}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-[2px]">
                {(
                  [
                    { lbl: 'S', val: moduleLevels?.sides ?? 0, active: upgradeLevel >= 1 || (moduleLevels?.sides ?? 0) > 0 },
                    { lbl: 'F', val: moduleLevels?.front ?? 0, active: upgradeLevel >= 2 || (moduleLevels?.front ?? 0) > 0 },
                    { lbl: 'B', val: moduleLevels?.back ?? 0, active: upgradeLevel >= 3 || (moduleLevels?.back ?? 0) > 0 },
                    { lbl: 'T', val: moduleLevels?.top ?? 0, active: upgradeLevel >= 4 || (moduleLevels?.top ?? 0) > 0 },
                    { lbl: 'G', val: moduleLevels?.gunner ?? 0, active: upgradeLevel >= 5 || (moduleLevels?.gunner ?? 0) > 0 },
                  ] as const
                ).map((mod) => (
                  <div
                    key={mod.lbl}
                    title={`${mod.lbl} module visual tier ${mod.val}/10`}
                    className="h-[11px] rounded-[2px] border flex flex-col items-center justify-end overflow-hidden bg-[rgba(12,24,20,0.9)]"
                    style={{
                      borderColor: mod.active ? 'rgba(240,248,255,0.75)' : 'rgba(140,180,160,0.2)',
                    }}
                  >
                    <div
                      className="w-full transition-all duration-150"
                      style={{
                        height: `${mod.active ? Math.max(20, mod.val * 10) : 0}%`,
                        background: mod.val >= 10 ? '#7ef9ff' : '#f2f7fb',
                      }}
                    />
                  </div>
                ))}
                <div
                  title="Module 6: Full Gunner Protection Dome (5× armor when stationary)"
                  className="h-[11px] rounded-[2px] border flex items-center justify-center text-[6.5px] font-mono-num font-bold leading-none"
                  style={{
                    borderColor: domeProtected
                      ? stationaryArmorActive
                        ? '#7ef9ff'
                        : '#f6fbff'
                      : 'rgba(140,180,160,0.2)',
                    background: domeProtected
                      ? stationaryArmorActive
                        ? 'rgba(126,249,255,0.32)'
                        : 'rgba(246,251,255,0.25)'
                      : 'rgba(12,24,20,0.9)',
                    color: domeProtected ? '#ffffff' : 'rgba(180,210,192,0.45)',
                  }}
                >
                  {domeProtected ? '5×' : 'D'}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
