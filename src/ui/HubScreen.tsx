import React from 'react';
import { Play, Trophy, Users, Shield, Gift, IdCard, Star } from 'lucide-react';
import { ClubCrest } from './ClubCrest';
import { NEWS_ITEMS } from '../game/ui_data';
import type { ClubInfo, MenuScreen } from '../game/types';

interface HubScreenProps {
  homeClub: ClubInfo;
  awayClub: ClubInfo;
  opponents: ClubInfo[];
  selectedOpponentId: string;
  onSelectOpponent: (id: string) => void;
  onStartQuickMatch: () => void;
  onNavigate: (screen: MenuScreen) => void;
  squadOvr: number;
  chemistry: number;
  matchday: number;
  leaguePosition: number;
  leaguePoints: number;
  budgetM: number;
  clubLevel: number;
  clubXp: number;
}

export const HubScreen: React.FC<HubScreenProps> = ({
  homeClub,
  awayClub,
  opponents,
  selectedOpponentId,
  onSelectOpponent,
  onStartQuickMatch,
  onNavigate,
  squadOvr,
  chemistry,
  matchday,
  leaguePosition,
  leaguePoints,
  budgetM,
  clubLevel,
  clubXp,
}) => {
  const xpPct = Math.min(100, Math.round((clubXp % 1000) / 10));
  const seasonPct = Math.min(100, Math.round(((matchday - 1) / 19) * 100));

  return (
    <div className="screen-enter flex flex-col justify-between h-full w-full max-w-[1580px] mx-auto px-5 md:px-10 pb-6 pt-3">
      {/* Main asymmetric grid — monumental cards with stadium showcase above */}
      <div className="mt-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
        {/* Left Hero: Quick Match */}
        <section className="lg:col-span-4 panel-fc-strong rounded-xl p-6 md:p-7 border-[#2ef296]/30">
          <div className="flex items-center justify-between gap-2 text-sm text-slate-300 mb-3">
            <span className="font-semibold">Estadio Monumental · 85.400</span>
            <span className="text-[#2ef296] font-semibold">Noche despejada</span>
          </div>

          <h1 className="font-display text-5xl xl:text-6xl font-black tracking-tight text-white leading-[0.94] text-balance mb-5">
            Partido Rápido
          </h1>

          {/* Matchup strip */}
          <div className="flex items-center justify-between gap-2.5 py-4 border-y border-white/15 mb-5">
            <div className="flex items-center gap-2.5 min-w-0">
              <ClubCrest primary={homeClub.primaryColor} secondary={homeClub.secondaryColor} label={homeClub.shortName} size={46} />
              <div className="min-w-0">
                <div className="text-sm xl:text-base font-bold text-white leading-tight">{homeClub.name}</div>
                <div className="text-xs text-slate-300 tabular-nums font-medium">MED {squadOvr} · Local</div>
              </div>
            </div>

            <span className="font-display text-3xl font-black text-[#f5c542] shrink-0 px-1">VS</span>

            <div className="flex items-center gap-2.5 min-w-0 justify-end">
              <div className="min-w-0 text-right">
                <div className="text-sm xl:text-base font-bold text-white leading-tight">{awayClub.name}</div>
                <div className="text-xs text-slate-300 tabular-nums font-medium">MED {awayClub.ovr} · Rival</div>
              </div>
              <ClubCrest primary={awayClub.primaryColor} secondary={awayClub.secondaryColor} label={awayClub.shortName} size={46} />
            </div>
          </div>

          {/* Opponent selector */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center mb-5">
            <label htmlFor="hub-opponent-select" className="text-sm font-semibold text-slate-200 shrink-0">
              Elegir rival
            </label>
            <select
              id="hub-opponent-select"
              value={selectedOpponentId}
              onChange={(e) => onSelectOpponent(e.target.value)}
              className="flex-1 bg-[#0e1522] border border-white/20 text-slate-100 text-base font-medium rounded-lg px-4 py-3 focus:outline-none focus:border-[#2ef296]"
            >
              {opponents.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (MED {c.ovr})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            data-start="true"
            onClick={onStartQuickMatch}
            className="w-full flex items-center justify-center gap-3 bg-[#2ef296] hover:bg-[#49f7a6] active:bg-[#19d97f] text-[#041016] font-display text-3xl md:text-4xl font-black tracking-wide py-5 px-8 rounded-lg transition-colors cursor-pointer whitespace-nowrap shadow-[0_0_36px_rgba(46,242,150,0.4)] uppercase"
          >
            <Play className="w-7 h-7 fill-[#041016]" aria-hidden="true" />
            <span>Jugar Partido</span>
          </button>
        </section>

        {/* Middle: Quick Mode Shortcuts & Season Progress */}
        <section className="lg:col-span-4 flex flex-col gap-4">
          <div className="panel-fc rounded-xl p-5 md:p-6">
            <div className="flex items-center justify-between text-sm text-slate-300 mb-3">
              <span className="font-semibold">Progreso de temporada</span>
              <span className="font-mono-num text-[#2ef296] font-bold">J{matchday}/19</span>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center py-2 mb-3">
              <div>
                <div className="font-display text-4xl font-black text-white tabular-nums">{leaguePosition}º</div>
                <div className="text-xs text-slate-300 font-medium">Posición</div>
              </div>
              <div>
                <div className="font-display text-4xl font-black text-[#2ef296] tabular-nums">{leaguePoints}</div>
                <div className="text-xs text-slate-300 font-medium">Puntos</div>
              </div>
              <div>
                <div className="font-display text-4xl font-black text-white tabular-nums">{budgetM.toFixed(0)}M€</div>
                <div className="text-xs text-slate-300 font-medium">Presupuesto</div>
              </div>
            </div>
            <div className="h-2 w-full bg-slate-800 rounded overflow-hidden">
              <div className="h-full bg-[#2ef296]" style={{ width: `${Math.max(4, seasonPct)}%` }} />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-300 mt-3">
              <span>Nivel de club <strong className="text-white">{clubLevel}</strong></span>
              <span className="font-mono-num text-[#f5c542]">{clubXp % 1000}/1000 XP</span>
            </div>
            <div className="h-1.5 w-full bg-slate-800 rounded overflow-hidden mt-1.5">
              <div className="h-full bg-[#f5c542]" style={{ width: `${xpPct}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-3 lg:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="panel-fc hover:border-[#2ef296]/70 rounded-xl px-3.5 py-4 flex items-center gap-2.5 text-left transition-colors cursor-pointer min-w-0"
            >
              <Star className="w-5 h-5 text-[#f5c542] shrink-0" aria-hidden="true" />
              <span className="text-sm xl:text-base font-bold text-white truncate">Equipo</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('players')}
              className="panel-fc hover:border-[#2ef296]/70 rounded-xl px-3.5 py-4 flex items-center gap-2.5 text-left transition-colors cursor-pointer min-w-0"
            >
              <IdCard className="w-5 h-5 text-[#2ef296] shrink-0" aria-hidden="true" />
              <span className="text-sm xl:text-base font-bold text-white truncate">Jugadores</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('rewards')}
              className="panel-fc hover:border-[#f5c542]/70 rounded-xl px-3.5 py-4 flex items-center gap-2.5 text-left transition-colors cursor-pointer min-w-0"
            >
              <Gift className="w-5 h-5 text-[#f5c542] shrink-0" aria-hidden="true" />
              <span className="text-sm xl:text-base font-bold text-white truncate">Recompensas</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tactics')}
              className="panel-fc hover:border-[#2ef296]/70 rounded-xl px-3.5 py-4 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer min-w-0"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Users className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
                <span className="text-sm xl:text-base font-bold text-white truncate">Táctica</span>
              </div>
              <span className="hidden xl:inline text-xs text-[#2ef296] font-mono-num font-bold shrink-0">{chemistry}%</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('career')}
              className="panel-fc hover:border-[#2ef296]/70 rounded-xl px-3.5 py-4 flex items-center gap-2.5 text-left transition-colors cursor-pointer min-w-0"
            >
              <Shield className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="text-sm xl:text-base font-bold text-white truncate">Carrera</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cup')}
              className="panel-fc hover:border-[#f5c542]/70 rounded-xl px-3.5 py-4 flex items-center gap-2.5 text-left transition-colors cursor-pointer min-w-0"
            >
              <Trophy className="w-5 h-5 text-[#f5c542] shrink-0" aria-hidden="true" />
              <span className="text-sm xl:text-base font-bold text-white truncate">Copa</span>
            </button>
          </div>
        </section>

        {/* Right: Dynamic News Feed */}
        <section className="lg:col-span-4 panel-fc rounded-xl p-6 md:p-7 hidden md:block">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-3xl font-black text-white tracking-wide">Actualidad del Club</h2>
            <span className="text-sm font-semibold text-[#2ef296]">Temporada 26/27</span>
          </div>
          <div className="divide-y divide-white/12">
            {NEWS_ITEMS.map((item) => (
              <article key={item.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="text-xs font-semibold text-[#f5c542] mb-1">
                  {item.category} · {item.dateLabel}
                </div>
                <h3 className="text-base font-bold text-white leading-snug mb-1.5">{item.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed line-clamp-2">{item.summary}</p>
              </article>
            ))}
          </div>
        </section>
      </div>

      {/* Flat borderless inline control hint */}
      <div className="mt-4 text-center text-sm font-medium text-slate-200/95 text-broadcast-shadow hidden sm:block">
        WASD / Flechas Mover · Shift Sprint · <span className="text-[#2ef296] font-bold">Z</span> Pase ·{' '}
        <span className="text-[#f5c542] font-bold">Espacio</span> Disparo con rosca · E Al hueco · X Barrida · Q Cambiar · P Pausa · Enter Iniciar
      </div>
    </div>
  );
};
