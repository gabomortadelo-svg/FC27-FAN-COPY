import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MatchEngine, type MatchStartPayload } from './game/match_physics_ai';
import {
  advanceCupRound,
  applyFixtureResult,
  buyPlayerFromMarket,
  createInitialStandings,
  evaluateSquad,
  generateCupBracket,
  generateLeagueSchedule,
  recordCupMatchResult,
  sellPlayerToMarket,
  simulateMatchday,
  sortStandings,
} from './game/rules';
import {
  PITCH,
  type CupMatch,
  type EngineSettings,
  type Fixture,
  type GameShellState,
  type HudSnapshot,
  type MatchSummary,
  type MenuScreen,
  type PersistentSave,
  type RadarEntity,
  type TacticsConfig,
} from './game/types';
import {
  CLUBS,
  INITIAL_MARKET,
  INITIAL_SETTINGS,
  INITIAL_SQUAD,
  INITIAL_TACTICS,
  REWARDS_CATALOG,
  USER_CLUB_ID,
  buildClubRoster,
} from './game/ui_data';
import { CareerScreen } from './ui/CareerScreen';
import { Fc27Emblem } from './ui/ClubCrest';
import { CupScreen } from './ui/CupScreen';
import { HubScreen } from './ui/HubScreen';
import { HudOverlay } from './ui/HudOverlay';
import { PlayersScreen } from './ui/PlayersScreen';
import { RewardsScreen } from './ui/RewardsScreen';
import { SettingsScreen } from './ui/SettingsScreen';
import { SplashScreen } from './ui/SplashScreen';
import { TacticsScreen } from './ui/TacticsScreen';
import { TeamScreen } from './ui/TeamScreen';

const SAVE_KEY = 'fc27_monumental_save_v1';

function createDefaultSave(): PersistentSave {
  return {
    coins: 2500,
    clubLevel: 4,
    clubXp: 340,
    budgetM: 95.0,
    squad: INITIAL_SQUAD,
    market: INITIAL_MARKET,
    tactics: INITIAL_TACTICS,
    settings: INITIAL_SETTINGS,
    matchday: 1,
    standings: createInitialStandings(CLUBS),
    fixtures: generateLeagueSchedule(CLUBS),
    cup: generateCupBracket(CLUBS, USER_CLUB_ID),
    cupRound: 0,
    selectedOpponentId: CLUBS[1].id,
    claimedRewardIds: [],
    matchesPlayed: 0,
    goalsScoredTotal: 0,
    winsTotal: 0,
  };
}

function loadSave(): PersistentSave {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<PersistentSave>;
    const def = createDefaultSave();
    return {
      ...def,
      ...parsed,
      settings: { ...def.settings, ...(parsed.settings ?? {}) },
      tactics: { ...def.tactics, ...(parsed.tactics ?? {}) },
      claimedRewardIds: Array.isArray(parsed.claimedRewardIds) ? parsed.claimedRewardIds : [],
      matchesPlayed: typeof parsed.matchesPlayed === 'number' ? parsed.matchesPlayed : 0,
      goalsScoredTotal: typeof parsed.goalsScoredTotal === 'number' ? parsed.goalsScoredTotal : 0,
      winsTotal: typeof parsed.winsTotal === 'number' ? parsed.winsTotal : 0,
    };
  } catch {
    return createDefaultSave();
  }
}

const INITIAL_HUD: HudSnapshot = {
  homeGoals: 0,
  awayGoals: 0,
  homeShort: 'SOL',
  awayShort: 'IBE',
  homeName: CLUBS[0].name,
  awayName: CLUBS[1].name,
  homeColor: CLUBS[0].primaryColor,
  awayColor: CLUBS[1].primaryColor,
  minute: 0,
  second: 0,
  half: 1,
  activePlayerName: 'Romero',
  activePlayerNumber: 9,
  activePlayerPos: 'DC',
  activeStamina: 1,
  chargeRatio: 0,
  chargeType: 'none',
  screenPlayerX: 0,
  screenPlayerY: 0,
  screenPlayerVisible: false,
  possessionHomePct: 50,
  homeShots: 0,
  awayShots: 0,
  introActive: false,
  introStage: 'none',
  introFormationLabel: '4-3-3 vs 4-3-3',
  introHomeLineup: [],
  introAwayLineup: [],
  goalBanner: null,
  statusBanner: null,
};

const NAV_TABS: Array<{ id: MenuScreen; label: string }> = [
  { id: 'hub', label: 'Hub' },
  { id: 'team', label: 'Equipo' },
  { id: 'players', label: 'Jugadores' },
  { id: 'tactics', label: 'Táctica' },
  { id: 'career', label: 'Carrera' },
  { id: 'cup', label: 'Copa' },
  { id: 'rewards', label: 'Recompensas' },
  { id: 'settings', label: 'Ajustes' },
];

export default function App() {
  const [save, setSave] = useState<PersistentSave>(loadSave);
  const [shellState, setShellState] = useState<GameShellState>('splash');
  const [screen, setScreen] = useState<MenuScreen>('hub');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [summary, setSummary] = useState<MatchSummary | null>(null);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MatchEngine | null>(null);
  const lastPayloadRef = useRef<MatchStartPayload | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  const shellRef = useRef(shellState);
  shellRef.current = shellState;
  const hudRef = useRef(hud);
  hudRef.current = hud;

  const clubsById = useMemo(() => new Map(CLUBS.map((c) => [c.id, c])), []);
  const homeClub = clubsById.get(USER_CLUB_ID) ?? CLUBS[0];
  const awayClub = clubsById.get(save.selectedOpponentId) ?? CLUBS[1];
  const opponents = useMemo(() => CLUBS.filter((c) => c.id !== USER_CLUB_ID), []);
  const squadEval = useMemo(() => evaluateSquad(save.squad, save.tactics), [save.squad, save.tactics]);

  const userStandingIdx = save.standings.findIndex((r) => r.clubId === USER_CLUB_ID);
  const userStanding = save.standings[userStandingIdx];

  // Persist save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {
      // Ignore quota errors
    }
  }, [save]);

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = shellState;
  }, [shellState]);

  const buildHomeRoster = useCallback((s: PersistentSave) => {
    const byId = new Map(s.squad.map((p) => [p.id, p]));
    return s.tactics.lineupIds.map((id, idx) => byId.get(id) ?? s.squad[idx]);
  }, []);

  const launchMatch = useCallback(
    (
      opponentId: string,
      context: 'quick' | 'career' | 'cup',
      extra?: { fixtureId?: string; cupMatchId?: string },
    ) => {
      const s = saveRef.current;
      const opp = clubsById.get(opponentId) ?? CLUBS[1];
      const payload: MatchStartPayload = {
        homeClub: clubsById.get(USER_CLUB_ID) ?? CLUBS[0],
        awayClub: opp,
        homeRoster: buildHomeRoster(s),
        awayRoster: buildClubRoster(opp),
        tactics: s.tactics,
        context,
        contextFixtureId: extra?.fixtureId,
        contextCupMatchId: extra?.cupMatchId,
      };
      lastPayloadRef.current = payload;
      setSummary(null);
      setHud({
        ...INITIAL_HUD,
        homeShort: payload.homeClub.shortName,
        awayShort: opp.shortName,
        homeColor: payload.homeClub.primaryColor,
        awayColor: opp.primaryColor,
      });
      document.body.dataset.state = 'playing';
      setShellState('playing');
      (document.activeElement as HTMLElement | null)?.blur?.();
      engineRef.current?.startMatch(payload);
    },
    [buildHomeRoster, clubsById],
  );

  // Mount Three.js MatchEngine once for the lifetime of the app
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const s = saveRef.current;
    const initialOpp = clubsById.get(s.selectedOpponentId) ?? CLUBS[1];
    const initialPayload: MatchStartPayload = {
      homeClub: clubsById.get(USER_CLUB_ID) ?? CLUBS[0],
      awayClub: initialOpp,
      homeRoster: buildHomeRoster(s),
      awayRoster: buildClubRoster(initialOpp),
      tactics: s.tactics,
      context: 'quick',
    };
    lastPayloadRef.current = initialPayload;

    const engine = new MatchEngine(mount, s.settings, initialPayload);
    engineRef.current = engine;

    const unsubHud = engine.bus.on('hud_update', (snap) => {
      setHud(snap);
    });

    const unsubHalftime = engine.bus.on('halftime', () => {
      setShellState('halftime');
    });

    const unsubEnd = engine.bus.on('match_end', (res) => {
      setSummary(res);
      setShellState('gameover');
      setSave((prev) => {
        const nextXp = prev.clubXp + res.xpEarned;
        const nextLevel = 1 + Math.floor(nextXp / 1000);
        let nextFixtures = prev.fixtures;
        let nextStandings = prev.standings;
        let nextMatchday = prev.matchday;
        let nextCup = prev.cup;

        if (res.context === 'career' && res.contextFixtureId) {
          const fx = prev.fixtures.find((f) => f.id === res.contextFixtureId);
          if (fx && !fx.played) {
            const isUserHome = fx.homeId === USER_CLUB_ID;
            const hg = isUserHome ? res.homeGoals : res.awayGoals;
            const ag = isUserHome ? res.awayGoals : res.homeGoals;
            nextFixtures = prev.fixtures.map((f) =>
              f.id === fx.id ? { ...f, played: true, homeGoals: hg, awayGoals: ag } : f,
            );
            nextStandings = applyFixtureResult(prev.standings, fx, hg, ag);
            const ev = evaluateSquad(prev.squad, prev.tactics);
            const sim = simulateMatchday(fx.matchday, nextFixtures, nextStandings, clubsById, USER_CLUB_ID, ev.ovr);
            nextFixtures = sim.fixtures;
            nextStandings = sim.standings;
            nextMatchday = sim.nextMatchday;
          }
        } else if (res.context === 'cup' && res.contextCupMatchId) {
          const cm = prev.cup.find((m) => m.id === res.contextCupMatchId);
          if (cm && !cm.winnerId) {
            const isUserHome = cm.homeId === USER_CLUB_ID;
            const hg = isUserHome ? res.homeGoals : res.awayGoals;
            const ag = isUserHome ? res.awayGoals : res.homeGoals;
            nextCup = recordCupMatchResult(prev.cup, cm.id, hg, ag);
          }
        }

        return {
          ...prev,
          coins: prev.coins + res.coinsEarned,
          clubXp: nextXp,
          clubLevel: nextLevel,
          matchesPlayed: prev.matchesPlayed + 1,
          goalsScoredTotal: prev.goalsScoredTotal + res.homeGoals,
          winsTotal: prev.winsTotal + (res.homeGoals > res.awayGoals ? 1 : 0),
          fixtures: nextFixtures,
          standings: nextStandings,
          matchday: nextMatchday,
          cup: nextCup,
        };
      });
    });

    // Direct 2D canvas draw for the 22-player radar minimap (zero React re-renders)
    engine.setRadarCallback((entities: RadarEntity[]) => {
      const canvas = radarCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Pitch markings
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.beginPath();
      ctx.moveTo(w / 2, 4);
      ctx.lineTo(w / 2, h - 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 16, 0, Math.PI * 2);
      ctx.stroke();

      const innerW = w - 8;
      const innerH = h - 8;
      const curSave = saveRef.current;
      const hc = clubsById.get(USER_CLUB_ID)?.primaryColor ?? '#e11d48';
      const ac = lastPayloadRef.current?.awayClub.primaryColor ?? clubsById.get(curSave.selectedOpponentId)?.primaryColor ?? '#1d4ed8';

      for (let i = 0; i < entities.length; i++) {
        const e = entities[i];
        const px = 4 + ((e.x + PITCH.HALF_L) / PITCH.LENGTH) * innerW;
        const py = 4 + ((e.z + PITCH.HALF_W) / PITCH.WIDTH) * innerH;
        ctx.beginPath();
        if (e.side === 'ball') {
          ctx.fillStyle = '#ffffff';
          ctx.arc(px, py, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = e.side === 'home' ? hc : ac;
          ctx.arc(px, py, e.active ? 4.2 : 3.2, 0, Math.PI * 2);
          ctx.fill();
          if (e.active) {
            ctx.strokeStyle = '#84cc16';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
      }
    });

    // Support ?autostart=1 and ?scene=corner|intro for deterministic entry
    const params = new URLSearchParams(window.location.search);
    const scene = params.get('scene');
    if (scene === 'corner') {
      document.body.dataset.state = 'playing';
      setShellState('playing');
      engine.startMatch(initialPayload, true);
      engine.triggerCornerKick('home', 1);
    } else if (scene === 'intro') {
      document.body.dataset.state = 'playing';
      setShellState('playing');
      engine.startMatch(initialPayload, false);
    } else if (params.get('autostart') === '1') {
      document.body.dataset.state = 'playing';
      setShellState('playing');
      engine.startMatch(initialPayload, true);
    }

    return () => {
      unsubHud();
      unsubHalftime();
      unsubEnd();
      engine.setRadarCallback(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, [buildHomeRoster, clubsById]);

  const handleTogglePause = useCallback(() => {
    setShellState((prev) => {
      const next = prev === 'playing' ? 'paused' : prev === 'paused' ? 'playing' : prev;
      engineRef.current?.setShellState(next);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setSave((prev) => {
      const nextSettings: EngineSettings = { ...prev.settings, muted: !prev.settings.muted };
      engineRef.current?.updateSettings(nextSettings);
      return { ...prev, settings: nextSettings };
    });
  }, []);

  const handleRestart = useCallback(() => {
    const payload = lastPayloadRef.current;
    if (!payload) return;
    setSummary(null);
    document.body.dataset.state = 'playing';
    setShellState('playing');
    engineRef.current?.startMatch(payload);
  }, []);

  const handleExitToHub = useCallback(() => {
    setSummary(null);
    setShellState('title');
    engineRef.current?.setShellState('title');
  }, []);

  const handleEnterMenu = useCallback(() => {
    setShellState('title');
    setScreen('hub');
    engineRef.current?.enterMenuMode();
  }, []);

  const handleSkipIntro = useCallback(() => {
    engineRef.current?.skipIntro();
  }, []);

  const handleResumeSecondHalf = useCallback(() => {
    document.body.dataset.state = 'playing';
    setShellState('playing');
    engineRef.current?.resumeSecondHalf();
  }, []);

  const handleClaimReward = useCallback((rewardId: string) => {
    const reward = REWARDS_CATALOG.find((r) => r.id === rewardId);
    if (!reward) return;
    setSave((prev) => {
      if (prev.claimedRewardIds.includes(rewardId)) return prev;
      const nextXp = prev.clubXp + reward.xp;
      const nextLevel = 1 + Math.floor(nextXp / 1000);
      return {
        ...prev,
        coins: prev.coins + reward.coins,
        clubXp: nextXp,
        clubLevel: nextLevel,
        budgetM: prev.budgetM + (reward.budgetM ?? 0),
        claimedRewardIds: [...prev.claimedRewardIds, rewardId],
      };
    });
  }, []);

  // Global keyboard shortcuts (any key on splash, Enter/Space on Hub title, P/Escape pause, M mute, R restart)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isInput = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';

      if (shellRef.current === 'splash') {
        e.preventDefault();
        const bootIntro = document.querySelector('[data-testid="fc27-boot-intro"]') as HTMLElement | null;
        if (bootIntro) {
          bootIntro.click();
        } else {
          handleEnterMenu();
        }
        return;
      }

      if (shellRef.current === 'title' && screen === 'hub' && !isInput && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        launchMatch(saveRef.current.selectedOpponentId, 'quick');
        return;
      }

      if ((e.code === 'KeyP' || e.code === 'Escape') && (shellRef.current === 'playing' || shellRef.current === 'paused')) {
        e.preventDefault();
        handleTogglePause();
      } else if (e.code === 'KeyM' && !isInput) {
        handleToggleMute();
      } else if (e.code === 'KeyR' && shellRef.current === 'playing') {
        handleRestart();
      } else if ((e.code === 'Enter' || e.code === 'Space') && shellRef.current === 'playing' && hudRef.current.introActive) {
        e.preventDefault();
        engineRef.current?.skipIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleEnterMenu, handleRestart, handleToggleMute, handleTogglePause, launchMatch, screen]);

  const handleChangeTactics = useCallback((next: TacticsConfig) => {
    setSave((prev) => ({ ...prev, tactics: next }));
    engineRef.current?.updateTactics(next);
  }, []);

  const handleChangeSettings = useCallback((next: EngineSettings) => {
    setSave((prev) => ({ ...prev, settings: next }));
    engineRef.current?.updateSettings(next);
  }, []);

  const handleSimulateMatchday = useCallback(() => {
    setSave((prev) => {
      const ev = evaluateSquad(prev.squad, prev.tactics);
      const res = simulateMatchday(prev.matchday, prev.fixtures, prev.standings, clubsById, USER_CLUB_ID, ev.ovr);
      return {
        ...prev,
        fixtures: res.fixtures,
        standings: res.standings,
        matchday: res.nextMatchday,
      };
    });
  }, [clubsById]);

  const handleBuyPlayer = useCallback((playerId: string) => {
    const res = buyPlayerFromMarket(saveRef.current.squad, saveRef.current.market, saveRef.current.budgetM, playerId);
    if (res.ok) {
      setSave((prev) => ({ ...prev, squad: res.squad, market: res.market, budgetM: res.budgetM }));
    }
    return { ok: res.ok, error: res.error };
  }, []);

  const handleSellPlayer = useCallback((playerId: string) => {
    const res = sellPlayerToMarket(
      saveRef.current.squad,
      saveRef.current.market,
      saveRef.current.tactics.lineupIds,
      saveRef.current.budgetM,
      playerId,
    );
    if (res.ok) {
      setSave((prev) => ({ ...prev, squad: res.squad, market: res.market, budgetM: res.budgetM }));
    }
    return { ok: res.ok, error: res.error };
  }, []);

  const handleSimulateCupRound = useCallback(() => {
    setSave((prev) => {
      if (prev.cupRound === 4) return prev;
      const ev = evaluateSquad(prev.squad, prev.tactics);
      const res = advanceCupRound(prev.cup, prev.cupRound, clubsById, USER_CLUB_ID, ev.ovr);
      return { ...prev, cup: res.cup, cupRound: res.nextRound };
    });
  }, [clubsById]);

  const handleResetCup = useCallback(() => {
    setSave((prev) => ({ ...prev, cup: generateCupBracket(CLUBS, USER_CLUB_ID), cupRound: 0 }));
  }, []);

  const handlePlayFixture = useCallback(
    (fx: Fixture) => {
      const oppId = fx.homeId === USER_CLUB_ID ? fx.awayId : fx.homeId;
      launchMatch(oppId, 'career', { fixtureId: fx.id });
    },
    [launchMatch],
  );

  const handlePlayCupMatch = useCallback(
    (m: CupMatch) => {
      if (!m.homeId || !m.awayId) return;
      const oppId = m.homeId === USER_CLUB_ID ? m.awayId : m.homeId;
      launchMatch(oppId, 'cup', { cupMatchId: m.id });
    },
    [launchMatch],
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#070b11]">
      {/* Isolated live 3D WebGL stadium viewport */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {/* Subtle bottom scrim while browsing menus for effortless contrast */}
      {shellState === 'title' && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-10 pointer-events-none"
          style={{
            background:
              screen === 'hub'
                ? 'linear-gradient(180deg, rgba(6,9,14,0.52) 0%, rgba(6,9,14,0.08) 38%, rgba(6,9,14,0.8) 100%)'
                : 'rgba(6,9,14,0.72)',
          }}
        />
      )}

      {/* Live 3D Juggling ("Cascaritas") Splash Screen */}
      {shellState === 'splash' && (
        <SplashScreen club={homeClub} onEnterMenu={handleEnterMenu} />
      )}

      {/* FC 27 Multi-Screen Menu Shell */}
      {shellState === 'title' && (
        <div className="relative z-20 flex flex-col w-full h-full">
          {/* Grand single-row game-shell navigation strip */}
          <div className="w-full max-w-[1580px] mx-auto px-4 md:px-10 pt-4 pb-3 flex items-center justify-between gap-3 sm:gap-6 shrink-0">
            <button
              type="button"
              onClick={() => setScreen('hub')}
              aria-label="FC 27 Inicio"
              className="cursor-pointer shrink-0 origin-left scale-90 sm:scale-115"
            >
              <Fc27Emblem />
            </button>

            <nav aria-label="Menú principal" className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto fc-scroll">
              {NAV_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={screen === tab.id ? 'page' : undefined}
                  onClick={() => setScreen(tab.id)}
                  className={`px-3 py-2 text-xs sm:px-4 sm:py-2.5 sm:text-sm font-extrabold uppercase tracking-wide rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    screen === tab.id
                      ? 'bg-[#2ef296] text-[#041016] shadow-[0_0_20px_rgba(46,242,150,0.35)]'
                      : 'text-slate-100 hover:text-white hover:bg-slate-800/80 bg-[#070b11]/75 border border-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            <div className="hidden md:flex items-center gap-4 text-sm font-bold text-slate-100 shrink-0 whitespace-nowrap text-broadcast-shadow">
              <span className="font-mono-num">
                <span className="text-[#f5c542] text-base font-black">{save.coins.toLocaleString('es-ES')}</span> FC
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-[#2ef296]">Nvl {save.clubLevel}</span>
            </div>
          </div>

          {/* Active Screen Body */}
          <main className="flex-1 min-h-0">
            {screen === 'hub' && (
              <HubScreen
                homeClub={homeClub}
                awayClub={awayClub}
                opponents={opponents}
                selectedOpponentId={save.selectedOpponentId}
                onSelectOpponent={(id) => {
                  setSave((prev) => ({ ...prev, selectedOpponentId: id }));
                  const opp = clubsById.get(id);
                  if (opp) {
                    engineRef.current?.stadium.setMatchBranding(homeClub.name, opp.name, homeClub.primaryColor, opp.primaryColor);
                  }
                }}
                onStartQuickMatch={() => launchMatch(save.selectedOpponentId, 'quick')}
                onNavigate={setScreen}
                squadOvr={squadEval.ovr}
                chemistry={squadEval.chemistry}
                matchday={save.matchday}
                leaguePosition={userStandingIdx >= 0 ? userStandingIdx + 1 : 1}
                leaguePoints={userStanding?.points ?? 0}
                budgetM={save.budgetM}
                clubLevel={save.clubLevel}
                clubXp={save.clubXp}
              />
            )}

            {screen === 'team' && (
              <div className="h-full overflow-y-auto fc-scroll">
                <TeamScreen
                  club={homeClub}
                  save={save}
                  chemistry={squadEval.chemistry}
                  teamOvr={squadEval.ovr}
                  onUpdateSettings={(patch) => handleChangeSettings({ ...save.settings, ...patch })}
                  onNavigatePlayers={() => setScreen('players')}
                  onNavigateTactics={() => setScreen('tactics')}
                />
              </div>
            )}

            {screen === 'players' && (
              <div className="h-full overflow-hidden">
                <PlayersScreen
                  squad={save.squad}
                  market={save.market}
                  budgetM={save.budgetM}
                  homeClub={homeClub}
                  onBuyPlayer={handleBuyPlayer}
                  onOpenTactics={() => setScreen('tactics')}
                />
              </div>
            )}

            {screen === 'rewards' && (
              <div className="h-full overflow-y-auto fc-scroll">
                <RewardsScreen
                  claimedRewardIds={save.claimedRewardIds}
                  coins={save.coins}
                  clubLevel={save.clubLevel}
                  clubXp={save.clubXp}
                  budgetM={save.budgetM}
                  onClaimReward={handleClaimReward}
                />
              </div>
            )}

            {screen === 'tactics' && (
              <TacticsScreen
                squad={save.squad}
                tactics={save.tactics}
                onChangeTactics={handleChangeTactics}
              />
            )}

            {screen === 'career' && (
              <CareerScreen
                matchday={save.matchday}
                standings={sortStandings(save.standings, clubsById)}
                fixtures={save.fixtures}
                budgetM={save.budgetM}
                squad={save.squad}
                market={save.market}
                lineupIds={save.tactics.lineupIds}
                onSimulateMatchday={handleSimulateMatchday}
                onPlayNextFixture={handlePlayFixture}
                onBuyPlayer={handleBuyPlayer}
                onSellPlayer={handleSellPlayer}
              />
            )}

            {screen === 'cup' && (
              <CupScreen
                cup={save.cup}
                cupRound={save.cupRound}
                onSimulateRound={handleSimulateCupRound}
                onPlayCupMatch={handlePlayCupMatch}
                onResetCup={handleResetCup}
              />
            )}

            {screen === 'settings' && (
              <SettingsScreen settings={save.settings} onChange={handleChangeSettings} />
            )}
          </main>
        </div>
      )}

      {/* Live Match Broadcast HUD & Modals */}
      {shellState !== 'title' && shellState !== 'splash' && (
        <HudOverlay
          shellState={shellState}
          hud={hud}
          summary={summary}
          muted={save.settings.muted}
          radarCanvasRef={radarCanvasRef}
          onTogglePause={handleTogglePause}
          onToggleMute={handleToggleMute}
          onRestart={handleRestart}
          onExitToHub={handleExitToHub}
          onSkipIntro={handleSkipIntro}
          onResumeSecondHalf={handleResumeSecondHalf}
          onTouchAction={(action) => engineRef.current?.triggerAction(action)}
        />
      )}
    </div>
  );
}
