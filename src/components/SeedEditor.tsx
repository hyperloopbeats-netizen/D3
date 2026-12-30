import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_MATCH_CONFIG,
  STATION_DENSITY_LABELS,
  TERRAIN_KNOBS,
  decodeSeedCode,
  encodeSeedCode,
  loadSeedSystems,
  saveSeedSystems,
  worldSizeForTeamSize,
  type MatchConfig,
  type SavedSeedSystem,
} from '../game/matchConfig';
import { DEFAULT_TERRAIN_OPTIONS, SURFACE_LIST, generateTerrain, type StationDensity } from '../game/terrain';

interface SeedEditorProps {
  config: MatchConfig;
  onApply: (cfg: MatchConfig) => void;
  onClose: () => void;
}

const SURFACE_RGB: Record<string, [number, number, number]> = {
  road: [150, 128, 104],
  sand: [214, 178, 122],
  grass: [104, 140, 72],
  mud: [96, 74, 52],
  water: [52, 112, 156],
  rock: [120, 112, 106],
  snow: [236, 240, 244],
};

const STATION_DOT: Record<string, string> = {
  heal: '#5ef29e',
  upgrade: '#ffd166',
};

/** World editor: tune the generator, preview the map, and save named seed systems. */
export function SeedEditor({ config, onApply, onClose }: SeedEditorProps) {
  const [draft, setDraft] = useState<MatchConfig>(() => ({ ...config, terrain: { ...config.terrain } }));
  const [saved, setSaved] = useState<SavedSeedSystem[]>(() => loadSeedSystems());
  const [name, setName] = useState('');
  const [codeIn, setCodeIn] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [stats, setStats] = useState<{ stations: number; peak: number; water: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const code = useMemo(() => encodeSeedCode(draft.seed, draft.terrain), [draft]);

  // Low-resolution live preview of the heightfield, surfaces and station pads
  useEffect(() => {
    const id = window.setTimeout(() => {
      const cvs = canvasRef.current;
      if (!cvs) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;
      const grid = 72;
      const t = generateTerrain(draft.seed, grid, worldSizeForTeamSize(draft.mode === 'drive' ? 6 : draft.teamSize), draft.mode === 'drive' ? { ...draft.terrain, stationDensity: 'none' } : draft.terrain);
      const img = ctx.createImageData(grid, grid);
      const range = Math.max(1, t.stats.maxHeight - t.stats.minHeight);
      let waterCells = 0;
      for (let gz = 0; gz < grid; gz++) {
        for (let gx = 0; gx < grid; gx++) {
          const idx = gz * grid + gx;
          const surf = SURFACE_LIST[t.surfaces[idx]] ?? 'sand';
          if (surf === 'water') waterCells++;
          const base = SURFACE_RGB[surf] ?? SURFACE_RGB.sand;
          const shade = 0.55 + ((t.heights[idx] - t.stats.minHeight) / range) * 0.6;
          const o = idx * 4;
          img.data[o] = Math.min(255, base[0] * shade);
          img.data[o + 1] = Math.min(255, base[1] * shade);
          img.data[o + 2] = Math.min(255, base[2] * shade);
          img.data[o + 3] = 255;
        }
      }
      const off = document.createElement('canvas');
      off.width = grid;
      off.height = grid;
      off.getContext('2d')?.putImageData(img, 0, 0);
      const W = cvs.width;
      ctx.imageSmoothingEnabled = true;
      ctx.clearRect(0, 0, W, W);
      ctx.drawImage(off, 0, 0, W, W);
      const toPx = (v: number) => ((v + t.halfSize) / t.worldSize) * W;
      for (const p of t.stationPads) {
        ctx.beginPath();
        ctx.arc(toPx(p.x), toPx(p.z), p.type.startsWith('power_super_') ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = STATION_DOT[p.type] ?? (p.type.startsWith('power_super_') ? '#ff5cf0' : '#38f0ff');
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.stroke();
      }
      for (const [bar, col] of [
        [t.ctfArena.alphaBar, '#ff8c1a'],
        [t.ctfArena.bravoBar, '#ff3b47'],
      ] as const) {
        ctx.fillStyle = col;
        ctx.fillRect(toPx(bar.x) - 6, toPx(bar.z) - 3, 12, 6);
      }
      setStats({
        stations: t.stationPads.length,
        peak: Math.round(t.stats.maxHeight),
        water: Math.round((waterCells / (grid * grid)) * 100),
      });
    }, 180);
    return () => window.clearTimeout(id);
  }, [draft]);

  const setKnob = (key: (typeof TERRAIN_KNOBS)[number]['key'], v: number) =>
    setDraft((d) => ({ ...d, terrain: { ...d.terrain, [key]: v } }));

  const flash = (msg: string) => {
    setNote(msg);
    window.setTimeout(() => setNote(null), 2400);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[rgba(10,8,6,0.72)] p-3 pointer-events-auto">
      <div className="tac-panel w-full max-w-[880px] max-h-[94vh] overflow-y-auto p-4 sm:p-5 text-[#e9f1ea]">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg sm:text-xl font-bold tracking-[0.04em]">World editor</h2>
          <button
            type="button"
            onClick={onClose}
            className="tac-btn tac-btn-olive cursor-pointer px-3 py-1.5 text-xs font-bold uppercase"
          >
            Close
          </button>
        </div>
        <p className="mt-1 text-xs text-[rgba(233,241,234,0.72)]">
          Shape a new seed system, watch the map update, then build it. Saved systems stay in this browser.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col text-[11px] font-bold uppercase tracking-[0.06em] text-[#cfe0d2]">
                Seed
                <input
                  id="seed-editor-seed"
                  type="number"
                  min={1}
                  value={draft.seed}
                  onChange={(e) => {
                    const v = Math.floor(Number(e.target.value));
                    if (Number.isFinite(v) && v > 0) setDraft((d) => ({ ...d, seed: v }));
                  }}
                  className="mt-1 w-36 bg-[#141a15] border border-[rgba(200,220,205,0.3)] px-2 py-2 text-base font-mono-num text-[#f2f7f2]"
                />
              </label>
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, seed: Math.floor(10000 + Math.random() * 899999) }))}
                className="tac-btn tac-btn-blue cursor-pointer px-3 py-2.5 text-xs font-bold uppercase"
              >
                Random seed
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({ ...d, terrain: { ...DEFAULT_TERRAIN_OPTIONS, stationDensity: d.terrain.stationDensity } }))
                }
                className="tac-btn tac-btn-olive cursor-pointer px-3 py-2.5 text-xs font-bold uppercase"
              >
                Reset sliders
              </button>
            </div>

            <div className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
              {TERRAIN_KNOBS.map((k) => (
                <label key={k.key} className="flex flex-col text-[11px] text-[#cfe0d2]">
                  <span className="flex justify-between font-bold">
                    <span>{k.label}</span>
                    <span className="font-mono-num text-[#ffd59e]">
                      {k.key === 'waterShift' ? draft.terrain[k.key].toFixed(1) : `${Math.round(draft.terrain[k.key] * 100)}%`}
                    </span>
                  </span>
                  <input
                    id={`seed-editor-${k.key}`}
                    type="range"
                    min={k.min}
                    max={k.max}
                    step={k.step}
                    value={draft.terrain[k.key]}
                    onChange={(e) => setKnob(k.key, Number(e.target.value))}
                    className="mt-1 accent-[#ff7b39] h-6"
                  />
                </label>
              ))}
            </div>

            <div className="mt-3">
              <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#cfe0d2]">Power stations</div>
              <div className="mt-1 flex gap-1.5">
                {(['few', 'mid', 'lots'] as Array<Exclude<StationDensity, 'none'>>).map((dens) => (
                  <button
                    key={dens}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, terrain: { ...d.terrain, stationDensity: dens } }))}
                    className={`tac-btn cursor-pointer px-4 py-2 text-xs font-bold uppercase ${
                      draft.terrain.stationDensity === dens ? 'tac-btn-auto-on' : 'tac-btn-olive'
                    }`}
                  >
                    {STATION_DENSITY_LABELS[dens]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <canvas
              ref={canvasRef}
              width={300}
              height={300}
              className="w-full max-w-[300px] aspect-square border border-[rgba(200,220,205,0.3)] bg-[#141a15]"
              aria-label="Map preview"
            />
            {stats && (
              <div className="mt-1 text-[11px] font-mono-num text-[#cfe0d2]">
                {stats.stations} stations · peak {stats.peak} m · {stats.water}% water ·{' '}
                {worldSizeForTeamSize(draft.mode === 'drive' ? 6 : draft.teamSize)} m map
              </div>
            )}
            <div className="mt-1 text-[10px] text-[rgba(233,241,234,0.62)]">
              Cyan: power stations · Pink: super stations · Green: repair · Yellow: armory · Orange and red: team bases
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#cfe0d2]">Share code</div>
            <div className="mt-1 flex gap-1.5">
              <code className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap bg-[#141a15] border border-[rgba(200,220,205,0.3)] px-2 py-2 text-[11px] font-mono-num">
                {code}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(code).then(
                    () => flash('Code copied'),
                    () => flash('Copy was blocked here; select the code instead'),
                  );
                }}
                className="tac-btn tac-btn-olive cursor-pointer px-3 text-xs font-bold uppercase"
              >
                Copy
              </button>
            </div>
            <div className="mt-2 flex gap-1.5">
              <input
                id="seed-editor-code"
                value={codeIn}
                onChange={(e) => setCodeIn(e.target.value)}
                placeholder="Paste a share code"
                className="flex-1 min-w-0 bg-[#141a15] border border-[rgba(200,220,205,0.3)] px-2 py-2 text-base font-mono-num text-[#f2f7f2]"
              />
              <button
                type="button"
                onClick={() => {
                  const parsed = decodeSeedCode(codeIn);
                  if (!parsed) {
                    flash('That code does not look right');
                    return;
                  }
                  setDraft((d) => ({ ...d, seed: parsed.seed, terrain: parsed.terrain }));
                  flash('Code loaded');
                }}
                className="tac-btn tac-btn-blue cursor-pointer px-3 text-xs font-bold uppercase"
              >
                Load
              </button>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#cfe0d2]">Saved seed systems</div>
            <div className="mt-1 flex gap-1.5">
              <input
                id="seed-editor-name"
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name this world"
                className="flex-1 min-w-0 bg-[#141a15] border border-[rgba(200,220,205,0.3)] px-2 py-2 text-base text-[#f2f7f2]"
              />
              <button
                type="button"
                onClick={() => {
                  const nm = name.trim() || `World ${draft.seed}`;
                  const next = [{ name: nm, seed: draft.seed, terrain: { ...draft.terrain } }, ...saved.filter((s) => s.name !== nm)];
                  setSaved(next);
                  saveSeedSystems(next);
                  setName('');
                  flash(`Saved ${nm}`);
                }}
                className="tac-btn tac-btn-olive cursor-pointer px-3 text-xs font-bold uppercase"
              >
                Save
              </button>
            </div>
            <ul className="mt-2 max-h-[120px] overflow-y-auto">
              {saved.length === 0 && <li className="text-[11px] text-[rgba(233,241,234,0.6)]">Nothing saved yet.</li>}
              {saved.map((s) => (
                <li key={s.name} className="flex items-center justify-between gap-2 py-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, seed: s.seed, terrain: { ...s.terrain } }))}
                    className="cursor-pointer text-left underline decoration-dotted min-w-0 truncate"
                  >
                    {s.name} <span className="font-mono-num text-[rgba(233,241,234,0.6)]">#{s.seed}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${s.name}`}
                    onClick={() => {
                      const next = saved.filter((x) => x.name !== s.name);
                      setSaved(next);
                      saveSeedSystems(next);
                    }}
                    className="cursor-pointer text-[#ff8a8a] px-2"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onApply(draft)}
            className="tac-btn tac-btn-gas cursor-pointer px-6 py-3 text-sm font-bold uppercase tracking-[0.1em]"
          >
            Build this world
          </button>
          <button
            type="button"
            onClick={() => setDraft({ ...DEFAULT_MATCH_CONFIG, mode: draft.mode, driveCompanions: draft.driveCompanions, teamSize: draft.teamSize, terrain: { ...DEFAULT_MATCH_CONFIG.terrain } })}
            className="tac-btn tac-btn-olive cursor-pointer px-4 py-3 text-xs font-bold uppercase"
          >
            Original world
          </button>
          {note && <span className="text-xs text-[#9ff5c2]">{note}</span>}
        </div>
      </div>
    </div>
  );
}
