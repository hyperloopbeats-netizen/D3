import { Crosshair, Flame, Lock, Radiation, Rocket, Target, Unlock, X, ZoomIn } from 'lucide-react';
import type { TelemetrySnapshot } from '../game/types';

interface GunnerOpticHudProps {
  telemetry: TelemetrySnapshot;
  onExitGunner: () => void;
  onSetZoom: (z: 1 | 2 | 4 | 6) => void;
  onToggleTrackLock: () => void;
  onSetManualFire: (active: boolean) => void;
  onFirePower: () => void;
  onFireSuper: () => void;
  onTriggerNuke?: () => void;
}

const ZOOM_STEPS: Array<1 | 2 | 4 | 6> = [1, 2, 4, 6];

export function GunnerOpticHud({
  telemetry,
  onExitGunner,
  onSetZoom,
  onToggleTrackLock,
  onSetManualFire,
  onFirePower,
  onFireSuper,
  onTriggerNuke,
}: GunnerOpticHudProps) {
  if (!telemetry.gunnerMode) return null;

  const lockReady = telemetry.lockProgress >= 0.99;
  const accent = telemetry.gunnerLeadReady
    ? '#4dff9b'
    : telemetry.gunnerTrackLock
      ? '#00f0ff'
      : '#ff9224';

  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const dirIdx = Math.round((((telemetry.gunnerWorldYawDeg % 360) + 360) % 360) / 45) % 8;
  const dirLbl = dirs[dirIdx];
  const powerReady = telemetry.powerCooldown <= 0.05;
  const superReady = telemetry.superRocketCooldown <= 0.05;
  const hpPct = Math.max(0, Math.min(100, Math.round((telemetry.hp / Math.max(1, telemetry.maxHp)) * 100)));

  const gs = telemetry.gunnerStation ?? null;

  return (
    <div className="fixed inset-0 z-30 pointer-events-none select-none overflow-hidden">
      {gs && <StationStatsPanel gs={gs} />}
      {/* Futuristic vignette & subtle micro-grid optics */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(10,20,28,0) 40%, rgba(6,12,18,0.5) 78%, rgba(3,6,10,0.88) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(0,240,255,0.45) 1px, transparent 1px), linear-gradient(90deg, rgba(0,240,255,0.45) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Sleek beveled sci-fi aperture frame */}
      <div aria-hidden="true" className="absolute inset-4 sm:inset-8">
        <span className="absolute top-0 left-0 w-10 h-10 border-t-2 border-l-2 rounded-tl-md" style={{ borderColor: `${accent}cc` }} />
        <span className="absolute top-0 right-0 w-10 h-10 border-t-2 border-r-2 rounded-tr-md" style={{ borderColor: `${accent}cc` }} />
        <span className="absolute bottom-0 left-0 w-10 h-10 border-b-2 border-l-2 rounded-bl-md" style={{ borderColor: `${accent}cc` }} />
        <span className="absolute bottom-0 right-0 w-10 h-10 border-b-2 border-r-2 rounded-br-md" style={{ borderColor: `${accent}cc` }} />
      </div>

      {/* Top holographic telemetry pill bar — compact & always fits width */}
      <div className="absolute top-2.5 left-1/2 -translate-x-1/2 max-w-[calc(100vw-20px)] flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 px-3 py-1 rounded-full backdrop-blur-md bg-[rgba(6,12,18,0.78)] border border-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.55)] font-mono-num text-[9px] sm:text-[10px] uppercase text-white/90">
        <span className="font-bold flex items-center gap-1" style={{ color: accent }}>
          <Crosshair className="w-3 h-3" />
          FCS-X
        </span>
        <span className="text-white/25">|</span>
        <span>
          <strong className="text-white">{String(telemetry.gunnerWorldYawDeg).padStart(3, '0')}°</strong> {dirLbl}
        </span>
        <span className="hidden md:inline">
          ELV <strong className="text-white">{telemetry.gunnerPitchDeg >= 0 ? `+${telemetry.gunnerPitchDeg}` : telemetry.gunnerPitchDeg}°</strong>
        </span>
        <span className="text-white/25">|</span>
        <span className="font-bold text-[#00f0ff]">{telemetry.gunnerZoom}.0×</span>
        <span className="hidden sm:inline text-white/25">|</span>
        <span className="hidden sm:inline font-bold" style={{ color: hpPct > 45 ? '#4dff9b' : '#ff5252' }}>
          HULL {hpPct}%
        </span>
        {telemetry.fullStopLock && (
          <span className="px-1.5 py-[1px] rounded-full bg-[#ff942e]/25 border border-[#ff942e] text-[#ffd18c] font-bold">
            2× LOCK
          </span>
        )}
        {telemetry.gunnerTrackLock && (
          <span className="px-1.5 py-[1px] rounded-full bg-[#00f0ff]/20 border border-[#00f0ff] text-[#00f0ff] font-bold">
            LOCK
          </span>
        )}
        {telemetry.gunnerLeadReady && (
          <span className="px-1.5 py-[1px] rounded-full bg-[#4dff9b]/20 border border-[#4dff9b] text-[#4dff9b] font-bold">
            SOLUTION
          </span>
        )}
      </div>

      {/* Center Futuristic Dual-Ring Targeting Reticle */}
      <svg
        viewBox="0 0 240 240"
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[180px] h-[180px] sm:w-[245px] sm:h-[245px] md:w-[280px] md:h-[280px]"
        aria-hidden="true"
      >
        <circle
          cx="120"
          cy="120"
          r="92"
          fill="none"
          stroke={accent}
          strokeOpacity="0.24"
          strokeWidth="1"
          strokeDasharray="18 10 4 10"
        />
        <circle
          cx="120"
          cy="120"
          r="72"
          fill="none"
          stroke={accent}
          strokeOpacity="0.4"
          strokeWidth="0.9"
          strokeDasharray="3 6"
        />
        <circle
          cx="120"
          cy="120"
          r="19"
          fill="none"
          stroke={accent}
          strokeOpacity="0.9"
          strokeWidth={telemetry.gunnerLeadReady ? 1.8 : 1.1}
        />
        <circle cx="120" cy="120" r="1.8" fill={accent} />
        <line x1="20" y1="120" x2="94" y2="120" stroke={accent} strokeOpacity="0.72" strokeWidth="1" />
        <line x1="146" y1="120" x2="220" y2="120" stroke={accent} strokeOpacity="0.72" strokeWidth="1" />
        <line x1="120" y1="30" x2="120" y2="94" stroke={accent} strokeOpacity="0.72" strokeWidth="1" />
        <line x1="120" y1="146" x2="120" y2="212" stroke={accent} strokeOpacity="0.72" strokeWidth="1" />
        {[154, 168, 182, 196].map((y, idx) => (
          <g key={y}>
            <line
              x1={120 - (idx + 2) * 4}
              y1={y}
              x2={120 + (idx + 2) * 4}
              y2={y}
              stroke={accent}
              strokeOpacity="0.65"
              strokeWidth="0.85"
            />
            <text
              x={126 + (idx + 2) * 4}
              y={y + 2}
              fill={accent}
              fillOpacity="0.78"
              fontSize="5.2"
              fontFamily="monospace"
            >
              {(idx + 1) * 100}M
            </text>
          </g>
        ))}
        {telemetry.lockTargetName && telemetry.lockProgress > 0.04 && (
          <circle
            cx="120"
            cy="120"
            r="34"
            fill="none"
            stroke={lockReady ? '#4dff9b' : '#ff9224'}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray={`${Math.PI * 68 * Math.min(1, telemetry.lockProgress)} ${Math.PI * 68}`}
            transform="rotate(-90 120 120)"
          />
        )}
      </svg>

      {/* Target Vector Lead Lines */}
      <svg className="absolute inset-0 w-full h-full" aria-hidden="true">
        {telemetry.gunnerTargets.map((t) => {
          const lineCol = t.isLocked && lockReady
            ? '#4dff9b'
            : t.alignedOnLead
              ? '#4dff9b'
              : t.hasLineOfSight
                ? '#ff5e48'
                : '#f2b857';
          return (
            <line
              key={`vec-${t.id}`}
              x1={`${t.screenX * 100}%`}
              y1={`${t.screenY * 100}%`}
              x2={`${t.leadX * 100}%`}
              y2={`${t.leadY * 100}%`}
              stroke={lineCol}
              strokeOpacity={t.hasLineOfSight ? 0.78 : 0.35}
              strokeWidth="1.3"
              strokeDasharray="4 4"
            />
          );
        })}
      </svg>

      {/* Target Lock Brackets & Lead Pips */}
      {telemetry.gunnerTargets.map((t) => {
        const boxCol = t.isLocked && lockReady
          ? '#4dff9b'
          : t.hasLineOfSight
            ? '#ff4d5e'
            : '#f2b857';
        const zoneTxt =
          t.weakZone === 'rear'
            ? 'REAR 1.4×'
            : t.weakZone === 'front'
              ? 'FRONT 1.35×'
              : 'SIDE 0.65×';
        return (
          <div key={t.id}>
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${t.screenX * 100}%`, top: `${t.screenY * 100}%` }}
            >
              <div
                className="relative w-11 h-9 rounded-md"
                style={{
                  border: `1.5px solid ${boxCol}`,
                  boxShadow: t.isLocked ? `0 0 14px ${boxCol}88` : undefined,
                  opacity: t.hasLineOfSight ? 1 : 0.52,
                }}
              >
                <div
                  className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono-num text-[7.5px] font-bold uppercase px-1.5 py-[1px] rounded-full bg-black/80"
                  style={{ color: boxCol }}
                >
                  {t.name} · {t.distM}M
                </div>
                <div className="absolute -bottom-1.5 inset-x-0 h-[3px] rounded-full bg-black/80 overflow-hidden">
                  <div className="h-full" style={{ width: `${t.hpPct}%`, background: t.hpPct > 50 ? '#4dff9b' : '#ff4d5e' }} />
                </div>
                <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono-num text-[7px] uppercase text-white/85 bg-black/75 px-1.5 rounded-full">
                  {zoneTxt}
                </div>
              </div>
            </div>

            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              style={{ left: `${t.leadX * 100}%`, top: `${t.leadY * 100}%` }}
            >
              <div
                className="w-5 h-5 rounded-full flex items-center justify-center"
                style={{
                  border: `1.6px solid ${t.alignedOnLead ? '#4dff9b' : '#00f0ff'}`,
                  boxShadow: t.alignedOnLead ? '0 0 12px #4dff9baa' : '0 0 8px #00f0ff66',
                }}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: t.alignedOnLead ? '#4dff9b' : '#00f0ff' }} />
              </div>
              <span className="mt-0.5 font-mono-num text-[6.5px] font-bold uppercase text-[#9ef2ff] bg-black/80 px-1 rounded-full whitespace-nowrap">
                {t.alignedOnLead ? 'FIRE!' : `${t.leadSec}s`}
              </span>
            </div>
          </div>
        );
      })}

      {/* Mini Turret-vs-Chassis Orientation Indicator (Desktop Bottom-Left) */}
      <div className="fixed bottom-[max(10px,env(safe-area-inset-bottom))] left-[max(10px,env(safe-area-inset-left))] hidden lg:flex flex-col items-center gap-0.5 p-1.5 rounded-xl backdrop-blur-md bg-[rgba(6,12,18,0.72)] border border-white/18">
        <svg viewBox="0 0 60 60" className="w-[40px] h-[40px]">
          <circle cx="30" cy="30" r="24" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <rect x="23" y="17" width="14" height="26" rx="3" fill="rgba(255,146,36,0.22)" stroke="#ff9224" strokeWidth="1.2" />
          <polygon points="30,11 25,18 35,18" fill="#ff9224" />
          <g transform={`rotate(${telemetry.gunnerTurretRelDeg} 30 30)`}>
            <line x1="30" y1="30" x2="30" y2="8" stroke="#00f0ff" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="30" cy="30" r="4" fill="#00f0ff" />
          </g>
        </svg>
        <span className="font-mono-num text-[7.5px] font-bold text-[#00f0ff] leading-none">
          {telemetry.gunnerTurretRelDeg >= 0 ? `+${telemetry.gunnerTurretRelDeg}°` : `${telemetry.gunnerTurretRelDeg}°`}
        </span>
      </div>

      {/* COMPACT VIEWPORT-SAFE GLASS BOTTOM CONTROL DOCK */}
      <div className="fixed bottom-[max(8px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-full max-w-[calc(100vw-16px)] flex flex-col items-center gap-1 pointer-events-none px-1">
        <div className="pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-1 sm:gap-1.5 p-1 sm:p-1.5 rounded-xl backdrop-blur-xl bg-[rgba(6,10,16,0.82)] border border-white/20 shadow-[0_12px_32px_rgba(0,0,0,0.68)]">
          {/* Segmented Zoom Bar */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-white/8 border border-white/12">
            <ZoomIn className="w-3 h-3 text-[#00f0ff] mx-0.5 hidden sm:block" />
            {ZOOM_STEPS.map((z) => (
              <button
                key={z}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetZoom(z);
                }}
                className={`cursor-pointer px-1.5 sm:px-2 py-1.5 rounded-md font-mono-num text-[9.5px] font-bold transition-all ${
                  telemetry.gunnerZoom === z
                    ? 'bg-[#00f0ff] text-[#051418] shadow-[0_0_10px_rgba(0,240,255,0.45)]'
                    : 'text-white/75 hover:bg-white/12'
                }`}
              >
                {z}×
              </button>
            ))}
          </div>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleTrackLock();
            }}
            className={`cursor-pointer h-[32px] px-2 sm:px-2.5 rounded-lg border font-display font-bold text-[9.5px] uppercase tracking-wider flex items-center gap-1 transition-all active:scale-95 ${
              telemetry.gunnerTrackLock
                ? 'bg-[#00f0ff]/24 border-[#00f0ff] text-[#a5f3fc]'
                : 'bg-white/10 hover:bg-white/18 border-white/20 text-white'
            }`}
          >
            {telemetry.gunnerTrackLock ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            <span>Lock</span>
          </button>

          {/* Primary Hold-to-Fire Trigger */}
          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                /* ignore */
              }
              onSetManualFire(true);
            }}
            onPointerUp={() => onSetManualFire(false)}
            onPointerCancel={() => onSetManualFire(false)}
            onLostPointerCapture={() => onSetManualFire(false)}
            className="cursor-pointer h-[34px] px-3.5 sm:px-5 rounded-lg bg-gradient-to-b from-[#ff9224] to-[#ea580c] hover:brightness-110 active:scale-95 border border-[#ffc27a] text-[#0f0a04] font-display font-extrabold text-[10px] uppercase tracking-[0.1em] flex items-center gap-1 shadow-[0_0_18px_rgba(255,122,24,0.45)] touch-none"
          >
            <Target className="w-3.5 h-3.5" />
            Fire
          </button>

          {/* Secondary Weapon Triggers */}
          <button
            type="button"
            tabIndex={-1}
            disabled={!powerReady}
            onClick={(e) => {
              e.currentTarget.blur();
              onFirePower();
            }}
            className={`cursor-pointer h-[32px] px-2 rounded-lg border font-display font-bold text-[9.5px] uppercase tracking-wider flex items-center gap-1 transition-all active:scale-95 ${
              powerReady
                ? 'bg-[#ef4444]/28 hover:bg-[#ef4444]/40 border-[#ff6b7a] text-white'
                : 'bg-white/6 border-white/12 text-white/45'
            }`}
          >
            <Flame className="w-3 h-3" />
            <span>{powerReady ? 'PWR' : `${telemetry.powerCooldown.toFixed(1)}s`}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            disabled={!superReady}
            onClick={(e) => {
              e.currentTarget.blur();
              onFireSuper();
            }}
            className={`cursor-pointer h-[32px] px-2 rounded-lg border font-display font-bold text-[9.5px] uppercase tracking-wider flex items-center gap-1 transition-all active:scale-95 ${
              superReady
                ? 'bg-[#f59e0b]/28 hover:bg-[#f59e0b]/40 border-[#fcd34d] text-[#fef3c7]'
                : 'bg-white/6 border-white/12 text-white/45'
            }`}
          >
            <Rocket className="w-3 h-3" />
            <span>{superReady ? 'SUP' : `${telemetry.superRocketCooldown.toFixed(1)}s`}</span>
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
              className={`cursor-pointer h-[32px] px-2 rounded-lg border font-display font-bold text-[9.5px] uppercase tracking-wider flex items-center gap-1 transition-all active:scale-95 ${
                telemetry.nukeState === 'armed'
                  ? 'bg-[#ef4444]/85 border-[#ffe600] text-white animate-pulse shadow-[0_0_16px_rgba(255,64,32,0.85)]'
                  : telemetry.nukeState === 'locking'
                    ? 'bg-[#65a30d]/45 border-[#bef264] text-[#ecfccb]'
                    : telemetry.nukeState === 'spent' || telemetry.nukeState === 'in_flight'
                      ? 'bg-white/6 border-white/12 text-white/35 cursor-not-allowed'
                      : 'bg-[#84cc16]/25 hover:bg-[#84cc16]/40 border-[#a3e635] text-[#d9f99d]'
              }`}
            >
              <Radiation className="w-3 h-3" />
              <span>
                {telemetry.nukeState === 'armed'
                  ? 'FIRE'
                  : telemetry.nukeState === 'locking'
                    ? `${(telemetry.nukeLockSec ?? 0).toFixed(0)}s`
                    : telemetry.nukeState === 'in_flight'
                      ? 'AWAY'
                      : telemetry.nukeState === 'spent'
                        ? 'USED'
                        : 'NUKE'}
              </span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onExitGunner();
            }}
            className="cursor-pointer h-[32px] px-2 rounded-lg bg-white/10 hover:bg-red-500/30 border border-white/25 hover:border-red-400 text-white font-display font-bold text-[9.5px] uppercase tracking-wider flex items-center gap-1 transition-all active:scale-95"
          >
            <X className="w-3 h-3" />
            <span>Exit</span>
          </button>
        </div>

        <div className="hidden md:flex items-center gap-3 font-mono-num text-[7.5px] uppercase text-white/65 bg-black/55 backdrop-blur-sm px-2.5 py-0.5 rounded-full border border-white/10">
          <span>Drag: Aim</span>
          <span>[Z]: Zoom</span>
          <span>[T]: Lock</span>
          <span>[H]: 2× Stop</span>
          <span>[F]: Fire</span>
          <span>[V]: Exit</span>
        </div>
      </div>
    </div>
  );
}

const OWNER_LABEL: Record<string, string> = { alpha: 'AIM', bravo: 'FAME', neutral: 'NEUTRAL' };
const OWNER_COLOR: Record<string, string> = { alpha: '#ff8c1a', bravo: '#ff3b47', neutral: '#cfd8dc' };
const THREAT_COLOR: Record<string, string> = { green: '#22ff7a', blue: '#28b8ff', red: '#ff2638' };

/** Full station readout shown beside a power station under the gunner sight. */
function StationStatsPanel({ gs }: { gs: NonNullable<TelemetrySnapshot['gunnerStation']> }) {
  const hpPct = gs.maxStructureHp > 0 ? Math.round((gs.structureHp / gs.maxStructureHp) * 100) : 0;
  const left = Math.min(72, Math.max(2, gs.screenX * 100 + 4));
  const top = Math.min(58, Math.max(8, gs.screenY * 100 - 18));
  const row = (label: string, value: string, color?: string) => (
    <div className="flex justify-between gap-3">
      <span className="text-[rgba(200,240,255,0.66)]">{label}</span>
      <span className="font-bold" style={color ? { color } : undefined}>{value}</span>
    </div>
  );
  return (
    <div
      className="absolute w-[248px] border px-2.5 py-2 font-mono-num text-[10px] leading-[1.45] text-[#e6fbff] backdrop-blur-[2px]"
      style={{
        left: `${left}%`,
        top: `${top}%`,
        borderColor: OWNER_COLOR[gs.owner] ?? '#00f0ff',
        background: 'rgba(4, 18, 26, 0.82)',
        boxShadow: `0 0 14px ${OWNER_COLOR[gs.owner] ?? '#00f0ff'}55`,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-display font-bold text-[12px] uppercase tracking-[0.04em] truncate">{gs.name}</span>
        <span className="px-1.5 text-[9px] font-bold" style={{ background: OWNER_COLOR[gs.owner], color: '#0b0f12' }}>
          {OWNER_LABEL[gs.owner] ?? gs.owner}
        </span>
      </div>
      <div className="text-[9px] text-[rgba(200,240,255,0.7)] truncate">{gs.bonusSummary}</div>
      <div className="mt-1 flex items-center gap-1.5">
        <span className="w-9 text-[rgba(200,240,255,0.66)]">HULL</span>
        <span className="flex-1 h-[6px] bg-white/10">
          <span className="block h-full" style={{ width: `${hpPct}%`, background: hpPct > 50 ? '#4dff9b' : hpPct > 25 ? '#ffc233' : '#ff4d5e' }} />
        </span>
        <span className="w-[74px] text-right">{gs.structureHp}/{gs.maxStructureHp}</span>
      </div>
      <div className="mt-0.5 flex items-center gap-1.5">
        <span className="w-9 text-[rgba(200,240,255,0.66)]">HEAT</span>
        <span className="flex-1 h-[6px] bg-white/10">
          <span className="block h-full" style={{ width: `${gs.heatPct}%`, background: gs.overheated ? '#ff4d5e' : '#ff9224' }} />
        </span>
        <span className="w-[74px] text-right">{gs.overheated ? 'VENTING' : `${gs.heatPct}%`}</span>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-x-3">
        {row('Range', `${gs.rangeM} m`)}
        {row('Threat', gs.threat.toUpperCase(), THREAT_COLOR[gs.threat])}
        {row('Guns', `${gs.turretCount} · LV ${gs.turretLevel}/10`)}
        {row('Locks', `${gs.activeLocks}`)}
      </div>
      <div className="mt-1 border-t border-white/10 pt-1">
        {row('Weapon', gs.weaponName)}
        {row('Reach', `${gs.weaponRangeM} m`)}
        {row('Damage', `${gs.damagePerShot} × ${gs.shotsPerVolley} per volley`)}
        {row('Accuracy', `${gs.accuracyPct}% (${gs.hitsLanded}/${gs.shotsFired})`)}
        {row('Dealt / taken', `${gs.damageDealt} / ${gs.damageTaken}`)}
        {row('Kills', `${gs.kills}`)}
        {gs.lastTarget && row('Tracking', gs.lastTarget.toUpperCase())}
      </div>
      <div className="mt-1 border-t border-white/10 pt-1">
        {row('Capture', `${gs.captureProgress > 0 ? 'AIM ' : gs.captureProgress < 0 ? 'FAME ' : ''}${Math.abs(gs.captureProgress)}%${gs.contested ? ' · CONTESTED' : ''}`)}
        {row('Attackers near', `${gs.siegeAllies}`)}
        {gs.decodeDisabledSec > 0 && row('Decoded', `guns off ${gs.decodeDisabledSec}s`, '#9ff5c2')}
      </div>
    </div>
  );
}
