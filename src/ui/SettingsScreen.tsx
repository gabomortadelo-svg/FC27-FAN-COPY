import React from 'react';
import { Volume2, VolumeX, Camera, Monitor } from 'lucide-react';
import type { CameraMode, CelebrationStyle, EngineSettings, LightingPreset, ShadowQuality } from '../game/types';

interface SettingsScreenProps {
  settings: EngineSettings;
  onChange: (next: EngineSettings) => void;
}

const KEY_ROWS = [
  { action: 'Mover jugador', keys: 'W A S D  /  Flechas', pad: 'Stick izquierdo' },
  { action: 'Sprint explosivo', keys: 'Shift', pad: 'RT / R2' },
  { action: 'Pase raso (mantener = potencia)', keys: 'Z  /  J', pad: 'A / Cruz' },
  { action: 'Pase al hueco', keys: 'E  /  I', pad: 'Y / Triángulo' },
  { action: 'Chutar / Disparo con efecto Magnus', keys: 'Espacio  /  K  /  F  /  L', pad: 'B / Círculo' },
  { action: 'Tiro de esquina (apuntar / ejecutar)', keys: 'A/D Apuntar · Z Corto · E Bombeado · Espacio Potente', pad: 'D-Pad + A/Y/B' },
  { action: 'Barrida / Entrada', keys: 'X', pad: 'X / Cuadrado' },
  { action: 'Paso lateral defensivo (Jockey)', keys: 'C', pad: 'LT / L2' },
  { action: 'Cambiar de jugador', keys: 'Q', pad: 'LB / L1' },
  { action: 'Pausa / Silenciar / Reiniciar', keys: 'P o Esc  ·  M  ·  R', pad: 'Start / Menú' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ settings, onChange }) => {
  return (
    <div className="screen-enter h-full w-full max-w-[1320px] mx-auto px-4 md:px-8 pb-5 pt-2 flex flex-col overflow-hidden">
      <div className="mb-3">
        <h1 className="font-display text-3xl font-extrabold text-white tracking-wide">Configuración y Controles</h1>
        <p className="text-xs text-slate-300">
          Los ajustes gráficos, de cámara y de audio se aplican en tiempo real al motor 3D.
        </p>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-y-auto fc-scroll">
        {/* Graphics & Audio */}
        <section className="lg:col-span-6 panel-fc-strong rounded-lg p-5 space-y-5">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Monitor className="w-4 h-4 text-lime-400" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold text-white">Motor Gráfico 3D</h2>
            </div>

            <div className="space-y-4">
              <div>
                <div className="text-xs text-slate-300 mb-1.5">Calidad de sombras dinámicas</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'low', label: 'Baja (512)' },
                      { id: 'medium', label: 'Media (1024)' },
                      { id: 'high', label: 'Alta (2048)' },
                    ] as Array<{ id: ShadowQuality; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChange({ ...settings, shadowQuality: opt.id })}
                      className={`py-2 px-3 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        settings.shadowQuality === opt.id
                          ? 'bg-lime-500 text-slate-950 border-lime-400'
                          : 'bg-[#0b111c] text-slate-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="set-crowd" className="text-slate-300">Densidad del público (InstancedMesh)</label>
                  <span className="font-mono-num text-lime-400">
                    {Math.round(settings.crowdDensity * 15000).toLocaleString('es-ES')}
                  </span>
                </div>
                <input
                  id="set-crowd"
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.05}
                  value={settings.crowdDensity}
                  onChange={(e) => onChange({ ...settings, crowdDensity: Number(e.target.value) })}
                  className="w-full fc-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="set-moisture" className="text-slate-300">Humedad del césped (shader y rodadura)</label>
                  <span className="font-mono-num text-lime-400">{Math.round(settings.moisture * 100)}%</span>
                </div>
                <input
                  id="set-moisture"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.moisture}
                  onChange={(e) => onChange({ ...settings, moisture: Number(e.target.value) })}
                  className="w-full fc-slider"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center gap-2 mb-3">
              <Camera className="w-4 h-4 text-lime-400" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold text-white">Cámara y Partido</h2>
            </div>

            <div className="space-y-4">
              <div>
                <div className="text-xs text-slate-300 mb-1.5">Tipo de cámara</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'tv', label: 'Transmisión TV' },
                      { id: 'coop', label: 'Cooperativa' },
                      { id: 'pro', label: 'Pro Cámara Baja' },
                    ] as Array<{ id: CameraMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChange({ ...settings, cameraMode: opt.id })}
                      className={`py-2 px-2 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        settings.cameraMode === opt.id
                          ? 'bg-lime-500 text-slate-950 border-lime-400'
                          : 'bg-[#0b111c] text-slate-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-300 mb-1.5">Duración por parte</div>
                <div className="grid grid-cols-3 gap-2">
                  {[1.5, 2.0, 4.0].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChange({ ...settings, halfMinutesReal: m })}
                      className={`py-2 px-3 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        settings.halfMinutesReal === m
                          ? 'bg-lime-500 text-slate-950 border-lime-400'
                          : 'bg-[#0b111c] text-slate-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-300 mb-1.5">Iluminación del estadio</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'night', label: 'Noche' },
                      { id: 'sunset', label: 'Atardecer' },
                      { id: 'day', label: 'Día' },
                    ] as Array<{ id: LightingPreset; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChange({ ...settings, lightingPreset: opt.id })}
                      className={`py-2 px-3 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        settings.lightingPreset === opt.id
                          ? 'bg-[#2ef296] text-[#041016] border-[#2ef296]'
                          : 'bg-[#0b111c] text-slate-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-300 mb-1.5">Celebración de gol</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'arms_crossed', label: 'Brazos' },
                      { id: 'binoculars', label: 'Prismáticos' },
                      { id: 'mask', label: 'Máscara' },
                    ] as Array<{ id: CelebrationStyle; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChange({ ...settings, celebrationStyle: opt.id })}
                      className={`py-2 px-2 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        settings.celebrationStyle === opt.id
                          ? 'bg-[#f5c542] text-[#171207] border-[#f5c542]'
                          : 'bg-[#0b111c] text-slate-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                {settings.muted ? (
                  <VolumeX className="w-4 h-4 text-rose-400" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4 text-lime-400" aria-hidden="true" />
                )}
                <h2 className="font-display text-xl font-bold text-white">Audio Procedural</h2>
              </div>
              <button
                type="button"
                onClick={() => onChange({ ...settings, muted: !settings.muted })}
                className="text-xs px-2.5 py-1 rounded border border-white/15 bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
              >
                {settings.muted ? 'Activar sonido' : 'Silenciar todo'}
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="set-crowd-vol" className="text-slate-300">Volumen de cánticos y estadio</label>
                  <span className="font-mono-num text-lime-400">{Math.round(settings.crowdVolume * 100)}%</span>
                </div>
                <input
                  id="set-crowd-vol"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.crowdVolume}
                  onChange={(e) => onChange({ ...settings, crowdVolume: Number(e.target.value) })}
                  className="w-full fc-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="set-sfx-vol" className="text-slate-300">Efectos (golpeo, silbato, poste)</label>
                  <span className="font-mono-num text-lime-400">{Math.round(settings.sfxVolume * 100)}%</span>
                </div>
                <input
                  id="set-sfx-vol"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.sfxVolume}
                  onChange={(e) => onChange({ ...settings, sfxVolume: Number(e.target.value) })}
                  className="w-full fc-slider"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Controls Guide */}
        <section className="lg:col-span-6 panel-fc-strong rounded-lg p-5">
          <h2 className="font-display text-xl font-bold text-white mb-3">Guía de Controles</h2>
          <table className="w-full text-left text-xs md:text-sm border-collapse">
            <thead className="text-slate-400 border-b border-white/10">
              <tr>
                <th className="py-2 pr-3">Acción</th>
                <th className="py-2 px-3">Teclado</th>
                <th className="py-2 pl-3">Mando</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {KEY_ROWS.map((row) => (
                <tr key={row.action}>
                  <td className="py-2.5 pr-3 text-slate-200">{row.action}</td>
                  <td className="py-2.5 px-3 font-mono-num text-lime-400 text-xs">{row.keys}</td>
                  <td className="py-2.5 pl-3 text-slate-400 text-xs">{row.pad}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-5 pt-4 border-t border-white/10 text-xs text-slate-400 leading-relaxed">
            Consejo táctico: pulsa <span className="text-[#2ef296] font-semibold">Z</span> para combinar rápido al
            pie y mantén pulsado <span className="text-[#f5c542] font-semibold">Espacio</span> mientras orientas con{' '}
            <span className="text-slate-200 font-semibold">W/S</span> para cargar un disparo con efecto Magnus al palo
            largo. En los tiros de esquina, apunta con <span className="text-slate-200 font-semibold">A/D</span> y
            decide entre pase corto (<span className="text-[#2ef296] font-semibold">Z</span>), centro bombeado (
            <span className="text-cyan-300 font-semibold">E</span>) o disparo cerrado al primer palo (
            <span className="text-[#f5c542] font-semibold">Espacio</span>).
          </div>
        </section>
      </div>
    </div>
  );
};
