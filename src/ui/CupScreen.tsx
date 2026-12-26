import React, { useMemo } from 'react';
import { FastForward, Play, RotateCcw, Trophy } from 'lucide-react';
import { CLUBS, USER_CLUB_ID } from '../game/ui_data';
import type { CupMatch } from '../game/types';

interface CupScreenProps {
  cup: CupMatch[];
  cupRound: 0 | 1 | 2 | 3 | 4;
  onSimulateRound: () => void;
  onPlayCupMatch: (match: CupMatch) => void;
  onResetCup: () => void;
}

const ROUND_TITLES = ['Octavos de Final', 'Cuartos de Final', 'Semifinales', 'Gran Final'] as const;

export const CupScreen: React.FC<CupScreenProps> = ({
  cup,
  cupRound,
  onSimulateRound,
  onPlayCupMatch,
  onResetCup,
}) => {
  const clubsById = useMemo(() => new Map(CLUBS.map((c) => [c.id, c])), []);
  const finalMatch = cup.find((m) => m.round === 3);
  const champion = finalMatch?.winnerId ? clubsById.get(finalMatch.winnerId) : null;

  const userMatch = useMemo(() => {
    if (cupRound >= 4) return null;
    return cup.find(
      (m) =>
        m.round === cupRound &&
        !m.winnerId &&
        m.homeId &&
        m.awayId &&
        (m.homeId === USER_CLUB_ID || m.awayId === USER_CLUB_ID),
    );
  }, [cup, cupRound]);

  return (
    <div className="screen-enter h-full w-full max-w-[1320px] mx-auto px-4 md:px-8 pb-5 pt-2 flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white tracking-wide">Copa Eliminatoria</h1>
          <p className="text-xs text-slate-300">
            {champion
              ? `Campeón de la edición: ${champion.name}`
              : `Cuadro de 16 clubes · Ronda actual: ${ROUND_TITLES[cupRound as 0 | 1 | 2 | 3]}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userMatch && (
            <button
              type="button"
              onClick={() => onPlayCupMatch(userMatch)}
              className="flex items-center gap-1.5 bg-lime-500 hover:bg-lime-400 text-slate-950 font-semibold text-xs px-3.5 py-2 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-slate-950" aria-hidden="true" />
              <span>Jugar Mi Partido</span>
            </button>
          )}
          {cupRound < 4 && (
            <button
              type="button"
              onClick={onSimulateRound}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-white border border-white/15 font-semibold text-xs px-3.5 py-2 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Simular Ronda</span>
            </button>
          )}
          <button
            type="button"
            onClick={onResetCup}
            className="flex items-center gap-1.5 bg-[#0c121e] hover:bg-slate-800 text-slate-200 border border-white/10 text-xs px-3 py-2 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Nueva Copa</span>
          </button>
        </div>
      </div>

      {champion && (
        <div className="mb-3 panel-fc rounded-lg px-4 py-3 border-amber-400/50 flex items-center gap-3">
          <Trophy className="w-6 h-6 text-amber-400 shrink-0" aria-hidden="true" />
          <div>
            <div className="font-display text-xl font-bold text-white leading-tight">
              ¡{champion.name} levanta el trofeo!
            </div>
            <div className="text-xs text-slate-300">
              Pulsa &ldquo;Nueva Copa&rdquo; para sortear un nuevo cuadro eliminatorio.
            </div>
          </div>
        </div>
      )}

      {/* Horizontal visual knockout bracket */}
      <div className="flex-1 min-h-0 panel-fc-strong rounded-lg p-4 overflow-x-auto overflow-y-auto fc-scroll">
        <div className="grid grid-cols-4 gap-5 min-w-[820px] h-full">
          {([0, 1, 2, 3] as const).map((r) => {
            const roundMatches = cup.filter((m) => m.round === r);
            return (
              <div key={r} className="flex flex-col h-full">
                <h2 className="font-display text-base font-bold text-slate-300 tracking-wide mb-3 pb-1.5 border-b border-white/10">
                  {ROUND_TITLES[r]}
                </h2>
                <div className="flex-1 flex flex-col justify-around gap-3">
                  {roundMatches.map((m) => {
                    const home = m.homeId ? clubsById.get(m.homeId) : null;
                    const away = m.awayId ? clubsById.get(m.awayId) : null;
                    const isUserInvolved = m.homeId === USER_CLUB_ID || m.awayId === USER_CLUB_ID;
                    return (
                      <div
                        key={m.id}
                        className={`rounded border p-2.5 text-xs ${
                          isUserInvolved
                            ? 'bg-lime-500/10 border-lime-400/40'
                            : 'bg-[#0b111c] border-white/10'
                        }`}
                      >
                        <div className={`flex items-center justify-between py-1 ${m.winnerId && m.winnerId === m.homeId ? 'text-white font-semibold' : 'text-slate-300'}`}>
                          <span className="truncate pr-2">{home ? home.name : 'Por definir'}</span>
                          <span className="font-mono-num text-lime-400">{m.homeGoals ?? '-'}</span>
                        </div>
                        <div className="h-px bg-white/8 my-0.5" />
                        <div className={`flex items-center justify-between py-1 ${m.winnerId && m.winnerId === m.awayId ? 'text-white font-semibold' : 'text-slate-300'}`}>
                          <span className="truncate pr-2">{away ? away.name : 'Por definir'}</span>
                          <span className="font-mono-num text-lime-400">{m.awayGoals ?? '-'}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
