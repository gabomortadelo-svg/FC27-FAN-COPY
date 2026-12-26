import { useEffect, useState } from 'react';
import type { ClubInfo } from '../game/types';
import { ClubCrest } from './ClubCrest';

interface SplashScreenProps {
  club: ClubInfo;
  onEnterMenu: () => void;
}

const LOAD_STEPS = [
  'Inicializando motor gráfico 3D...',
  'Esculpiendo rostros, cabello y equipaciones...',
  'Llenando gradas del Estadio Monumental...',
  'Calibrando física de balón y biomecánica...',
  '¡Estadio listo!',
];

export function SplashScreen({ club, onEnterMenu }: SplashScreenProps) {
  const skipBoot = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('skipboot') === '1';
  const [stage, setStage] = useState<'loading' | 'ready'>(skipBoot ? 'ready' : 'loading');
  const [progress, setProgress] = useState(skipBoot ? 100 : 8);

  useEffect(() => {
    if (stage !== 'loading') return;
    let pct = 8;
    const timer = window.setInterval(() => {
      pct = Math.min(100, pct + (pct < 45 ? 9 : pct < 82 ? 7 : 5));
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(timer);
        window.setTimeout(() => setStage('ready'), 380);
      }
    }, 195);
    return () => window.clearInterval(timer);
  }, [stage]);

  // Allow skipping boot loading screen quickly on click/key without accidentally skipping straight to menu
  const handleRootClick = () => {
    if (stage === 'loading') {
      setProgress(100);
      setStage('ready');
    } else {
      onEnterMenu();
    }
  };

  const stepIndex = Math.min(LOAD_STEPS.length - 1, Math.floor((progress / 100) * LOAD_STEPS.length));

  if (stage === 'loading') {
    return (
      <div
        className="fixed inset-0 z-40 flex flex-col items-center justify-between cursor-pointer select-none overflow-hidden bg-[#04080e]"
        onClick={handleRootClick}
        role="status"
        aria-label="Cargando FC 27"
        data-testid="fc27-boot-intro"
      >
        {/* Dramatic obsidian-emerald studio backdrop matching FC 27 intro aesthetic */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 70% 60% at 50% 44%, rgba(16, 185, 129, 0.22) 0%, rgba(6, 20, 26, 0.85) 55%, #04070d 100%)',
          }}
        />
        {/* Sweeping geometric neon-mint slash beams */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="fc27-beam fc27-beam-1" />
          <div className="fc27-beam fc27-beam-2" />
          <div className="fc27-beam fc27-beam-3" />
        </div>

        {/* Top subtle edition strip */}
        <div className="relative z-10 w-full flex items-center justify-between px-8 sm:px-14 pt-8 text-xs font-bold uppercase tracking-[0.28em] text-slate-400">
          <span>Monumental Edition</span>
          <span className="text-[#2ef296]">Temporada 26/27</span>
        </div>

        {/* Giant iconic FC 27 logo lockup */}
        <div className="relative z-10 flex flex-col items-center text-center px-6">
          <div className="flex items-center gap-5 sm:gap-7 fc27-logo-pop">
            <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-full bg-white flex flex-col items-center justify-center shadow-[0_0_60px_rgba(46,242,150,0.45)] border-4 border-[#2ef296]/40">
              <span className="font-display font-black italic text-[#041016] text-4xl sm:text-5xl leading-none tracking-tighter">
                FC
              </span>
              <span className="text-[10px] sm:text-xs font-extrabold tracking-[0.2em] text-[#041016]/80 uppercase mt-0.5">
                SPORTS
              </span>
            </div>
            <div className="text-left">
              <div className="font-display font-black italic text-7xl sm:text-[132px] leading-[0.82] tracking-tight text-white splash-title-glow">
                FC<span className="text-[#2ef296]">27</span>
              </div>
              <div className="h-1.5 w-full bg-gradient-to-r from-[#2ef296] via-[#f5c542] to-transparent mt-2 skew-x-[-18deg]" />
            </div>
          </div>

          <p className="mt-6 text-sm sm:text-base font-bold uppercase tracking-[0.34em] text-slate-200/90">
            Estadio Monumental · Próxima Generación
          </p>
        </div>

        {/* Sleek animated bottom loading bar */}
        <div className="relative z-10 w-full max-w-xl px-8 pb-12 sm:pb-16">
          <div className="flex items-center justify-between text-xs sm:text-sm font-semibold mb-2.5">
            <span className="text-slate-200 tracking-wide">{LOAD_STEPS[stepIndex]}</span>
            <span className="font-mono-num font-black text-[#2ef296]">{progress}%</span>
          </div>
          <div className="h-2.5 w-full bg-white/10 rounded-sm overflow-hidden border border-white/15 skew-x-[-16deg]">
            <div
              className="h-full bg-gradient-to-r from-[#10b981] via-[#2ef296] to-[#f5c542] transition-all duration-150 shadow-[0_0_24px_rgba(46,242,150,0.8)]"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-3 text-center text-[11px] uppercase tracking-[0.22em] text-slate-400">
            Haz clic o pulsa una tecla para continuar
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between cursor-pointer select-none overflow-hidden screen-enter"
      onClick={handleRootClick}
      role="button"
      tabIndex={0}
      aria-label="Toca cualquier tecla para ir al menú"
      data-testid="splash-screen"
    >
      {/* Subtle angled neon-mint light beams framing the live juggling close-up */}
      <div className="pointer-events-none absolute inset-0 splash-diagonal-accent opacity-55" />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-44"
        style={{ background: 'linear-gradient(to bottom, rgba(4, 8, 14, 0.85), transparent)' }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-56"
        style={{ background: 'linear-gradient(to top, rgba(4, 8, 14, 0.92), transparent)' }}
      />

      {/* Top minimal crest & title */}
      <header className="relative z-10 flex items-center justify-between px-8 sm:px-14 pt-8 sm:pt-10">
        <div className="flex items-center gap-5">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white flex flex-col items-center justify-center shadow-[0_0_36px_rgba(46,242,150,0.5)]">
            <span className="font-display font-black italic text-[#041016] text-3xl sm:text-4xl tracking-tighter leading-none">
              FC
            </span>
            <span className="text-[8px] font-black tracking-[0.18em] text-[#041016]/80">27</span>
          </div>
          <div>
            <div className="font-display font-black italic text-5xl sm:text-7xl tracking-tight text-white leading-none splash-title-glow">
              FC<span className="text-[#2ef296]">27</span>
            </div>
            <div className="text-xs sm:text-sm font-bold uppercase tracking-[0.28em] text-[#2ef296] mt-1">
              Monumental Edition
            </div>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-4 text-right">
          <div>
            <div className="text-base font-extrabold uppercase tracking-wider text-white">
              {club.name}
            </div>
            <div className="text-xs font-mono-num text-[#f5c542] font-semibold">
              Estadio Monumental · 85.400
            </div>
          </div>
          <ClubCrest primary={club.primaryColor} secondary={club.secondaryColor} label={club.shortName} size={56} />
        </div>
      </header>

      {/* Bottom press-any-key CTA keeping center frame open on the juggling star */}
      <footer className="relative z-10 flex flex-col items-center pb-12 sm:pb-16 px-6 text-center">
        <div className="w-60 h-1 bg-gradient-to-r from-transparent via-[#2ef296] to-transparent mb-6" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEnterMenu();
          }}
          data-testid="splash-enter-btn"
          className="group relative px-12 sm:px-16 py-5 sm:py-6 bg-[#07131a]/92 border-2 border-[#2ef296]/85 hover:bg-[#2ef296] hover:text-[#041016] text-white transition-all duration-200 rounded-md shadow-[0_0_44px_rgba(46,242,150,0.38)] cursor-pointer"
        >
          <span className="font-display font-black italic text-2xl sm:text-4xl tracking-[0.1em] uppercase">
            Toca cualquier tecla para ir al menú
          </span>
        </button>
        <p className="mt-4 text-sm font-semibold tracking-[0.22em] uppercase text-slate-200/95">
          Haz clic o pulsa una tecla para entrar
        </p>
      </footer>
    </div>
  );
}
