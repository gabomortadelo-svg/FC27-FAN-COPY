import type { EventBus } from './event_bus';
import type { EngineSettings } from './types';

/**
 * Procedural Web Audio API synthesizer with zero external audio files.
 * Synthesizes ball kicks, passes, referee whistles, goalpost metallic clangs,
 * net swishes, sliding tackles, and a continuous crowd bed scaled by excitement.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private settings: EngineSettings;
  private targetExcitement = 0.2;
  private unsubs: Array<() => void> = [];

  constructor(private bus: EventBus, initialSettings: EngineSettings) {
    this.settings = { ...initialSettings };
    this.unsubs.push(
      bus.on('kick', (e) => this.playKick(e.power, e.isPass)),
      bus.on('post_hit', (e) => this.playPostHit(e.speed)),
      bus.on('net_hit', (e) => this.playNetSwish(e.speed)),
      bus.on('whistle', (e) => this.playWhistle(e.kind)),
      bus.on('tackle', (e) => this.playTackle(e.hit)),
      bus.on('gk_save', (e) => this.playGkSave(e.speed)),
      bus.on('miss_gasp', (e) => this.playMissGasp(e.closeness)),
      bus.on('goal', () => this.playGoalRoar()),
      bus.on('crowd_excitement', (e) => {
        this.targetExcitement = Math.max(0.15, Math.min(1, e.level));
        this.updateCrowd();
      }),
      bus.on('settings_changed', (s) => {
        this.settings = { ...s };
        this.updateGains();
      }),
    );
  }

  /** Lazily unlocks AudioContext on the first user gesture */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.settings.muted ? 0 : 1;
      master.connect(ctx.destination);
      this.masterGain = master;

      // 2-second reusable white noise buffer
      const length = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Continuous stadium crowd roar (bandpass-filtered looped noise)
      const crowdSrc = ctx.createBufferSource();
      crowdSrc.buffer = buf;
      crowdSrc.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.65;

      const gain = ctx.createGain();
      gain.gain.value = this.settings.crowdVolume * 0.08;

      crowdSrc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      crowdSrc.start();

      this.crowdFilter = filter;
      this.crowdGain = gain;
    } catch {
      this.ctx = null;
    }
  }

  setPaused(paused: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const val = paused || this.settings.muted ? 0 : 1;
    this.masterGain.gain.setTargetAtTime(val, now, 0.05);
  }

  private updateGains(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, now, 0.04);
    this.updateCrowd();
  }

  private updateCrowd(): void {
    if (!this.ctx || !this.crowdGain || !this.crowdFilter) return;
    const now = this.ctx.currentTime;
    const vol = this.settings.crowdVolume * (0.045 + this.targetExcitement * 0.22);
    const freq = 420 + this.targetExcitement * 680;
    this.crowdGain.gain.setTargetAtTime(vol, now, 0.35);
    this.crowdFilter.frequency.setTargetAtTime(freq, now, 0.35);
  }

  private playKick(power: number, isPass: boolean): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const p = Math.max(0.25, Math.min(1, power));
    const jitter = 0.92 + Math.random() * 0.16;

    // Leather thump (pitch-dropping sine)
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const startFreq = (isPass ? 135 : 165) * jitter;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);

    const g = this.ctx.createGain();
    const peak = this.settings.sfxVolume * (isPass ? 0.28 : 0.45) * p;
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);

    // Crisp boot slap (short bandpass noise)
    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = isPass ? 1100 : 1450;
      f.Q.value = 1.2;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(peak * 0.45, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      n.connect(f);
      f.connect(ng);
      ng.connect(this.masterGain);
      n.start(now);
      n.stop(now + 0.06);
    }
  }

  private playPostHit(speed: number): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const intensity = Math.max(0.25, Math.min(1, speed / 22));
    const freqs = [310, 628, 945];
    freqs.forEach((hz, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime((this.settings.sfxVolume * 0.22 * intensity) / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35 - idx * 0.06);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  private playNetSwish(speed: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const intensity = Math.max(0.2, Math.min(1, speed / 20));
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.settings.sfxVolume * 0.16 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(now);
    n.stop(now + 0.25);
  }

  private playTackle(hit: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = hit ? 1400 : 850;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.settings.sfxVolume * (hit ? 0.22 : 0.12), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(now);
    n.stop(now + 0.24);
  }

  private playWhistle(kind: 'kickoff' | 'halftime' | 'fulltime' | 'foul'): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const pattern =
      kind === 'fulltime'
        ? [
            { t: 0, d: 0.16 },
            { t: 0.22, d: 0.16 },
            { t: 0.44, d: 0.48 },
          ]
        : kind === 'halftime'
          ? [
              { t: 0, d: 0.18 },
              { t: 0.25, d: 0.36 },
            ]
          : [{ t: 0, d: kind === 'foul' ? 0.32 : 0.24 }];

    for (const seg of pattern) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2780, now + seg.t);

      // Pea-whistle trill LFO
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 34;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      const g = this.ctx.createGain();
      const peak = this.settings.sfxVolume * 0.16;
      g.gain.setValueAtTime(0.001, now + seg.t);
      g.gain.linearRampToValueAtTime(peak, now + seg.t + 0.02);
      g.gain.setValueAtTime(peak, now + seg.t + seg.d - 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + seg.t + seg.d);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + seg.t);
      lfo.start(now + seg.t);
      osc.stop(now + seg.t + seg.d + 0.02);
      lfo.stop(now + seg.t + seg.d + 0.02);
    }
  }

  private playGkSave(speed: number): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const intensity = Math.max(0.3, Math.min(1, speed / 22));
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.settings.sfxVolume * 0.42 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);

    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1850;
      f.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(this.settings.sfxVolume * 0.28 * intensity, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      n.connect(f);
      f.connect(ng);
      ng.connect(this.masterGain);
      n.start(now);
      n.stop(now + 0.09);
    }
  }

  private playMissGasp(closeness: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const level = Math.max(0.35, Math.min(1, closeness));
    // Synthesize sweeping crowd "Ooooh!" sigh using bandpass-filtered noise + formant drop
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3.2;
    f.frequency.setValueAtTime(760, now);
    f.frequency.exponentialRampToValueAtTime(430, now + 0.72);
    f.frequency.exponentialRampToValueAtTime(320, now + 1.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(this.settings.crowdVolume * 0.22 * level, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(now);
    n.stop(now + 1.3);
  }

  private playGoalRoar(): void {
    this.targetExcitement = 1.0;
    this.updateCrowd();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    // Brief triumphant stadium brass triad swell
    const notes = [261.63, 329.63, 392.0];
    notes.forEach((hz) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, now);
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(this.settings.sfxVolume * 0.045, now + 0.15);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 1.45);
    });
  }

  dispose(): void {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
