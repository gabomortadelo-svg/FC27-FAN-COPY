import React, { useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { evaluateSquad, getSlotNormalizedPos, swapLineupPlayer } from '../game/rules';
import {
  FORMATIONS,
  type BuildupStyle,
  type FormationId,
  type PlayerProfile,
  type TacticsConfig,
} from '../game/types';

interface TacticsScreenProps {
  squad: PlayerProfile[];
  tactics: TacticsConfig;
  onChangeTactics: (next: TacticsConfig) => void;
}

const STAT_LABELS: Array<{ key: keyof PlayerProfile['stats']; label: string }> = [
  { key: 'pac', label: 'RIT' },
  { key: 'sho', label: 'TIR' },
  { key: 'pas', label: 'PAS' },
  { key: 'dri', label: 'REG' },
  { key: 'def', label: 'DEF' },
  { key: 'phy', label: 'FÍS' },
];

export const TacticsScreen: React.FC<TacticsScreenProps> = ({ squad, tactics, onChangeTactics }) => {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>(tactics.lineupIds[9] ?? squad[0]?.id ?? '');
  const [dragPlayerId, setDragPlayerId] = useState<string | null>(null);
  const [dragSlotIndex, setDragSlotIndex] = useState<number | null>(null);
  const [swapSourceId, setSwapSourceId] = useState<string | null>(null);
  const pitchRef = useRef<HTMLDivElement | null>(null);

  const byId = useMemo(() => new Map(squad.map((p) => [p.id, p])), [squad]);
  const rating = useMemo(() => evaluateSquad(squad, tactics), [squad, tactics]);
  const slots = FORMATIONS[tactics.formation];
  const bench = useMemo(
    () => squad.filter((p) => !tactics.lineupIds.includes(p.id)),
    [squad, tactics.lineupIds],
  );
  const selectedPlayer = byId.get(selectedPlayerId) ?? squad[0];

  const handleFormationChange = (formation: FormationId) => {
    onChangeTactics({ ...tactics, formation, customOffsets: {} });
  };

  const handleDropOnSlot = (slotIndex: number, e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragPlayerId) return;
    const nextLineup = swapLineupPlayer(tactics.lineupIds, slotIndex, dragPlayerId);
    onChangeTactics({ ...tactics, lineupIds: nextLineup });
    setSelectedPlayerId(dragPlayerId);
    setDragPlayerId(null);
    setDragSlotIndex(null);
  };

  const handleDropOnPitch = (e: React.DragEvent) => {
    e.preventDefault();
    if (dragSlotIndex === null || !pitchRef.current) {
      setDragPlayerId(null);
      setDragSlotIndex(null);
      return;
    }
    const rect = pitchRef.current.getBoundingClientRect();
    // Pitch rendered vertically: bottom = own goal (nx=0), top = opponent goal (nx=1)
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const targetNz = Math.max(0.06, Math.min(0.94, rx));
    const targetNx = Math.max(0.05, Math.min(0.86, 1 - ry));
    const base = getSlotNormalizedPos(tactics.formation, dragSlotIndex, {
      ...tactics,
      customOffsets: {},
    });
    const dx = Math.max(-0.1, Math.min(0.1, targetNx - base.nx));
    const dz = Math.max(-0.1, Math.min(0.1, targetNz - base.nz));
    onChangeTactics({
      ...tactics,
      customOffsets: { ...tactics.customOffsets, [dragSlotIndex]: { dx, dz } },
    });
    setDragPlayerId(null);
    setDragSlotIndex(null);
  };

  const handleTokenClick = (slotIndex: number, playerId: string) => {
    setSelectedPlayerId(playerId);
    if (swapSourceId && swapSourceId !== playerId) {
      const nextLineup = swapLineupPlayer(tactics.lineupIds, slotIndex, swapSourceId);
      onChangeTactics({ ...tactics, lineupIds: nextLineup });
      setSwapSourceId(null);
    } else if (swapSourceId === playerId) {
      setSwapSourceId(null);
    } else {
      setSwapSourceId(playerId);
    }
  };

  return (
    <div className="screen-enter h-full w-full max-w-[1320px] mx-auto px-4 md:px-8 pb-5 pt-2 flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white tracking-wide">Pizarra Táctica y Plantilla</h1>
          <p className="text-xs text-slate-300">
            Arrastra un jugador sobre otro para intercambiarlo, o suéltalo libremente en la cancha para ajustar su posición.
          </p>
        </div>

        {/* Squad summary metrics (unboxed inline) */}
        <div className="flex items-center gap-5 text-sm">
          <div>
            <span className="text-slate-400 text-xs mr-1.5">MED</span>
            <span className="font-display text-2xl font-bold text-white tabular-nums">{rating.ovr}</span>
          </div>
          <div>
            <span className="text-slate-400 text-xs mr-1.5">QUÍMICA</span>
            <span className="font-display text-2xl font-bold text-lime-400 tabular-nums">{rating.chemistry}%</span>
          </div>
          <div className="hidden sm:flex items-center gap-3 text-xs text-slate-300 font-mono-num">
            <span>ATA {rating.att}</span>
            <span>·</span>
            <span>MED {rating.mid}</span>
            <span>·</span>
            <span>DEF {rating.def}</span>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Interactive 2D Pitch with Drag & Drop */}
        <div className="lg:col-span-5 panel-fc-strong rounded-lg p-3 flex flex-col min-h-[340px]">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1 bg-[#0a101a] p-1 rounded border border-white/10">
              {(['4-3-3', '4-2-3-1', '3-5-2'] as FormationId[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => handleFormationChange(f)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    tactics.formation === f
                      ? 'bg-lime-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onChangeTactics({ ...tactics, customOffsets: {} })}
              className="flex items-center gap-1 text-xs text-slate-300 hover:text-white px-2 py-1 cursor-pointer"
              title="Restablecer posiciones"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Centrar</span>
            </button>
          </div>

          <div
            ref={pitchRef}
            data-testid="tactics-pitch"
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDropOnPitch}
            className="relative flex-1 rounded overflow-hidden border border-emerald-400/25"
            style={{
              background:
                'repeating-linear-gradient(180deg, #144524 0%, #144524 10%, #19542c 10%, #19542c 20%)',
            }}
          >
            {/* Pitch SVG lines */}
            <svg viewBox="0 0 100 140" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
              <rect x="3" y="3" width="94" height="134" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.8" />
              <line x1="3" y1="70" x2="97" y2="70" stroke="rgba(255,255,255,0.35)" strokeWidth="0.8" />
              <circle cx="50" cy="70" r="13" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.8" />
              <rect x="24" y="3" width="52" height="19" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.8" />
              <rect x="24" y="118" width="52" height="19" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.8" />
            </svg>

            {slots.map((slot) => {
              const pid = tactics.lineupIds[slot.slotIndex];
              const p = byId.get(pid);
              if (!p) return null;
              const pos = getSlotNormalizedPos(tactics.formation, slot.slotIndex, tactics);
              const leftPct = pos.nz * 100;
              const topPct = (1 - pos.nx) * 100;
              const isSelected = selectedPlayer?.id === p.id;
              const isSwap = swapSourceId === p.id;
              const inRole = p.position === slot.role;

              return (
                <button
                  key={slot.slotIndex}
                  type="button"
                  draggable
                  onDragStart={() => {
                    setDragPlayerId(p.id);
                    setDragSlotIndex(slot.slotIndex);
                  }}
                  onDragEnd={() => {
                    setDragPlayerId(null);
                    setDragSlotIndex(null);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDropOnSlot(slot.slotIndex, e)}
                  onClick={() => handleTokenClick(slot.slotIndex, p.id)}
                  aria-label={`${p.shortName}, ${slot.role}, media ${p.ovr}`}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-grab active:cursor-grabbing transition-transform ${
                    isSelected || isSwap ? 'scale-110 z-20' : 'z-10 hover:scale-105'
                  }`}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                >
                  <div
                    className={`w-10 h-10 rounded flex flex-col items-center justify-center border text-white font-display font-bold leading-none shadow-md ${
                      slot.role === 'POR' ? 'bg-amber-600' : 'bg-rose-600'
                    } ${
                      isSwap
                        ? 'border-lime-300 ring-2 ring-lime-400'
                        : isSelected
                          ? 'border-white'
                          : 'border-slate-950'
                    }`}
                  >
                    <span className="text-[10px] opacity-85">{slot.role}</span>
                    <span className="text-base tabular-nums">{p.ovr}</span>
                  </div>
                  <span
                    className={`mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap bg-slate-950/90 ${
                      inRole ? 'text-white' : 'text-amber-300'
                    }`}
                  >
                    {p.shortName}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Middle: Selected Player Card & Tactical Sliders */}
        <div className="lg:col-span-4 flex flex-col gap-3 min-h-0 overflow-y-auto fc-scroll">
          {selectedPlayer && (
            <section className="panel-fc rounded-lg p-4">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <div className="text-xs text-slate-400">
                    {selectedPlayer.position} · #{selectedPlayer.number} · {selectedPlayer.nationality} · {selectedPlayer.age} años
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white leading-tight">{selectedPlayer.name}</h2>
                </div>
                <div className="text-right">
                  <div className="font-display text-4xl font-extrabold text-lime-400 leading-none tabular-nums">
                    {selectedPlayer.ovr}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">{selectedPlayer.valueM.toFixed(1)} M€</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {STAT_LABELS.map(({ key, label }) => {
                  const val = selectedPlayer.stats[key];
                  return (
                    <div key={key}>
                      <div className="flex justify-between text-xs mb-0.5">
                        <span className="text-slate-400">{label}</span>
                        <span className="font-mono-num font-semibold text-white">{val}</span>
                      </div>
                      <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                        <div
                          className={`h-full ${val >= 85 ? 'bg-lime-400' : val >= 75 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="panel-fc rounded-lg p-4 flex-1">
            <h2 className="font-display text-lg font-bold text-white tracking-wide mb-3">Tácticas Personalizadas</h2>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="tactic-depth" className="text-slate-300">Profundidad defensiva</label>
                  <span className="font-mono-num text-lime-400">{tactics.depth}</span>
                </div>
                <input
                  id="tactic-depth"
                  type="range"
                  min={20}
                  max={90}
                  value={tactics.depth}
                  onChange={(e) => onChangeTactics({ ...tactics, depth: Number(e.target.value) })}
                  className="w-full fc-slider"
                />
                <div className="flex justify-between text-[11px] text-slate-400 mt-0.5">
                  <span>Bloque bajo</span>
                  <span>Presión alta</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="tactic-width" className="text-slate-300">Anchura del equipo</label>
                  <span className="font-mono-num text-lime-400">{tactics.width}</span>
                </div>
                <input
                  id="tactic-width"
                  type="range"
                  min={25}
                  max={85}
                  value={tactics.width}
                  onChange={(e) => onChangeTactics({ ...tactics, width: Number(e.target.value) })}
                  className="w-full fc-slider"
                />
                <div className="flex justify-between text-[11px] text-slate-400 mt-0.5">
                  <span>Compacto</span>
                  <span>Abierto a bandas</span>
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-300 mb-1.5">Estilo de construcción</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'posesion', label: 'Posesión' },
                      { id: 'equilibrado', label: 'Equilibrado' },
                      { id: 'contraataque', label: 'Contra' },
                    ] as Array<{ id: BuildupStyle; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeTactics({ ...tactics, buildup: opt.id })}
                      className={`py-2 px-2 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        tactics.buildup === opt.id
                          ? 'bg-lime-500/15 border-lime-400 text-lime-300'
                          : 'bg-[#0b111c] border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Chemistry bar */}
              <div className="pt-2 border-t border-white/10">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">Química colectiva</span>
                  <span className="font-mono-num text-white">{rating.chemistry} / 100</span>
                </div>
                <div className="h-2 bg-slate-800 rounded overflow-hidden">
                  <div className="h-full bg-emerald-400" style={{ width: `${rating.chemistry}%` }} />
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Substitutes Bench */}
        <section className="lg:col-span-3 panel-fc rounded-lg p-4 flex flex-col min-h-0">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-display text-lg font-bold text-white tracking-wide">Banquillo</h2>
            <span className="text-xs text-slate-400">{bench.length} suplentes</span>
          </div>
          <p className="text-[11px] text-slate-400 mb-2">
            Arrastra o pulsa un suplente y luego un titular para cambiarlo.
          </p>
          <div className="flex-1 overflow-y-auto fc-scroll divide-y divide-white/8">
            {bench.map((p) => {
              const isSelected = swapSourceId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  draggable
                  onDragStart={() => {
                    setDragPlayerId(p.id);
                    setDragSlotIndex(null);
                  }}
                  onDragEnd={() => setDragPlayerId(null)}
                  onClick={() => {
                    setSelectedPlayerId(p.id);
                    setSwapSourceId(isSelected ? null : p.id);
                  }}
                  className={`w-full py-2.5 px-2 flex items-center justify-between text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-lime-500/15' : 'hover:bg-white/5'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{p.name}</div>
                    <div className="text-xs text-slate-400">
                      {p.position} · #{p.number} · {p.valueM.toFixed(0)}M€
                    </div>
                  </div>
                  <span className="font-display text-xl font-bold text-lime-400 tabular-nums shrink-0 ml-2">
                    {p.ovr}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
