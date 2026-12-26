import React from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX, Home } from 'lucide-react';
import { ClubCrest } from './ClubCrest';
import type { GameShellState, HudSnapshot, MatchSummary } from '../game/types';

interface HudOverlayProps {
  shellState: GameShellState;
  hud: HudSnapshot;
  summary: MatchSummary | null;
  muted: boolean;
  radarCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
  onExitToHub: () => void;
  onSkipIntro: () => void;
  onResumeSecondHalf: () => void;
  onTouchAction: (action: 'pass' | 'shoot' | 'through' | 'tackle' | 'switch') => void;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  shellState,
  hud,
  summary,
  muted,
  radarCanvasRef,
  onTogglePause,
  onToggleMute,
  onRestart,
  onExitToHub,
  onSkipIntro,
  onResumeSecondHalf,
  onTouchAction,
}) => {
  const clockStr = `${String(hud.minute).padStart(2, '0')}:${String(hud.second).padStart(2, '0')}`;
  const staminaPct = Math.round(hud.activeStamina * 100);
  const chargePct = Math.round(hud.chargeRatio * 100);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Top-Left: TV Broadcast Scorebug */}
      {shellState === 'playing' && !hud.introActive && (
        <div
          data-testid="match-scoreboard"
          className="absolute top-4 left-4 flex items-stretch overflow-hidden rounded border border-white/15 bg-[#070b11]/92 shadow-xl"
        >
          <div className="flex items-center gap-2 px-3 py-1.5">
            <span className="w-2.5 h-5 rounded-xs" style={{ backgroundColor: hud.homeColor }} aria-hidden="true" />
            <span className="font-display text-xl font-extrabold tracking-wide text-white">{hud.homeShort}</span>
            <span className="font-display text-2xl font-extrabold text-lime-400 tabular-nums px-1" aria-label="Goles local">
              {hud.homeGoals}
            </span>
          </div>
          <div className="w-px bg-white/12 my-1.5" />
          <div className="flex items-center gap-2 px-3 py-1.5">
            <span className="font-display text-2xl font-extrabold text-white tabular-nums px-1" aria-label="Goles visitante">
              {hud.awayGoals}
            </span>
            <span className="font-display text-xl font-extrabold tracking-wide text-white">{hud.awayShort}</span>
            <span className="w-2.5 h-5 rounded-xs" style={{ backgroundColor: hud.awayColor }} aria-hidden="true" />
          </div>
          <div className="bg-lime-500 text-slate-950 px-2.5 flex flex-col items-center justify-center leading-none">
            <span className="font-mono-num text-xs font-bold" data-testid="match-clock">{clockStr}</span>
            <span className="text-[9px] font-bold mt-0.5">{hud.half === 1 ? '1ª P' : '2ª P'}</span>
          </div>
        </div>
      )}

      {/* Top-Right: Compact Utility Icon Buttons (Mute, Restart, Pause) */}
      {shellState === 'playing' && !hud.introActive && (
        <div className="absolute top-4 right-4 flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Activar sonido (M)' : 'Silenciar sonido (M)'}
            title="Silenciar [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-10 h-10 rounded bg-[#070b11]/88 hover:bg-slate-800 border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Reiniciar partido (R)"
            title="Reiniciar [R]"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="w-10 h-10 rounded bg-[#070b11]/88 hover:bg-slate-800 border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Pausar partido (P)"
            title="Pausa [P]"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="w-10 h-10 rounded bg-[#070b11]/88 hover:bg-slate-800 border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Projected Overhead Shot/Pass Power Bar above active player */}
      {shellState === 'playing' && !hud.introActive && hud.screenPlayerVisible && hud.chargeType !== 'none' && (
        <div
          className="fixed w-16 h-2 bg-slate-950/90 border border-white/40 rounded-xs overflow-hidden -translate-x-1/2 -translate-y-full"
          style={{ left: `${hud.screenPlayerX}px`, top: `${hud.screenPlayerY - 12}px` }}
        >
          <div
            className={`h-full ${
              chargePct > 82 ? 'bg-rose-500' : hud.chargeType === 'shoot' ? 'bg-amber-400' : 'bg-lime-400'
            }`}
            style={{ width: `${chargePct}%` }}
          />
        </div>
      )}

      {/* Referee Intro Ceremony & Formations Overlay */}
      {shellState === 'playing' && hud.introActive && (
        <div
          className="fixed inset-0 flex flex-col justify-between p-4 sm:p-8 pointer-events-auto"
          data-testid="intro-formations-overlay"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="panel-fc-strong rounded-sm px-5 py-3 border-[#2ef296]/50">
              <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#2ef296]">
                Ceremonia Inicial · {hud.introFormationLabel}
              </div>
              <div className="font-display text-2xl sm:text-3xl font-black text-white mt-0.5">
                {hud.introStage === 'ref_pickup'
                  ? 'El árbitro recoge el balón oficial'
                  : hud.introStage === 'ref_place'
                    ? 'Colocación en el punto central'
                    : 'Alineaciones en el campo'}
              </div>
            </div>

            <button
              type="button"
              onClick={onSkipIntro}
              data-testid="skip-intro-btn"
              className="px-4 py-2 rounded-sm bg-[#2ef296] hover:bg-[#49f7a6] text-[#041016] font-display font-extrabold text-lg uppercase tracking-wider cursor-pointer shadow-lg"
            >
              Saltar intro
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto w-full mb-2">
            <div className="panel-fc-strong rounded-sm p-4 border-l-4" style={{ borderLeftColor: hud.homeColor }}>
              <div className="flex items-center justify-between mb-2">
                <span className="font-display font-black text-xl text-white uppercase">{hud.homeName}</span>
                <span className="text-xs font-mono-num text-[#2ef296]">Local</span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                {hud.introHomeLineup.map((pl) => (
                  <div key={`${pl.num}-${pl.name}`} className="flex items-center justify-between text-slate-200">
                    <span className="truncate">
                      <span className="font-mono-num text-slate-400 mr-1.5">{pl.num}</span>
                      {pl.name}
                    </span>
                    <span className="text-[10px] font-bold text-[#2ef296] ml-1">{pl.pos}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="panel-fc-strong rounded-sm p-4 border-l-4" style={{ borderLeftColor: hud.awayColor }}>
              <div className="flex items-center justify-between mb-2">
                <span className="font-display font-black text-xl text-white uppercase">{hud.awayName}</span>
                <span className="text-xs font-mono-num text-[#f5c542]">Rival</span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                {hud.introAwayLineup.map((pl) => (
                  <div key={`${pl.num}-${pl.name}`} className="flex items-center justify-between text-slate-200">
                    <span className="truncate">
                      <span className="font-mono-num text-slate-400 mr-1.5">{pl.num}</span>
                      {pl.name}
                    </span>
                    <span className="text-[10px] font-bold text-[#f5c542] ml-1">{pl.pos}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Goal Celebration Banner */}
      {shellState === 'playing' && hud.goalBanner && (
        <div className="absolute inset-x-0 top-12 flex justify-center px-4">
          <div className="panel-fc-strong rounded-lg px-8 py-3.5 text-center border-[#2ef296]/70 screen-enter">
            <div className="font-display text-5xl sm:text-6xl font-extrabold tracking-wider text-[#2ef296] leading-none text-broadcast-shadow">
              ¡GOL!
            </div>
            <div className="font-display text-2xl font-bold text-white mt-1">
              {hud.goalBanner.scorer} · {hud.goalBanner.minute}&apos;
            </div>
            <div className="text-xs text-slate-300 mt-0.5">
              {hud.goalBanner.teamName}
              {hud.goalBanner.celebrationName ? (
                <span className="text-[#f5c542] font-semibold"> · {hud.goalBanner.celebrationName}</span>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Missed Shot Reaction -> Goal Kick Caption */}
      {shellState === 'playing' && !hud.introActive && hud.missReactionActive && (
        <div
          data-testid="miss-reaction-banner"
          className="absolute inset-x-0 bottom-10 flex justify-center px-4"
        >
          <div className="panel-fc-strong rounded-md px-6 py-2.5 text-center border-amber-400/60 screen-enter">
            <div className="font-display text-3xl sm:text-4xl font-black tracking-wide text-[#f5c542] leading-none">
              ¡CASI!
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white mt-1">
              {hud.missPlayerName ? `${hud.missPlayerName} lamenta el fallo · ` : ''}Saque de portería
            </div>
          </div>
        </div>
      )}

      {/* Corner Kick Low-Angle Broadcast Aim Bar & Controls */}
      {shellState === 'playing' && !hud.introActive && hud.cornerActive && (
        <div
          data-testid="corner-kick-overlay"
          className="absolute inset-x-0 bottom-6 flex flex-col items-center gap-2 px-4"
        >
          <div className="panel-fc-strong rounded-md px-5 py-2.5 border-[#2ef296]/60 min-w-[290px] sm:min-w-[420px]">
            <div className="flex items-center justify-between gap-4 mb-1.5">
              <span className="font-display text-lg sm:text-xl font-black uppercase tracking-wider text-[#2ef296]">
                Tiro de esquina
              </span>
              <span className="text-[11px] font-mono-num font-bold text-slate-300">
                {hud.cornerTeamSide === 'home' ? 'Tu equipo' : 'Rival'}
              </span>
            </div>
            {/* Aim gauge */}
            <div className="relative h-2 w-full bg-slate-900 rounded-full overflow-hidden border border-white/15 mb-2">
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/30" />
              <div
                className="absolute top-0 bottom-0 w-3 -translate-x-1/2 rounded-full bg-[#f5c542] shadow-[0_0_10px_rgba(245,197,66,0.9)]"
                style={{ left: `${50 + Math.max(-1, Math.min(1, hud.cornerAimNorm ?? 0)) * 46}%` }}
              />
            </div>
            <div className="text-center text-[11px] sm:text-xs font-medium text-slate-200 whitespace-nowrap">
              <span className="text-white font-bold">A/D</span> Apuntar ·{' '}
              <span className="text-[#2ef296] font-bold">Z</span> Corto ·{' '}
              <span className="text-cyan-300 font-bold">E</span> Bombeado ·{' '}
              <span className="text-[#f5c542] font-bold">Espacio</span> Potente
            </div>
          </div>
        </div>
      )}

      {/* Kickoff / Halftime status banner */}
      {shellState === 'playing' && !hud.introActive && !hud.goalBanner && !hud.cornerActive && !hud.missReactionActive && hud.statusBanner && (
        <div className="absolute inset-x-0 top-20 flex justify-center">
          <div className="px-5 py-1.5 rounded bg-[#070b11]/90 border border-white/15 font-display text-xl font-bold tracking-widest text-white">
            {hud.statusBanner}
          </div>
        </div>
      )}

      {/* Bottom-Center: 2D Radar Minimap (22 players + ball) */}
      {shellState === 'playing' && !hud.introActive && !hud.cornerActive && !hud.missReactionActive && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 hidden sm:block rounded overflow-hidden border border-white/20 bg-[#0c2916]/85 shadow-lg">
          <canvas ref={radarCanvasRef} width={220} height={136} data-testid="match-radar" className="block" />
        </div>
      )}

      {/* Bottom-Right: Active Player Name, Stamina & Charge Gauge */}
      {shellState === 'playing' && !hud.introActive && (
        <div className="absolute bottom-4 right-4 w-48 rounded bg-[#070b11]/90 border border-white/15 px-3 py-2 shadow-lg">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <span className="font-display text-lg font-bold text-white truncate">
              #{hud.activePlayerNumber} {hud.activePlayerName}
            </span>
            <span className="text-[11px] font-semibold text-slate-400">{hud.activePlayerPos}</span>
          </div>
          {/* Stamina bar */}
          <div className="h-1.5 w-full bg-slate-800 rounded-xs overflow-hidden mb-1">
            <div
              className={`h-full ${staminaPct > 45 ? 'bg-lime-400' : staminaPct > 22 ? 'bg-amber-400' : 'bg-rose-500'}`}
              style={{ width: `${staminaPct}%` }}
            />
          </div>
          {/* Power charge indicator */}
          <div className="h-1.5 w-full bg-slate-900 rounded-xs overflow-hidden">
            <div
              className={`h-full ${chargePct > 82 ? 'bg-rose-500' : 'bg-amber-400'}`}
              style={{ width: `${chargePct}%` }}
            />
          </div>
        </div>
      )}

      {/* Bottom-Left: Minimal action buttons on touch/small screens */}
      {shellState === 'playing' && !hud.introActive && (
        <div className="absolute bottom-4 left-4 flex sm:hidden items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={() => onTouchAction('pass')}
            className="w-11 h-11 rounded bg-lime-500 text-slate-950 font-display text-sm font-extrabold"
          >
            PAS
          </button>
          <button
            type="button"
            onClick={() => onTouchAction('shoot')}
            className="w-11 h-11 rounded bg-amber-500 text-slate-950 font-display text-sm font-extrabold"
          >
            TIR
          </button>
          <button
            type="button"
            onClick={() => onTouchAction('switch')}
            className="w-11 h-11 rounded bg-slate-800 text-white border border-white/20 font-display text-sm font-bold"
          >
            Q
          </button>
        </div>
      )}

      {/* Halftime (Medio Tiempo) Modal */}
      {shellState === 'halftime' && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 pointer-events-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Medio tiempo"
            data-testid="halftime-modal"
            className="panel-fc-strong rounded-lg w-full max-w-md p-6 text-center border-[#2ef296]/50"
          >
            <div className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#2ef296] mb-1">
              45&apos; · Descanso
            </div>
            <h2 className="font-display text-4xl font-extrabold text-white tracking-wide mb-4">
              Medio Tiempo
            </h2>

            <div className="flex items-center justify-center gap-6 py-4 border-y border-white/10 mb-4">
              <div className="w-24">
                <div className="font-display text-xl font-bold text-white truncate">{hud.homeShort}</div>
                <div className="text-[11px] text-slate-400">Local</div>
              </div>
              <div className="font-display text-5xl font-extrabold text-[#2ef296] tabular-nums">
                {hud.homeGoals} – {hud.awayGoals}
              </div>
              <div className="w-24">
                <div className="font-display text-xl font-bold text-white truncate">{hud.awayShort}</div>
                <div className="text-[11px] text-slate-400">Rival</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs mb-5">
              <div className="font-mono-num text-white">{hud.homeShots}</div>
              <div className="text-slate-400">Tiros</div>
              <div className="font-mono-num text-white">{hud.awayShots}</div>

              <div className="font-mono-num text-white">{hud.possessionHomePct}%</div>
              <div className="text-slate-400">Posesión</div>
              <div className="font-mono-num text-white">{100 - hud.possessionHomePct}%</div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onResumeSecondHalf}
                data-testid="start-second-half-btn"
                className="w-full flex items-center justify-center gap-2 bg-[#2ef296] hover:bg-[#49f7a6] text-[#041016] font-display text-xl font-extrabold py-2.5 rounded cursor-pointer uppercase"
              >
                <Play className="w-4 h-4 fill-[#041016]" aria-hidden="true" />
                <span>Iniciar Segunda Parte</span>
              </button>
              <button
                type="button"
                onClick={onExitToHub}
                className="w-full flex items-center justify-center gap-2 bg-[#0c121e] hover:bg-slate-800 text-slate-200 border border-white/10 font-semibold text-sm py-2.5 rounded cursor-pointer"
              >
                <Home className="w-4 h-4" aria-hidden="true" />
                <span>Salir al Hub</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {shellState === 'paused' && (
        <div className="fixed inset-0 bg-black/55 flex items-center justify-center p-4 pointer-events-auto">
          <div role="dialog" aria-modal="true" aria-label="Partido en pausa" className="panel-fc-strong rounded-lg w-full max-w-sm p-6 text-center">
            <h2 className="font-display text-4xl font-extrabold text-white tracking-wide mb-1">Pausa</h2>
            <p className="text-xs text-slate-400 mb-5">
              {hud.homeShort} {hud.homeGoals} – {hud.awayGoals} {hud.awayShort} · {clockStr}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full flex items-center justify-center gap-2 bg-[#2ef296] hover:bg-[#49f7a6] text-[#041016] font-display text-xl font-extrabold py-2.5 rounded cursor-pointer"
              >
                <Play className="w-4 h-4 fill-[#041016]" aria-hidden="true" />
                <span>Reanudar</span>
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="w-full flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-white border border-white/15 font-semibold text-sm py-2.5 rounded cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Reiniciar Partido</span>
              </button>
              <button
                type="button"
                onClick={onExitToHub}
                className="w-full flex items-center justify-center gap-2 bg-[#0c121e] hover:bg-slate-800 text-slate-200 border border-white/10 font-semibold text-sm py-2.5 rounded cursor-pointer"
              >
                <Home className="w-4 h-4" aria-hidden="true" />
                <span>Volver al Hub</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Time Modal */}
      {shellState === 'gameover' && summary && (
        <div className="fixed inset-0 bg-black/65 flex items-center justify-center p-4 pointer-events-auto">
          <div role="dialog" aria-modal="true" aria-label="Final del partido" className="panel-fc-strong rounded-lg w-full max-w-md p-6 text-center">
            <div className="text-xs text-slate-400 mb-1">Final del partido</div>
            <h2 className="font-display text-4xl font-extrabold text-white tracking-wide mb-4">
              {summary.homeGoals > summary.awayGoals
                ? 'Victoria'
                : summary.homeGoals === summary.awayGoals
                  ? 'Empate'
                  : 'Derrota'}
            </h2>

            <div className="flex items-center justify-center gap-5 py-4 border-y border-white/10 mb-4">
              <div className="flex flex-col items-center gap-1 w-24">
                <ClubCrest primary={summary.homeClub.primaryColor} secondary={summary.homeClub.secondaryColor} label={summary.homeClub.shortName} size={42} />
                <span className="text-xs text-slate-200 truncate w-full">{summary.homeClub.name}</span>
              </div>
              <div className="font-display text-5xl font-extrabold text-lime-400 tabular-nums">
                {summary.homeGoals} – {summary.awayGoals}
              </div>
              <div className="flex flex-col items-center gap-1 w-24">
                <ClubCrest primary={summary.awayClub.primaryColor} secondary={summary.awayClub.secondaryColor} label={summary.awayClub.shortName} size={42} />
                <span className="text-xs text-slate-200 truncate w-full">{summary.awayClub.name}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs mb-5">
              <div className="font-mono-num text-white">{summary.homeShots}</div>
              <div className="text-slate-400">Tiros</div>
              <div className="font-mono-num text-white">{summary.awayShots}</div>

              <div className="font-mono-num text-white">{summary.homePossession}%</div>
              <div className="text-slate-400">Posesión</div>
              <div className="font-mono-num text-white">{summary.awayPossession}%</div>
            </div>

            <div className="text-xs text-lime-400 font-semibold mb-4">
              +{summary.coinsEarned} Monedas FC · +{summary.xpEarned} XP de Club
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="bg-lime-500 hover:bg-lime-400 text-slate-950 font-display text-xl font-extrabold py-2.5 rounded cursor-pointer"
              >
                Revancha
              </button>
              <button
                type="button"
                onClick={onExitToHub}
                className="bg-slate-800 hover:bg-slate-700 text-white border border-white/15 font-semibold text-sm py-2.5 rounded cursor-pointer"
              >
                Continuar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
