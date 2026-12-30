import { useState } from 'react';
import { Globe, Shield, Sparkles, X, Zap } from 'lucide-react';
import { SUPER_WORLDS, getWorldById } from '../game/superWorlds';

interface SuperMapAtlasProps {
  open: boolean;
  currentWorldId: number;
  portalChargePct: number;
  onClose: () => void;
  onWarpWorld: (worldId: number) => void;
}

export function SuperMapAtlas({
  open,
  currentWorldId,
  portalChargePct,
  onClose,
  onWarpWorld,
}: SuperMapAtlasProps) {
  const [selectedId, setSelectedId] = useState<number>(currentWorldId);

  if (!open) return null;

  const selected = getWorldById(selectedId);
  const current = getWorldById(currentWorldId);
  const isCurrent = selected.id === current.id;
  const sc = selected.superCar;

  const edgeSet = new Set<string>();
  const edges: Array<{ a: (typeof SUPER_WORLDS)[number]; b: (typeof SUPER_WORLDS)[number]; hot: boolean }> = [];
  for (const w of SUPER_WORLDS) {
    for (const targetId of w.links) {
      const lo = Math.min(w.id, targetId);
      const hi = Math.max(w.id, targetId);
      const key = `${lo}-${hi}`;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      const b = getWorldById(targetId);
      const hot =
        w.id === selected.id ||
        b.id === selected.id ||
        w.id === current.id ||
        b.id === current.id;
      edges.push({ a: w, b, hot });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-5 select-none"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-xl border border-white/15 bg-[#0b0e14]/95 text-[#f4efe8] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-[#101520]/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md flex items-center justify-center border border-[#ff7a18]/50 bg-[#ff7a18]/15 text-[#ff942e] shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-extrabold uppercase tracking-[0.1em] leading-tight truncate">
                Super Map Atlas · 20 Linked Worlds
              </h2>
              <div className="flex items-center gap-2 text-[10px] font-mono-num text-white/60 uppercase tracking-wider">
                <span>Current: {current.code} {current.name}</span>
                <span>·</span>
                <span className="text-teal-300">Portal Resonance {Math.round(portalChargePct)}%</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Super Map Atlas"
            className="cursor-pointer w-8 h-8 rounded-md border border-white/15 bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/80"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] overflow-y-auto">
          {/* Interactive 20-World Constellation Graph */}
          <div className="relative bg-[#070a0f] border-b lg:border-b-0 lg:border-r border-white/10 p-2 sm:p-3 min-h-[290px] sm:min-h-[380px] flex items-center justify-center">
            <svg viewBox="0 0 100 100" className="w-full h-full max-h-[60vh]">
              <defs>
                <radialGradient id="atlas-bg-glow" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor={selected.accentHex} stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#070a0f" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="100" height="100" fill="url(#atlas-bg-glow)" />

              {/* Transit link lines */}
              {edges.map(({ a, b, hot }) => (
                <line
                  key={`${a.id}-${b.id}`}
                  x1={a.mapX}
                  y1={a.mapY}
                  x2={b.mapX}
                  y2={b.mapY}
                  stroke={hot ? selected.accentHex : 'rgba(255,255,255,0.16)'}
                  strokeWidth={hot ? 0.55 : 0.28}
                  strokeOpacity={hot ? 0.85 : 0.65}
                  strokeDasharray={hot ? '1.6 0.9' : undefined}
                />
              ))}

              {/* World Nodes */}
              {SUPER_WORLDS.map((w) => {
                const isSel = w.id === selected.id;
                const isCur = w.id === current.id;
                return (
                  <g
                    key={w.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedId(w.id)}
                  >
                    {(isSel || isCur) && (
                      <circle
                        cx={w.mapX}
                        cy={w.mapY}
                        r={isSel ? 4.6 : 3.8}
                        fill="none"
                        stroke={isCur ? '#2dd4bf' : w.accentHex}
                        strokeWidth={0.45}
                        strokeOpacity={0.85}
                      />
                    )}
                    <circle
                      cx={w.mapX}
                      cy={w.mapY}
                      r={isSel ? 2.8 : isCur ? 2.5 : 2.0}
                      fill={isSel ? w.accentHex : '#141a24'}
                      stroke={isCur ? '#2dd4bf' : w.accentHex}
                      strokeWidth={isSel ? 0.7 : 0.45}
                    />
                    <text
                      x={w.mapX}
                      y={w.mapY - 3.3}
                      textAnchor="middle"
                      fontSize="2.2"
                      fontWeight={isSel || isCur ? 800 : 600}
                      fill={isSel ? '#ffffff' : isCur ? '#5eead4' : 'rgba(255,255,255,0.72)'}
                      className="pointer-events-none"
                    >
                      {w.code}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="pointer-events-none absolute bottom-2 left-3 right-3 flex items-center justify-between text-[9px] font-mono-num text-white/50 uppercase tracking-wider">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-full bg-teal-400" />
                Current Location
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: selected.accentHex }} />
                Selected Sector ({selected.links.length} Links)
              </span>
            </div>
          </div>

          {/* Right Detail Panel: World Info & Massive Super Car */}
          <div className="p-4 flex flex-col gap-3.5 bg-[#0e131b]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold uppercase tracking-wider text-black"
                    style={{ backgroundColor: selected.accentHex }}
                  >
                    {selected.code}
                  </span>
                  <span className="text-[10px] uppercase tracking-widest text-white/55 font-display">
                    {selected.region}
                  </span>
                </div>
                <h3 className="mt-1 font-display text-xl font-extrabold uppercase tracking-wide text-white">
                  {selected.name}
                </h3>
              </div>
              <div className="text-right font-mono-num text-[10px] text-white/60 uppercase">
                <div>{selected.weatherMode}</div>
                <div>{selected.timeMode}</div>
              </div>
            </div>

            {/* Linked Portals */}
            <div>
              <div className="text-[9px] font-display uppercase tracking-[0.14em] text-white/50 mb-1.5">
                Linked Super-Map Portals
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selected.links.map((lid) => {
                  const linkW = getWorldById(lid);
                  return (
                    <button
                      key={lid}
                      type="button"
                      onClick={() => setSelectedId(lid)}
                      className="cursor-pointer px-2 py-1 rounded border border-white/15 bg-white/5 hover:bg-white/15 text-[10px] font-mono-num flex items-center gap-1.5"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: linkW.accentHex }}
                      />
                      <span>{linkW.code}</span>
                      <span className="text-white/65">{linkW.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Massive Super Car Card */}
            <div
              className="rounded-lg border p-3 flex flex-col gap-2.5"
              style={{
                borderColor: `${sc.accentHex}55`,
                background: `linear-gradient(135deg, ${sc.liveryHex}dd 0%, #101520f2 65%, ${sc.accentHex}22 100%)`,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-[9px] font-display uppercase tracking-[0.14em] text-white/70">
                    <Sparkles className="w-3 h-3" style={{ color: sc.accentHex }} />
                    <span>Massive Super Car · {sc.classLabel}</span>
                  </div>
                  <div className="font-display text-base font-extrabold uppercase tracking-wider text-white mt-0.5">
                    {sc.name}
                  </div>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-black/55 border border-white/15 font-mono-num text-[10px] font-bold text-white/90">
                  {sc.scale.toFixed(2)}× RIG
                </span>
              </div>

              {/* Livery preview strip */}
              <div className="flex h-2 w-full rounded overflow-hidden border border-white/15">
                <div className="flex-1" style={{ backgroundColor: sc.liveryHex }} />
                <div className="flex-1" style={{ backgroundColor: sc.secondaryHex }} />
                <div className="flex-1" style={{ backgroundColor: sc.accentHex }} />
                <div className="w-8" style={{ backgroundColor: sc.tracerHex }} />
              </div>

              {/* Unique Weapon */}
              <div className="rounded-md border border-white/10 bg-black/45 px-2.5 py-2">
                <div className="flex items-center gap-1.5 text-[10px] font-display uppercase font-bold tracking-wider" style={{ color: sc.tracerHex }}>
                  <Zap className="w-3.5 h-3.5" />
                  <span>Unique Weapon: {sc.weaponName}</span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-white/70">
                  {sc.ability}
                </p>
              </div>

              {/* Stat bars */}
              <div className="grid grid-cols-3 gap-2 text-[9px] font-mono-num uppercase">
                <div>
                  <div className="text-white/55 mb-0.5">DMG ×{sc.weaponDmgMult.toFixed(2)}</div>
                  <div className="h-1.5 rounded bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded"
                      style={{
                        width: `${Math.min(100, (sc.weaponDmgMult / 2.0) * 100)}%`,
                        backgroundColor: sc.accentHex,
                      }}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-white/55 mb-0.5">ARMOR ×{sc.hpMult.toFixed(1)}</div>
                  <div className="h-1.5 rounded bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded bg-teal-400"
                      style={{ width: `${Math.min(100, (sc.hpMult / 3.4) * 100)}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-white/55 mb-0.5">SPD ×{sc.speedMult.toFixed(2)}</div>
                  <div className="h-1.5 rounded bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded bg-sky-400"
                      style={{ width: `${Math.min(100, (sc.speedMult / 1.45) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-auto pt-1 flex items-center gap-2">
              <button
                type="button"
                disabled={isCurrent}
                onClick={() => {
                  onWarpWorld(selected.id);
                  onClose();
                }}
                className={`flex-1 py-2.5 rounded-lg font-display font-extrabold text-xs uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition ${
                  isCurrent
                    ? 'bg-teal-500/20 border border-teal-400/40 text-teal-200 cursor-default'
                    : 'cursor-pointer bg-[#ff7a18] hover:bg-[#ff8f3a] text-[#0c0a08] shadow-lg'
                }`}
              >
                {isCurrent ? (
                  <>
                    <Shield className="w-4 h-4" />
                    Active World
                  </>
                ) : (
                  <>
                    <Globe className="w-4 h-4" />
                    Warp to {selected.code} · {selected.name}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
