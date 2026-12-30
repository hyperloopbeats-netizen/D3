import {
  Crosshair,
  Flame,
  FlaskConical,
  Rocket,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { KillAssetKind } from '../game/types';

interface KillAssetMeta {
  short: string;
  color: string;
  bg: string;
  Icon: typeof Crosshair;
}

const ASSET_MAP: Record<KillAssetKind, KillAssetMeta> = {
  mg: { short: 'MG', color: '#ffd166', bg: 'rgba(255,209,102,0.18)', Icon: Crosshair },
  headshot: { short: 'HS', color: '#ff4d6d', bg: 'rgba(255,77,109,0.22)', Icon: Crosshair },
  rocket: { short: 'RKT', color: '#ff7a18', bg: 'rgba(255,122,24,0.22)', Icon: Rocket },
  napalm: { short: 'NPL', color: '#ff5c24', bg: 'rgba(255,92,36,0.22)', Icon: Flame },
  emp: { short: 'EMP', color: '#38e8ff', bg: 'rgba(56,232,255,0.2)', Icon: Zap },
  acid: { short: 'ACD', color: '#4ade80', bg: 'rgba(74,222,128,0.2)', Icon: FlaskConical },
  nova: { short: 'NVA', color: '#d946ef', bg: 'rgba(217,70,239,0.22)', Icon: Sparkles },
  intercept: { short: 'INT', color: '#fde047', bg: 'rgba(253,224,71,0.2)', Icon: ShieldAlert },
  other: { short: 'KO', color: '#cbd5e1', bg: 'rgba(203,213,225,0.16)', Icon: Sparkles },
};

export function inferAssetKind(weapon?: string, kind?: KillAssetKind | null): KillAssetKind {
  if (kind) return kind;
  const w = (weapon ?? '').toUpperCase();
  if (w.includes('HEADSHOT')) return 'headshot';
  if (w.includes('INTERCEPT')) return 'intercept';
  if (w.includes('MG') || w.includes('CANNON') || w.includes('RIFLE') || w.includes('RAIL')) return 'mg';
  if (w.includes('NAPALM')) return 'napalm';
  if (w.includes('EMP')) return 'emp';
  if (w.includes('ACID')) return 'acid';
  if (w.includes('NOVA')) return 'nova';
  if (w.includes('ROCKET') || w.includes('SUPER')) return 'rocket';
  return 'other';
}

export function KillAssetBadge({
  kind,
  weapon,
  flagDrop = false,
}: {
  kind?: KillAssetKind | null;
  weapon?: string;
  flagDrop?: boolean;
}) {
  const resolved = inferAssetKind(weapon, kind);
  const meta = ASSET_MAP[resolved];
  const Icon = meta.Icon;
  return (
    <span
      title={weapon ? `Killed by ${weapon}` : meta.short}
      className="inline-flex items-center gap-[3px] px-1 py-[1px] rounded-[2px] border font-mono-num text-[7.5px] font-bold uppercase leading-none whitespace-nowrap shrink-0"
      style={{
        color: meta.color,
        background: meta.bg,
        borderColor: `${meta.color}66`,
      }}
    >
      <Icon className="w-2.5 h-2.5 shrink-0" />
      <span>{meta.short}</span>
      {flagDrop && <span className="text-[#ffe066] ml-[1px]">⚑</span>}
    </span>
  );
}
