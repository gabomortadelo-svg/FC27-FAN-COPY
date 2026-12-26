export type GameShellState = 'splash' | 'title' | 'playing' | 'paused' | 'halftime' | 'gameover';

export type MenuScreen =
  | 'hub'
  | 'team'
  | 'players'
  | 'tactics'
  | 'career'
  | 'cup'
  | 'rewards'
  | 'settings';

export type FormationId = '4-3-3' | '4-2-3-1' | '3-5-2';

export type BuildupStyle = 'posesion' | 'equilibrado' | 'contraataque';

export type CameraMode = 'tv' | 'coop' | 'pro';

export type ShadowQuality = 'low' | 'medium' | 'high';

export type LightingPreset = 'night' | 'sunset' | 'day';

export type CelebrationStyle = 'auto' | 'arms_crossed' | 'binoculars' | 'mask';

export type PlayerAnimState =
  | 'idle'
  | 'jog'
  | 'sprint'
  | 'jockey'
  | 'tackle'
  | 'kick'
  | 'juggle'
  | 'ref_pickup'
  | 'ref_place'
  | 'ref_signal'
  | 'corner_ready'
  | 'miss_reaction'
  | 'celebrate_arms'
  | 'celebrate_binoculars'
  | 'celebrate_mask'
  | 'celebrate'
  | 'gk_dive';

export type TeamSide = 'home' | 'away';

export type PositionCode =
  | 'POR'
  | 'DFC'
  | 'LD'
  | 'LI'
  | 'MCD'
  | 'MC'
  | 'MCO'
  | 'MD'
  | 'MI'
  | 'ED'
  | 'EI'
  | 'DC';

export interface PlayerStats {
  pac: number;
  sho: number;
  pas: number;
  dri: number;
  def: number;
  phy: number;
}

export interface PlayerProfile {
  id: string;
  name: string;
  shortName: string;
  number: number;
  position: PositionCode;
  nationality: string;
  age: number;
  ovr: number;
  valueM: number;
  skinTone: string;
  hairColor: string;
  height: number;
  cardTier?: 'gold' | 'special' | 'icon';
  stats: PlayerStats;
}

export interface FormationSlot {
  slotIndex: number;
  role: PositionCode;
  /** Normalized 0..1 across pitch length (0 = own goal line, 1 = opponent goal line) */
  nx: number;
  /** Normalized 0..1 across pitch width (0 = left touchline, 1 = right touchline) */
  nz: number;
}

export interface TacticsConfig {
  formation: FormationId;
  depth: number; // 20..90
  width: number; // 25..85
  buildup: BuildupStyle;
  /** Ordered array of 11 player IDs matching formation slots */
  lineupIds: string[];
  /** Custom slot offsets from Drag & Drop (normalized -0.09..0.09) */
  customOffsets: Record<number, { dx: number; dz: number }>;
}

export interface ClubInfo {
  id: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  gkColor: string;
  attack: number;
  midfield: number;
  defense: number;
  ovr: number;
}

export interface StandingRow {
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
}

export interface Fixture {
  id: string;
  matchday: number;
  homeId: string;
  awayId: string;
  played: boolean;
  homeGoals: number;
  awayGoals: number;
}

export interface CupMatch {
  id: string;
  round: 0 | 1 | 2 | 3; // 0: R16, 1: QF, 2: SF, 3: Final
  index: number;
  homeId: string | null;
  awayId: string | null;
  homeGoals: number | null;
  awayGoals: number | null;
  winnerId: string | null;
}

export interface NewsItem {
  id: string;
  category: string;
  title: string;
  summary: string;
  dateLabel: string;
}

export interface RewardItem {
  id: string;
  title: string;
  description: string;
  category: 'Diaria' | 'Temporada' | 'Sobre';
  coins: number;
  xp: number;
  budgetM?: number;
  unlockPlayerId?: string;
}

export interface EngineSettings {
  shadowQuality: ShadowQuality;
  crowdDensity: number; // 0.25..1.0 (of 15,000)
  cameraMode: CameraMode;
  crowdVolume: number; // 0..1
  sfxVolume: number; // 0..1
  moisture: number; // 0..1 (wetness affects rolling friction & grass shader specular)
  halfMinutesReal: number; // 1.5, 2.5, 4.0
  muted: boolean;
  lightingPreset: LightingPreset;
  celebrationStyle: CelebrationStyle;
}

export interface MatchSummary {
  homeClub: ClubInfo;
  awayClub: ClubInfo;
  homeGoals: number;
  awayGoals: number;
  homeShots: number;
  awayShots: number;
  homePossession: number;
  awayPossession: number;
  coinsEarned: number;
  xpEarned: number;
  context: 'quick' | 'career' | 'cup';
  contextFixtureId?: string;
  contextCupMatchId?: string;
}

export interface HudSnapshot {
  homeGoals: number;
  awayGoals: number;
  homeShort: string;
  awayShort: string;
  homeName: string;
  awayName: string;
  homeColor: string;
  awayColor: string;
  minute: number;
  second: number;
  half: 1 | 2;
  activePlayerName: string;
  activePlayerNumber: number;
  activePlayerPos: PositionCode;
  activeStamina: number; // 0..1
  chargeRatio: number; // 0..1
  chargeType: 'none' | 'pass' | 'shoot' | 'through';
  screenPlayerX: number;
  screenPlayerY: number;
  screenPlayerVisible: boolean;
  possessionHomePct: number;
  homeShots: number;
  awayShots: number;
  introActive: boolean;
  introStage: 'ref_walk' | 'ref_pickup' | 'ref_place' | 'none';
  introFormationLabel: string;
  introHomeLineup: Array<{ num: number; name: string; pos: PositionCode }>;
  introAwayLineup: Array<{ num: number; name: string; pos: PositionCode }>;
  cornerActive?: boolean;
  cornerTeamSide?: TeamSide;
  cornerAimNorm?: number; // -1..1
  missReactionActive?: boolean;
  missPlayerName?: string;
  goalBanner: {
    scorer: string;
    teamName: string;
    side: TeamSide;
    minute: number;
    celebrationName: string;
  } | null;
  statusBanner: string | null;
}

export interface RadarEntity {
  x: number;
  z: number;
  side: TeamSide | 'ball';
  active?: boolean;
  hasBall?: boolean;
}

export interface PersistentSave {
  coins: number;
  clubLevel: number;
  clubXp: number;
  budgetM: number;
  squad: PlayerProfile[];
  market: PlayerProfile[];
  tactics: TacticsConfig;
  settings: EngineSettings;
  matchday: number;
  standings: StandingRow[];
  fixtures: Fixture[];
  cup: CupMatch[];
  cupRound: 0 | 1 | 2 | 3 | 4;
  selectedOpponentId: string;
  claimedRewardIds: string[];
  matchesPlayed: number;
  goalsScoredTotal: number;
  winsTotal: number;
}

/** Official FIFA pitch & ball dimensions in meters */
export const PITCH = {
  LENGTH: 105,
  WIDTH: 68,
  HALF_L: 52.5,
  HALF_W: 34,
  GOAL_WIDTH: 7.32,
  GOAL_HALF_W: 3.66,
  GOAL_HEIGHT: 2.44,
  GOAL_DEPTH: 2.5,
  PENALTY_AREA_L: 16.5,
  PENALTY_AREA_HALF_W: 20.16,
  GOAL_AREA_L: 5.5,
  GOAL_AREA_HALF_W: 9.16,
  PENALTY_SPOT_X: 41.5, // 11m from goal line
  CENTER_CIRCLE_R: 9.15,
  BALL_RADIUS: 0.22,
  BALL_MASS: 0.43,
  GRAVITY: 9.81,
} as const;

export const FORMATIONS: Record<FormationId, FormationSlot[]> = {
  '4-3-3': [
    { slotIndex: 0, role: 'POR', nx: 0.06, nz: 0.5 },
    { slotIndex: 1, role: 'LI', nx: 0.22, nz: 0.14 },
    { slotIndex: 2, role: 'DFC', nx: 0.18, nz: 0.37 },
    { slotIndex: 3, role: 'DFC', nx: 0.18, nz: 0.63 },
    { slotIndex: 4, role: 'LD', nx: 0.22, nz: 0.86 },
    { slotIndex: 5, role: 'MCD', nx: 0.34, nz: 0.5 },
    { slotIndex: 6, role: 'MC', nx: 0.44, nz: 0.28 },
    { slotIndex: 7, role: 'MC', nx: 0.44, nz: 0.72 },
    { slotIndex: 8, role: 'EI', nx: 0.62, nz: 0.16 },
    { slotIndex: 9, role: 'DC', nx: 0.68, nz: 0.5 },
    { slotIndex: 10, role: 'ED', nx: 0.62, nz: 0.84 },
  ],
  '4-2-3-1': [
    { slotIndex: 0, role: 'POR', nx: 0.06, nz: 0.5 },
    { slotIndex: 1, role: 'LI', nx: 0.21, nz: 0.14 },
    { slotIndex: 2, role: 'DFC', nx: 0.18, nz: 0.37 },
    { slotIndex: 3, role: 'DFC', nx: 0.18, nz: 0.63 },
    { slotIndex: 4, role: 'LD', nx: 0.21, nz: 0.86 },
    { slotIndex: 5, role: 'MCD', nx: 0.33, nz: 0.36 },
    { slotIndex: 6, role: 'MCD', nx: 0.33, nz: 0.64 },
    { slotIndex: 7, role: 'MI', nx: 0.5, nz: 0.16 },
    { slotIndex: 8, role: 'MCO', nx: 0.51, nz: 0.5 },
    { slotIndex: 9, role: 'MD', nx: 0.5, nz: 0.84 },
    { slotIndex: 10, role: 'DC', nx: 0.68, nz: 0.5 },
  ],
  '3-5-2': [
    { slotIndex: 0, role: 'POR', nx: 0.06, nz: 0.5 },
    { slotIndex: 1, role: 'DFC', nx: 0.19, nz: 0.24 },
    { slotIndex: 2, role: 'DFC', nx: 0.17, nz: 0.5 },
    { slotIndex: 3, role: 'DFC', nx: 0.19, nz: 0.76 },
    { slotIndex: 4, role: 'MCD', nx: 0.34, nz: 0.5 },
    { slotIndex: 5, role: 'MI', nx: 0.42, nz: 0.11 },
    { slotIndex: 6, role: 'MC', nx: 0.45, nz: 0.33 },
    { slotIndex: 7, role: 'MC', nx: 0.45, nz: 0.67 },
    { slotIndex: 8, role: 'MD', nx: 0.42, nz: 0.89 },
    { slotIndex: 9, role: 'DC', nx: 0.66, nz: 0.36 },
    { slotIndex: 10, role: 'DC', nx: 0.66, nz: 0.64 },
  ],
};
