import { Sparkles, Sun, Sunset, Moon, Shield, Trophy, Target, TrendingUp } from 'lucide-react';
import type {
  CelebrationStyle,
  ClubInfo,
  EngineSettings,
  LightingPreset,
  PersistentSave,
} from '../game/types';
import { ClubCrest } from './ClubCrest';

interface TeamScreenProps {
  club: ClubInfo;
  save: PersistentSave;
  chemistry: number;
  teamOvr: number;
  onUpdateSettings: (patch: Partial<EngineSettings>) => void;
  onNavigatePlayers: () => void;
  onNavigateTactics: () => void;
}

const LIGHTING_OPTIONS: Array<{ id: LightingPreset; label: string; desc: string; icon: typeof Moon }> = [
  { id: 'night', label: 'Noche Monumental', desc: 'Reflectores, haces volumétricos y borde neón.', icon: Moon },
  { id: 'sunset', label: 'Atardecer Dorado', desc: 'Cielo cálido mediterráneo y sombras largas.', icon: Sunset },
  { id: 'day', label: 'Día Soleado', desc: 'Luz natural brillante y césped vibrante.', icon: Sun },
];

const CELEBRATION_OPTIONS: Array<{ id: CelebrationStyle; label: string; desc: string }> = [
  { id: 'auto', label: 'Automático', desc: 'Alterna entre las 3 celebraciones icónicas.' },
  { id: 'arms_crossed', label: 'Brazos Cruzados', desc: 'Pose orgullosa mirando a la grada.' },
  { id: 'binoculars', label: 'Prismáticos', desc: 'Manos en los ojos enfocando al público.' },
  { id: 'mask', label: 'La Máscara', desc: 'Gesto gladiador sobre el rostro.' },
];

export function TeamScreen({
  club,
  save,
  chemistry,
  teamOvr,
  onUpdateSettings,
  onNavigatePlayers,
  onNavigateTactics,
}: TeamScreenProps) {
  const { settings } = save;
  const winRate = save.matchesPlayed > 0 ? Math.round((save.winsTotal / save.matchesPlayed) * 100) : 0;

  return (
    <section className="screen-enter w-full max-w-6xl mx-auto px-4 sm:px-6 pb-8 pt-2">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Club Identity Hero */}
        <div className="lg:col-span-5 panel-fc-strong rounded-sm p-6 flex flex-col justify-between relative overflow-hidden">
          <div
            className="pointer-events-none absolute -top-10 -right-10 w-44 h-44 rounded-full opacity-20"
            style={{ background: 'radial-gradient(circle, #2ef296 0%, transparent 70%)' }}
          />
          <div>
            <div className="flex items-center gap-4">
              <ClubCrest primary={club.primaryColor} secondary={club.secondaryColor} label={club.shortName} size={76} />
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#2ef296]">
                  Identidad del Club
                </div>
                <h2 className="font-display font-black text-4xl text-white leading-none mt-1">
                  {club.name}
                </h2>
                <div className="text-xs text-slate-400 mt-1.5">
                  Estadio Monumental · Capacidad 85.400
                </div>
              </div>
            </div>

            {/* Kit Swatches */}
            <div className="grid grid-cols-3 gap-3 mt-6">
              <div className="panel-fc-soft rounded-sm p-3 text-center">
                <div
                  className="w-10 h-10 mx-auto rounded-sm border border-white/25 mb-2"
                  style={{ background: `linear-gradient(135deg, ${club.primaryColor} 60%, ${club.secondaryColor} 60%)` }}
                />
                <div className="text-[11px] font-bold text-slate-200">Local</div>
              </div>
              <div className="panel-fc-soft rounded-sm p-3 text-center">
                <div
                  className="w-10 h-10 mx-auto rounded-sm border border-white/25 mb-2"
                  style={{ background: `linear-gradient(135deg, #0c1118 55%, #2ef296 55%)` }}
                />
                <div className="text-[11px] font-bold text-slate-200">Alternativa</div>
              </div>
              <div className="panel-fc-soft rounded-sm p-3 text-center">
                <div
                  className="w-10 h-10 mx-auto rounded-sm border border-white/25 mb-2"
                  style={{ background: `linear-gradient(135deg, ${club.gkColor} 60%, #111827 60%)` }}
                />
                <div className="text-[11px] font-bold text-slate-200">Portero</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-6">
            <button
              type="button"
              onClick={onNavigatePlayers}
              className="py-2.5 px-4 bg-[#2ef296] hover:bg-[#49f7a6] text-[#041016] font-display font-extrabold text-lg uppercase tracking-wider rounded-sm transition-colors"
            >
              Ver Cartas
            </button>
            <button
              type="button"
              onClick={onNavigateTactics}
              className="py-2.5 px-4 bg-white/10 hover:bg-white/15 border border-white/15 text-white font-display font-extrabold text-lg uppercase tracking-wider rounded-sm transition-colors"
            >
              Táctica
            </button>
          </div>
        </div>

        {/* Club Records & Rating */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="panel-fc rounded-sm p-4">
              <div className="flex items-center justify-between text-slate-400 text-[11px] font-semibold uppercase tracking-wider">
                <span>Media</span>
                <Shield className="w-4 h-4 text-[#f5c542]" />
              </div>
              <div className="font-display font-black text-4xl text-[#f5c542] tabular-nums mt-1">
                {teamOvr}
              </div>
            </div>
            <div className="panel-fc rounded-sm p-4">
              <div className="flex items-center justify-between text-slate-400 text-[11px] font-semibold uppercase tracking-wider">
                <span>Química</span>
                <TrendingUp className="w-4 h-4 text-[#2ef296]" />
              </div>
              <div className="font-display font-black text-4xl text-[#2ef296] tabular-nums mt-1">
                {chemistry}
              </div>
            </div>
            <div className="panel-fc rounded-sm p-4">
              <div className="flex items-center justify-between text-slate-400 text-[11px] font-semibold uppercase tracking-wider">
                <span>Goles</span>
                <Target className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="font-display font-black text-4xl text-white tabular-nums mt-1">
                {save.goalsScoredTotal}
              </div>
            </div>
            <div className="panel-fc rounded-sm p-4">
              <div className="flex items-center justify-between text-slate-400 text-[11px] font-semibold uppercase tracking-wider">
                <span>Victorias</span>
                <Trophy className="w-4 h-4 text-[#f5c542]" />
              </div>
              <div className="font-display font-black text-4xl text-white tabular-nums mt-1">
                {save.winsTotal}
                <span className="text-sm text-slate-400 ml-1">({winRate}%)</span>
              </div>
            </div>
          </div>

          {/* Lighting Preset Selector */}
          <div className="panel-fc rounded-sm p-5">
            <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#2ef296] mb-3">
              Iluminación del Estadio
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {LIGHTING_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = settings.lightingPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ lightingPreset: opt.id })}
                    className={`text-left p-3.5 rounded-sm border transition-all ${
                      active
                        ? 'bg-[#2ef296]/15 border-[#2ef296] text-white'
                        : 'bg-white/5 border-white/10 hover:border-white/25 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-sm">
                      <Icon className={`w-4 h-4 ${active ? 'text-[#2ef296]' : 'text-slate-400'}`} />
                      <span>{opt.label}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Celebration Style Selector */}
          <div className="panel-fc rounded-sm p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#f5c542] mb-3">
              <Sparkles className="w-4 h-4" />
              <span>Celebración de Gol</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {CELEBRATION_OPTIONS.map((opt) => {
                const active = settings.celebrationStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ celebrationStyle: opt.id })}
                    className={`text-left p-3 rounded-sm border transition-all ${
                      active
                        ? 'bg-[#f5c542]/18 border-[#f5c542] text-white'
                        : 'bg-white/5 border-white/10 hover:border-white/25 text-slate-200'
                    }`}
                  >
                    <div className="font-bold text-xs">{opt.label}</div>
                    <p className="text-[10px] text-slate-400 mt-1 leading-tight">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
