import { Crown, Flag, RotateCcw, Shield, Trophy, X } from 'lucide-react';
import type { ScoreboardEntry, TeamId } from '../game/types';

interface MatchScreenProps {
  open: boolean;
  winnerTeam: TeamId | null;
  teamScores: { alpha: number; bravo: number };
  teamStations: { alpha: number; bravo: number };
  targetScore: number;
  scoreboard: ScoreboardEntry[];
  alphaFlagState: string;
  bravoFlagState: string;
  onClose: () => void;
  onRematch: () => void;
}

function RosterTable({
  teamName,
  subtitle,
  accent,
  headerBg,
  borderColor,
  rows,
}: {
  teamName: string;
  subtitle: string;
  accent: string;
  headerBg: string;
  borderColor: string;
  rows: ScoreboardEntry[];
}) {
  return (
    <div
      className="rounded-xl overflow-hidden border backdrop-blur-md flex flex-col min-w-0"
      style={{ borderColor, background: 'rgba(10, 13, 18, 0.84)' }}
    >
      <div
        className="px-3 py-2 flex items-center justify-between border-b"
        style={{ background: headerBg, borderColor }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Shield className="w-4 h-4 shrink-0" style={{ color: accent }} />
          <div className="leading-tight min-w-0">
            <div className="font-display font-extrabold text-sm tracking-[0.12em] uppercase text-white truncate">
              {teamName}
            </div>
            <div className="font-mono-num text-[8px] uppercase tracking-wider opacity-80" style={{ color: accent }}>
              {subtitle}
            </div>
          </div>
        </div>
        <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/40 text-white/90">
          {rows.length} UNIT{rows.length === 1 ? '' : 'S'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono-num text-[10px]">
          <thead>
            <tr className="text-[8px] uppercase tracking-wider text-white/60 border-b border-white/10">
              <th className="px-2.5 py-1.5">Driver</th>
              <th className="px-1.5 py-1.5 text-center">UPG</th>
              <th className="px-1.5 py-1.5 text-right">K</th>
              <th className="px-1.5 py-1.5 text-right">D</th>
              <th className="px-1.5 py-1.5 text-right">FLG</th>
              <th className="px-2.5 py-1.5 text-right">PTS</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className={`border-b border-white/6 transition-colors ${
                  row.isPlayer ? 'bg-white/12' : 'hover:bg-white/5'
                } ${!row.alive ? 'opacity-50' : ''}`}
              >
                <td className="px-2.5 py-1.5 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        background: row.colorHex,
                        boxShadow: `0 0 6px ${accent}99`,
                        border: `1px solid ${accent}`,
                      }}
                    />
                    <span className="font-bold text-white truncate max-w-[92px]">
                      {row.name}
                    </span>
                    {row.carryingFlag && (
                      <Flag className="w-2.5 h-2.5 text-[#ffe066] shrink-0" />
                    )}
                  </div>
                </td>
                <td className="px-1.5 py-1.5 text-center">
                  <span
                    className="inline-block px-1 py-[1px] rounded text-[8px] font-bold"
                    style={{
                      color: (row.upgradeLevel ?? 0) > 0 ? accent : '#94a3b8',
                      background: (row.upgradeLevel ?? 0) > 0 ? `${accent}22` : 'rgba(255,255,255,0.06)',
                    }}
                  >
                    L{row.upgradeLevel ?? 0}
                  </span>
                </td>
                <td className="px-1.5 py-1.5 text-right text-white/95">{row.kills}</td>
                <td className="px-1.5 py-1.5 text-right text-white/55">{row.deaths}</td>
                <td className="px-1.5 py-1.5 text-right text-[#ffd066]">{row.captures}</td>
                <td className="px-2.5 py-1.5 text-right font-bold" style={{ color: accent }}>
                  {row.points}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MatchScreen({
  open,
  winnerTeam,
  teamScores,
  teamStations,
  targetScore,
  scoreboard,
  alphaFlagState,
  bravoFlagState,
  onClose,
  onRematch,
}: MatchScreenProps) {
  if (!open && !winnerTeam) return null;

  const aimRows = scoreboard.filter((r) => r.team === 'alpha');
  const fameRows = scoreboard.filter((r) => r.team === 'bravo');
  const mvp = scoreboard[0] ?? null;
  const isEnd = winnerTeam !== null;
  const aimWon = winnerTeam === 'alpha';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-[rgba(5,7,11,0.72)] backdrop-blur-md pointer-events-auto">
      <div className="w-full max-w-[920px] max-h-[92vh] overflow-y-auto rounded-2xl border border-white/20 bg-[linear-gradient(160deg,rgba(14,17,24,0.95),rgba(10,12,16,0.96))] shadow-[0_24px_80px_rgba(0,0,0,0.8)] p-3 sm:p-5 flex flex-col gap-3 sm:gap-4">
        {/* TOP HEADER: AIM (Black & Orange) vs FAME (Red & Silver) */}
        <div className="relative rounded-xl border border-white/15 bg-black/50 p-3 sm:p-4 overflow-hidden">
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(105deg, rgba(255,122,24,0.22) 0%, rgba(12,14,18,0.15) 45%, rgba(224,30,55,0.22) 100%)',
            }}
          />

          <div className="relative flex items-center justify-between gap-2 sm:gap-4">
            {/* TEAM AIM */}
            <div className="flex-1 flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-[#0d0f14] border-2 border-[#ff7a18] shadow-[0_0_20px_rgba(255,122,24,0.45)] flex items-center justify-center shrink-0">
                <span className="font-display font-extrabold text-[11px] sm:text-sm tracking-widest text-[#ff8c1a]">
                  AIM
                </span>
              </div>
              <div className="min-w-0">
                <div className="font-display font-extrabold text-base sm:text-xl tracking-[0.14em] text-white uppercase leading-none">
                  Team AIM
                </div>
                <div className="font-mono-num text-[8px] sm:text-[9px] text-[#ff9f43] uppercase mt-1 flex items-center gap-2 flex-wrap">
                  <span>Black &amp; Orange</span>
                  <span>· {teamStations.alpha} Pads</span>
                  <span>· Flag: {alphaFlagState === 'home' ? 'Safe' : 'Out'}</span>
                </div>
              </div>
            </div>

            {/* CENTER SCORE */}
            <div className="flex flex-col items-center shrink-0 px-2 sm:px-4">
              <div className="font-mono-num text-[8px] uppercase tracking-[0.2em] text-white/60">
                {isEnd ? 'Final Score' : `First to ${targetScore}`}
              </div>
              <div className="flex items-baseline gap-2 sm:gap-3 font-display font-extrabold leading-none mt-0.5">
                <span className="text-2xl sm:text-4xl text-[#ff8c1a]">{teamScores.alpha}</span>
                <span className="text-sm sm:text-lg text-white/40">VS</span>
                <span className="text-2xl sm:text-4xl text-[#ff4554]">{teamScores.bravo}</span>
              </div>
            </div>

            {/* TEAM FAME */}
            <div className="flex-1 flex items-center justify-end gap-2 sm:gap-3 min-w-0 text-right">
              <div className="min-w-0">
                <div className="font-display font-extrabold text-base sm:text-xl tracking-[0.14em] text-white uppercase leading-none">
                  Team FAME
                </div>
                <div className="font-mono-num text-[8px] sm:text-[9px] text-[#e2e8f0] uppercase mt-1 flex items-center justify-end gap-2 flex-wrap">
                  <span>Flag: {bravoFlagState === 'home' ? 'Safe' : 'Out'} ·</span>
                  <span>{teamStations.bravo} Pads ·</span>
                  <span>Red &amp; Silver</span>
                </div>
              </div>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-[#dc2626] to-[#991b1b] border-2 border-[#e2e8f0] shadow-[0_0_20px_rgba(220,38,38,0.45)] flex items-center justify-center shrink-0">
                <span className="font-display font-extrabold text-[9.5px] sm:text-xs tracking-wider text-white">
                  FAME
                </span>
              </div>
            </div>
          </div>

          {isEnd && (
            <div className="relative mt-3 pt-2.5 border-t border-white/15 flex items-center justify-center gap-2 font-display font-extrabold uppercase tracking-[0.18em] text-sm sm:text-lg">
              <Trophy className="w-5 h-5" style={{ color: aimWon ? '#ff8c1a' : '#ff4554' }} />
              <span style={{ color: aimWon ? '#ff9f43' : '#ff6b7a' }}>
                {aimWon ? 'Team AIM Victory!' : 'Team FAME Victory!'}
              </span>
            </div>
          )}

          {mvp && (
            <div className="relative mt-2 flex items-center justify-center gap-1.5 font-mono-num text-[9px] uppercase text-[#fde68a]">
              <Crown className="w-3 h-3" />
              <span>
                MVP: <strong className="text-white">{mvp.name}</strong> ({mvp.team === 'alpha' ? 'AIM' : 'FAME'}) · {mvp.points} PTS · {mvp.kills} K / {mvp.captures} FLG
              </span>
            </div>
          )}
        </div>

        {/* DUAL TEAM ROSTERS */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <RosterTable
            teamName="AIM"
            subtitle="Black & Orange"
            accent="#ff8c1a"
            headerBg="linear-gradient(90deg, rgba(16,19,24,0.96), rgba(255,122,24,0.22))"
            borderColor="rgba(255,122,24,0.48)"
            rows={aimRows}
          />
          <RosterTable
            teamName="FAME"
            subtitle="Red & Silver"
            accent="#f1f5f9"
            headerBg="linear-gradient(90deg, rgba(220,38,38,0.42), rgba(203,213,225,0.2))"
            borderColor="rgba(226,232,240,0.42)"
            rows={fameRows}
          />
        </div>

        {/* ACTION FOOTER */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="font-mono-num text-[9px] uppercase text-white/50">
            6v6 Tactical CTF · Upgrades Reset On Destruction
          </div>
          <div className="flex items-center gap-2">
            {!isEnd && (
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer px-4 py-2 rounded-lg bg-white/10 hover:bg-white/18 border border-white/25 text-white font-display font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all"
              >
                <X className="w-3.5 h-3.5" />
                Resume [Tab]
              </button>
            )}
            <button
              type="button"
              onClick={onRematch}
              className="cursor-pointer px-4 py-2 rounded-lg bg-gradient-to-r from-[#ff7a18] to-[#ea580c] hover:brightness-110 border border-[#ffb366] text-[#111] font-display font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-[0_0_20px_rgba(255,122,24,0.35)] transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isEnd ? 'New Match' : 'Rematch'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
