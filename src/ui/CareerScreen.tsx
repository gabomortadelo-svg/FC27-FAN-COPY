import React, { useMemo, useState } from 'react';
import { FastForward, Play, ShoppingBag, Calendar, ListOrdered } from 'lucide-react';
import { ClubCrest } from './ClubCrest';
import { CLUBS, USER_CLUB_ID } from '../game/ui_data';
import type { Fixture, PlayerProfile, StandingRow } from '../game/types';

interface CareerScreenProps {
  matchday: number;
  standings: StandingRow[];
  fixtures: Fixture[];
  budgetM: number;
  squad: PlayerProfile[];
  market: PlayerProfile[];
  lineupIds: string[];
  onSimulateMatchday: () => void;
  onPlayNextFixture: (fixture: Fixture) => void;
  onBuyPlayer: (playerId: string) => { ok: boolean; error?: string };
  onSellPlayer: (playerId: string) => { ok: boolean; error?: string };
}

type CareerTab = 'table' | 'schedule' | 'market';

export const CareerScreen: React.FC<CareerScreenProps> = ({
  matchday,
  standings,
  fixtures,
  budgetM,
  squad,
  market,
  lineupIds,
  onSimulateMatchday,
  onPlayNextFixture,
  onBuyPlayer,
  onSellPlayer,
}) => {
  const [tab, setTab] = useState<CareerTab>('table');
  const [feedback, setFeedback] = useState<string | null>(null);
  const clubsById = useMemo(() => new Map(CLUBS.map((c) => [c.id, c])), []);

  const currentRoundFixtures = useMemo(
    () => fixtures.filter((f) => f.matchday === matchday),
    [fixtures, matchday],
  );
  const userNextFixture = useMemo(
    () => currentRoundFixtures.find((f) => !f.played && (f.homeId === USER_CLUB_ID || f.awayId === USER_CLUB_ID)),
    [currentRoundFixtures],
  );
  const seasonFinished = useMemo(() => fixtures.every((f) => f.played), [fixtures]);

  const handleBuy = (id: string, name: string) => {
    const res = onBuyPlayer(id);
    setFeedback(res.ok ? `Fichaje completado: ${name} se une a la plantilla.` : (res.error ?? 'Error en el fichaje.'));
  };

  const handleSell = (id: string, name: string) => {
    const res = onSellPlayer(id);
    setFeedback(res.ok ? `Traspaso cerrado: ${name} ha sido vendido.` : (res.error ?? 'Error en la venta.'));
  };

  return (
    <div className="screen-enter h-full w-full max-w-[1320px] mx-auto px-4 md:px-8 pb-5 pt-2 flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white tracking-wide">Modo Carrera Mánager</h1>
          <p className="text-xs text-slate-300">
            Liga Nacional (20 equipos) · Jornada {matchday} de 19 · Presupuesto{' '}
            <span className="font-mono-num text-lime-400 font-semibold">{budgetM.toFixed(1)} M€</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userNextFixture && (
            <button
              type="button"
              onClick={() => onPlayNextFixture(userNextFixture)}
              className="flex items-center gap-1.5 bg-lime-500 hover:bg-lime-400 text-slate-950 font-semibold text-xs px-3.5 py-2 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-slate-950" aria-hidden="true" />
              <span>Jugar J{matchday}</span>
            </button>
          )}
          <button
            type="button"
            disabled={seasonFinished}
            onClick={onSimulateMatchday}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-white border border-white/15 font-semibold text-xs px-3.5 py-2 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{seasonFinished ? 'Temporada finalizada' : 'Simular Jornada'}</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-1 bg-[#0a101a] p-1 rounded border border-white/10 w-fit mb-3">
        {(
          [
            { id: 'table', label: 'Clasificación', icon: ListOrdered },
            { id: 'schedule', label: 'Calendario', icon: Calendar },
            { id: 'market', label: 'Mercado de Fichajes', icon: ShoppingBag },
          ] as Array<{ id: CareerTab; label: string; icon: React.FC<{ className?: string }> }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setFeedback(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id ? 'bg-lime-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="mb-3 px-3.5 py-2 rounded bg-slate-900 border border-lime-400/40 text-xs text-slate-100">
          {feedback}
        </div>
      )}

      {/* Tab content */}
      <div className="flex-1 min-h-0 panel-fc-strong rounded-lg overflow-hidden flex flex-col">
        {tab === 'table' && (
          <div className="flex-1 overflow-auto fc-scroll">
            <table className="w-full text-left text-xs md:text-sm border-collapse">
              <thead className="sticky top-0 bg-[#080d16] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-2.5 px-3 w-10">#</th>
                  <th className="py-2.5 px-3">Club</th>
                  <th className="py-2.5 px-2.5 text-center">PJ</th>
                  <th className="py-2.5 px-2.5 text-center">G</th>
                  <th className="py-2.5 px-2.5 text-center">E</th>
                  <th className="py-2.5 px-2.5 text-center">P</th>
                  <th className="py-2.5 px-2.5 text-center hidden sm:table-cell">GF</th>
                  <th className="py-2.5 px-2.5 text-center hidden sm:table-cell">GC</th>
                  <th className="py-2.5 px-2.5 text-center">DG</th>
                  <th className="py-2.5 px-3 text-right">PTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {standings.map((row, idx) => {
                  const club = clubsById.get(row.clubId);
                  if (!club) return null;
                  const isUser = row.clubId === USER_CLUB_ID;
                  const gd = row.gf - row.ga;
                  return (
                    <tr key={row.clubId} className={isUser ? 'bg-lime-500/12 text-white font-semibold' : 'text-slate-200 hover:bg-white/4'}>
                      <td className="py-2 px-3 font-mono-num text-slate-400">{idx + 1}</td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <ClubCrest primary={club.primaryColor} secondary={club.secondaryColor} label={club.shortName} size={22} />
                          <span className="truncate">{club.name}</span>
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-center font-mono-num">{row.played}</td>
                      <td className="py-2 px-2.5 text-center font-mono-num">{row.won}</td>
                      <td className="py-2 px-2.5 text-center font-mono-num">{row.drawn}</td>
                      <td className="py-2 px-2.5 text-center font-mono-num">{row.lost}</td>
                      <td className="py-2 px-2.5 text-center font-mono-num hidden sm:table-cell">{row.gf}</td>
                      <td className="py-2 px-2.5 text-center font-mono-num hidden sm:table-cell">{row.ga}</td>
                      <td className="py-2 px-2.5 text-center font-mono-num">{gd > 0 ? `+${gd}` : gd}</td>
                      <td className="py-2 px-3 text-right font-mono-num font-bold text-lime-400">{row.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'schedule' && (
          <div className="flex-1 overflow-auto fc-scroll p-4 grid grid-cols-1 md:grid-cols-2 gap-3 content-start">
            {currentRoundFixtures.map((fx) => {
              const home = clubsById.get(fx.homeId)!;
              const away = clubsById.get(fx.awayId)!;
              const isUser = fx.homeId === USER_CLUB_ID || fx.awayId === USER_CLUB_ID;
              return (
                <div
                  key={fx.id}
                  className={`rounded p-3 border flex items-center justify-between gap-2 ${
                    isUser ? 'bg-lime-500/10 border-lime-400/35' : 'bg-[#0b111c] border-white/8'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <ClubCrest primary={home.primaryColor} secondary={home.secondaryColor} label={home.shortName} size={24} />
                    <span className="text-xs md:text-sm text-white truncate">{home.name}</span>
                  </div>
                  <div className="font-mono-num text-sm font-bold px-2.5 text-center shrink-0">
                    {fx.played ? `${fx.homeGoals} - ${fx.awayGoals}` : 'vs'}
                  </div>
                  <div className="flex items-center gap-2 min-w-0 flex-1 justify-end">
                    <span className="text-xs md:text-sm text-white truncate text-right">{away.name}</span>
                    <ClubCrest primary={away.primaryColor} secondary={away.secondaryColor} label={away.shortName} size={24} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'market' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
            {/* Available signings */}
            <div className="flex flex-col min-h-0 p-4">
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-display text-xl font-bold text-white">Jugadores Disponibles</h2>
                <span className="text-xs text-slate-400">{market.length} en cartera</span>
              </div>
              <div className="flex-1 overflow-y-auto fc-scroll divide-y divide-white/8">
                {market.map((p) => {
                  const canAfford = budgetM >= p.valueM;
                  return (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {p.name} <span className="text-xs text-slate-400 font-normal">· {p.position} · {p.age}a</span>
                        </div>
                        <div className="text-xs text-slate-400 font-mono-num">
                          MED {p.ovr} · RIT {p.stats.pac} · TIR {p.stats.sho} · PAS {p.stats.pas}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => handleBuy(p.id, p.name)}
                        className="px-3 py-1.5 text-xs font-semibold rounded bg-lime-500 hover:bg-lime-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        Fichar {p.valueM.toFixed(0)}M€
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Sell from own squad */}
            <div className="flex flex-col min-h-0 p-4">
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-display text-xl font-bold text-white">Tu Plantilla (Vender)</h2>
                <span className="text-xs text-slate-400">{squad.length} jugadores</span>
              </div>
              <div className="flex-1 overflow-y-auto fc-scroll divide-y divide-white/8">
                {squad.map((p) => {
                  const isStarter = lineupIds.includes(p.id);
                  const sale = Math.round(p.valueM * 0.9 * 10) / 10;
                  return (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {p.name} <span className="text-xs text-slate-400 font-normal">· {p.position}</span>
                        </div>
                        <div className="text-xs text-slate-400">
                          MED {p.ovr} · {isStarter ? 'Titular' : 'Suplente'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isStarter || squad.length <= 14}
                        onClick={() => handleSell(p.id, p.name)}
                        className="px-3 py-1.5 text-xs font-semibold rounded border border-white/15 bg-slate-800 hover:bg-rose-600/80 disabled:opacity-40 text-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        {isStarter ? 'Titular' : `Vender ${sale.toFixed(0)}M€`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
