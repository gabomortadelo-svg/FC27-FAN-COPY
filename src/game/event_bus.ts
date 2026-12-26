import type { EngineSettings, HudSnapshot, MatchSummary, TeamSide } from './types';

export interface GameEvents {
  kick: { power: number; isPass: boolean; isSpin: boolean };
  post_hit: { speed: number };
  net_hit: { speed: number; side: TeamSide };
  whistle: { kind: 'kickoff' | 'halftime' | 'fulltime' | 'foul' };
  tackle: { hit: boolean };
  gk_save: { speed: number };
  miss_gasp: { closeness: number };
  crowd_excitement: { level: number }; // 0..1
  goal: { side: TeamSide; scorer: string; teamName: string; minute: number };
  hud_update: HudSnapshot;
  halftime: undefined;
  match_end: MatchSummary;
  settings_changed: EngineSettings;
}

type Listener<T> = (payload: T) => void;

/** Typed Observer pattern event bus with zero per-emit allocations */
export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Listener<never>>>();

  on<K extends keyof GameEvents>(event: K, fn: Listener<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<never>);
    return () => this.off(event, fn);
  }

  off<K extends keyof GameEvents>(event: K, fn: Listener<GameEvents[K]>): void {
    const set = this.listeners.get(event);
    if (set) {
      set.delete(fn as Listener<never>);
    }
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    set.forEach((fn) => {
      (fn as Listener<GameEvents[K]>)(payload);
    });
  }

  clear(): void {
    this.listeners.clear();
  }
}
