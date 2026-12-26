import type {
  ClubInfo,
  EngineSettings,
  NewsItem,
  PlayerProfile,
  TacticsConfig,
} from './types';

export const USER_CLUB_ID = 'atletico-sol';

export const CLUBS: ClubInfo[] = [
  { id: 'atletico-sol', name: 'Atlético del Sol', shortName: 'SOL', primaryColor: '#e11d48', secondaryColor: '#f8fafc', gkColor: '#f59e0b', attack: 85, midfield: 84, defense: 83, ovr: 84 },
  { id: 'real-iberia', name: 'Real Iberia CF', shortName: 'IBE', primaryColor: '#f8fafc', secondaryColor: '#1d4ed8', gkColor: '#10b981', attack: 86, midfield: 85, defense: 84, ovr: 85 },
  { id: 'fc-mediterraneo', name: 'FC Mediterráneo', shortName: 'MED', primaryColor: '#1d4ed8', secondaryColor: '#be123c', gkColor: '#eab308', attack: 86, midfield: 86, defense: 82, ovr: 85 },
  { id: 'valle-verde', name: 'Deportivo Valle Verde', shortName: 'VAL', primaryColor: '#15803d', secondaryColor: '#f8fafc', gkColor: '#0ea5e9', attack: 81, midfield: 81, defense: 80, ovr: 81 },
  { id: 'sevillana-fc', name: 'Unión Sevillana', shortName: 'SEV', primaryColor: '#f1f5f9', secondaryColor: '#dc2626', gkColor: '#7c3aed', attack: 80, midfield: 81, defense: 81, ovr: 81 },
  { id: 'norte-athletic', name: 'Norte Athletic', shortName: 'NOR', primaryColor: '#b91c1c', secondaryColor: '#111827', gkColor: '#14b8a6', attack: 82, midfield: 80, defense: 81, ovr: 81 },
  { id: 'san-marcos', name: 'Real San Marcos', shortName: 'MAR', primaryColor: '#0284c7', secondaryColor: '#f8fafc', gkColor: '#f97316', attack: 81, midfield: 82, defense: 80, ovr: 81 },
  { id: 'costa-dorada', name: 'Costa Dorada CF', shortName: 'COS', primaryColor: '#eab308', secondaryColor: '#1e3a8a', gkColor: '#ec4899', attack: 80, midfield: 79, defense: 79, ovr: 79 },
  { id: 'castilla-unida', name: 'Castilla Unida', shortName: 'CAS', primaryColor: '#6d28d9', secondaryColor: '#f8fafc', gkColor: '#22c55e', attack: 78, midfield: 79, defense: 78, ovr: 78 },
  { id: 'galicia-azul', name: 'Galicia Azul RC', shortName: 'GAL', primaryColor: '#38bdf8', secondaryColor: '#f8fafc', gkColor: '#ef4444', attack: 79, midfield: 78, defense: 77, ovr: 78 },
  { id: 'sierra-negra', name: 'Sierra Negra FC', shortName: 'SIE', primaryColor: '#18181b', secondaryColor: '#f59e0b', gkColor: '#3b82f6', attack: 78, midfield: 77, defense: 78, ovr: 78 },
  { id: 'puerto-nuevo', name: 'CD Puerto Nuevo', shortName: 'PUE', primaryColor: '#0f766e', secondaryColor: '#f8fafc', gkColor: '#facc15', attack: 77, midfield: 77, defense: 77, ovr: 77 },
  { id: 'levante-sur', name: 'Levante Sur UD', shortName: 'LEV', primaryColor: '#9f1239', secondaryColor: '#1e40af', gkColor: '#84cc16', attack: 77, midfield: 76, defense: 76, ovr: 76 },
  { id: 'alhambra-cf', name: 'Alhambra CF', shortName: 'ALH', primaryColor: '#dc2626', secondaryColor: '#f8fafc', gkColor: '#06b6d4', attack: 76, midfield: 76, defense: 76, ovr: 76 },
  { id: 'pirineo-club', name: 'Pirineo Sporting', shortName: 'PIR', primaryColor: '#ea580c', secondaryColor: '#0f172a', gkColor: '#a855f7', attack: 76, midfield: 75, defense: 76, ovr: 76 },
  { id: 'islas-bravas', name: 'UD Islas Bravas', shortName: 'ISL', primaryColor: '#facc15', secondaryColor: '#0284c7', gkColor: '#16a34a', attack: 75, midfield: 76, defense: 75, ovr: 75 },
  { id: 'ebro-metro', name: 'Ebro Metropolitano', shortName: 'EBR', primaryColor: '#2563eb', secondaryColor: '#e2e8f0', gkColor: '#f97316', attack: 75, midfield: 75, defense: 75, ovr: 75 },
  { id: 'astur-real', name: 'Astur Real', shortName: 'AST', primaryColor: '#0369a1', secondaryColor: '#f8fafc', gkColor: '#eab308', attack: 74, midfield: 75, defense: 74, ovr: 74 },
  { id: 'meseta-fc', name: 'Meseta Central FC', shortName: 'MES', primaryColor: '#4d7c0f', secondaryColor: '#f8fafc', gkColor: '#e11d48', attack: 74, midfield: 74, defense: 75, ovr: 74 },
  { id: 'bahia-blanca', name: 'Bahía Blanca AD', shortName: 'BAH', primaryColor: '#334155', secondaryColor: '#38bdf8', gkColor: '#f59e0b', attack: 73, midfield: 74, defense: 74, ovr: 74 },
];

export const INITIAL_SQUAD: PlayerProfile[] = [
  { id: 'p-1', name: 'Mateo Herrera', shortName: 'Herrera', number: 1, position: 'POR', nationality: 'ESP', age: 27, ovr: 86, valueM: 42, skinTone: '#e8be9e', hairColor: '#241914', height: 1.9, stats: { pac: 52, sho: 44, pas: 80, dri: 68, def: 88, phy: 85 } },
  { id: 'p-2', name: 'Lucas Morales', shortName: 'Morales', number: 3, position: 'LI', nationality: 'ARG', age: 24, ovr: 83, valueM: 36, skinTone: '#d9a47f', hairColor: '#1a1412', height: 1.79, stats: { pac: 87, sho: 67, pas: 79, dri: 81, def: 80, phy: 78 } },
  { id: 'p-3', name: 'Diego Navarro', shortName: 'Navarro', number: 4, position: 'DFC', nationality: 'ESP', age: 26, ovr: 85, valueM: 48, skinTone: '#e4b592', hairColor: '#2e1f18', height: 1.88, stats: { pac: 78, sho: 55, pas: 77, dri: 72, def: 87, phy: 86 } },
  { id: 'p-4', name: 'Gabriel Silva', shortName: 'Silva', number: 5, position: 'DFC', nationality: 'BRA', age: 25, ovr: 84, valueM: 44, skinTone: '#8d583a', hairColor: '#111111', height: 1.86, stats: { pac: 81, sho: 58, pas: 75, dri: 71, def: 85, phy: 87 } },
  { id: 'p-5', name: 'Hugo Delgado', shortName: 'Delgado', number: 2, position: 'LD', nationality: 'ESP', age: 23, ovr: 82, valueM: 34, skinTone: '#ecc6a8', hairColor: '#3a271c', height: 1.78, stats: { pac: 88, sho: 65, pas: 78, dri: 80, def: 79, phy: 77 } },
  { id: 'p-6', name: 'Rodrigo Castro', shortName: 'Castro', number: 6, position: 'MCD', nationality: 'URU', age: 26, ovr: 86, valueM: 58, skinTone: '#d8a580', hairColor: '#181412', height: 1.85, stats: { pac: 76, sho: 75, pas: 87, dri: 82, def: 85, phy: 86 } },
  { id: 'p-7', name: 'Adrián Vega', shortName: 'Vega', number: 8, position: 'MC', nationality: 'ESP', age: 22, ovr: 85, valueM: 64, skinTone: '#f0cbb0', hairColor: '#402c1e', height: 1.77, stats: { pac: 82, sho: 77, pas: 88, dri: 89, def: 72, phy: 72 } },
  { id: 'p-8', name: 'Nicolás Paredes', shortName: 'Paredes', number: 14, position: 'MC', nationality: 'COL', age: 24, ovr: 83, valueM: 41, skinTone: '#a56e4c', hairColor: '#121010', height: 1.81, stats: { pac: 84, sho: 79, pas: 83, dri: 84, def: 76, phy: 81 } },
  { id: 'p-9', name: 'Thiago Mendoza', shortName: 'Mendoza', number: 11, position: 'EI', nationality: 'BRA', age: 21, ovr: 86, valueM: 76, skinTone: '#7d4a2d', hairColor: '#0e0e0e', height: 1.76, stats: { pac: 93, sho: 81, pas: 80, dri: 90, def: 42, phy: 70 } },
  { id: 'p-10', name: 'Julián Romero', shortName: 'Romero', number: 9, position: 'DC', nationality: 'ARG', age: 25, ovr: 87, valueM: 82, skinTone: '#e2b38f', hairColor: '#1d1612', height: 1.82, stats: { pac: 86, sho: 89, pas: 79, dri: 86, def: 48, phy: 82 } },
  { id: 'p-11', name: 'Iker Soler', shortName: 'Soler', number: 7, position: 'ED', nationality: 'ESP', age: 22, ovr: 85, valueM: 68, skinTone: '#eabfa0', hairColor: '#2c1e15', height: 1.78, stats: { pac: 90, sho: 82, pas: 83, dri: 88, def: 46, phy: 71 } },
  // Bench
  { id: 'p-12', name: 'Sergio Ortiz', shortName: 'Ortiz', number: 13, position: 'POR', nationality: 'ESP', age: 29, ovr: 79, valueM: 12, skinTone: '#e6ba98', hairColor: '#29201a', height: 1.88, stats: { pac: 48, sho: 40, pas: 72, dri: 62, def: 81, phy: 80 } },
  { id: 'p-13', name: 'Marco Ferretti', shortName: 'Ferretti', number: 15, position: 'DFC', nationality: 'ITA', age: 24, ovr: 80, valueM: 21, skinTone: '#e5b796', hairColor: '#201712', height: 1.89, stats: { pac: 75, sho: 50, pas: 73, dri: 66, def: 82, phy: 83 } },
  { id: 'p-14', name: 'Tomás Ríos', shortName: 'Ríos', number: 18, position: 'MCO', nationality: 'CHI', age: 21, ovr: 81, valueM: 29, skinTone: '#d9a47e', hairColor: '#171210', height: 1.75, stats: { pac: 83, sho: 78, pas: 84, dri: 86, def: 52, phy: 68 } },
  { id: 'p-15', name: 'Samuel Boateng', shortName: 'Boateng', number: 20, position: 'MCD', nationality: 'GHA', age: 25, ovr: 80, valueM: 24, skinTone: '#59331f', hairColor: '#0c0c0c', height: 1.84, stats: { pac: 82, sho: 70, pas: 77, dri: 76, def: 81, phy: 87 } },
  { id: 'p-16', name: 'Pablo Serrano', shortName: 'Serrano', number: 19, position: 'DC', nationality: 'ESP', age: 23, ovr: 80, valueM: 26, skinTone: '#ecc5a6', hairColor: '#4b3322', height: 1.83, stats: { pac: 84, sho: 83, pas: 72, dri: 79, def: 40, phy: 79 } },
  { id: 'p-17', name: 'André Costa', shortName: 'Costa', number: 22, position: 'MI', nationality: 'POR', age: 22, ovr: 79, valueM: 22, skinTone: '#dfb08d', hairColor: '#1c1512', height: 1.76, stats: { pac: 88, sho: 74, pas: 78, dri: 84, def: 58, phy: 69 } },
];

export const INITIAL_MARKET: PlayerProfile[] = [
  { id: 'm-1', name: 'Kilian Moreau', shortName: 'Moreau', number: 10, position: 'DC', nationality: 'FRA', age: 24, ovr: 91, valueM: 118, skinTone: '#714228', hairColor: '#0d0d0d', height: 1.8, cardTier: 'icon', stats: { pac: 96, sho: 91, pas: 83, dri: 92, def: 39, phy: 79 } },
  { id: 'm-2', name: 'Jude Vance', shortName: 'Vance', number: 23, position: 'MCO', nationality: 'ENG', age: 22, ovr: 90, valueM: 104, skinTone: '#8f593b', hairColor: '#111111', height: 1.86, cardTier: 'special', stats: { pac: 85, sho: 87, pas: 88, dri: 91, def: 79, phy: 85 } },
  { id: 'm-3', name: 'Lukas Lindner', shortName: 'Lindner', number: 24, position: 'DFC', nationality: 'GER', age: 25, ovr: 89, valueM: 68, skinTone: '#f2cfb5', hairColor: '#b58d52', height: 1.91, cardTier: 'gold', stats: { pac: 82, sho: 60, pas: 79, dri: 72, def: 90, phy: 88 } },
  { id: 'm-4', name: 'Rafael Tavares', shortName: 'Tavares', number: 17, position: 'ED', nationality: 'POR', age: 23, ovr: 88, valueM: 62, skinTone: '#c8926b', hairColor: '#1a1410', height: 1.77, cardTier: 'gold', stats: { pac: 92, sho: 83, pas: 85, dri: 90, def: 48, phy: 73 } },
  { id: 'm-5', name: 'Federico Conti', shortName: 'Conti', number: 21, position: 'MC', nationality: 'ITA', age: 26, ovr: 86, valueM: 54, skinTone: '#e4b592', hairColor: '#251a14', height: 1.8, cardTier: 'gold', stats: { pac: 80, sho: 79, pas: 88, dri: 86, def: 79, phy: 79 } },
  { id: 'm-6', name: 'Jonas Berg', shortName: 'Berg', number: 12, position: 'POR', nationality: 'DEN', age: 25, ovr: 86, valueM: 38, skinTone: '#f4d3ba', hairColor: '#c29b5e', height: 1.93, cardTier: 'gold', stats: { pac: 51, sho: 42, pas: 79, dri: 66, def: 88, phy: 85 } },
  { id: 'm-7', name: 'Tariq Mansour', shortName: 'Mansour', number: 16, position: 'LD', nationality: 'MAR', age: 24, ovr: 85, valueM: 45, skinTone: '#ba825c', hairColor: '#121010', height: 1.81, cardTier: 'gold', stats: { pac: 92, sho: 71, pas: 80, dri: 83, def: 79, phy: 78 } },
  { id: 'm-8', name: 'Emiliano Cruz', shortName: 'Cruz', number: 27, position: 'MCD', nationality: 'MEX', age: 24, ovr: 84, valueM: 39, skinTone: '#c9936d', hairColor: '#16110e', height: 1.85, cardTier: 'gold', stats: { pac: 78, sho: 72, pas: 82, dri: 79, def: 84, phy: 85 } },
  { id: 'm-9', name: 'Sven Bakker', shortName: 'Bakker', number: 25, position: 'LI', nationality: 'NED', age: 22, ovr: 83, valueM: 32, skinTone: '#f1ceb3', hairColor: '#a67d47', height: 1.82, cardTier: 'gold', stats: { pac: 87, sho: 64, pas: 79, dri: 80, def: 80, phy: 79 } },
  { id: 'm-10', name: 'Kenji Sato', shortName: 'Sato', number: 29, position: 'MCO', nationality: 'JPN', age: 21, ovr: 83, valueM: 34, skinTone: '#ecc5a4', hairColor: '#111111', height: 1.73, cardTier: 'special', stats: { pac: 87, sho: 78, pas: 84, dri: 88, def: 50, phy: 65 } },
];

export const INITIAL_TACTICS: TacticsConfig = {
  formation: '4-3-3',
  depth: 58,
  width: 60,
  buildup: 'equilibrado',
  lineupIds: INITIAL_SQUAD.slice(0, 11).map((p) => p.id),
  customOffsets: {},
};

export const INITIAL_SETTINGS: EngineSettings = {
  shadowQuality: 'high',
  crowdDensity: 1.0,
  cameraMode: 'tv',
  crowdVolume: 0.55,
  sfxVolume: 0.75,
  moisture: 0.35,
  halfMinutesReal: 1.5,
  muted: false,
  lightingPreset: 'night',
  celebrationStyle: 'auto',
};

export const REWARDS_CATALOG = [
  {
    id: 'rew-daily-1',
    title: 'Bono de Bienvenida FC 27',
    description: 'Recompensa diaria por entrar al Estadio Monumental.',
    category: 'Diaria' as const,
    coins: 1500,
    xp: 250,
    budgetM: 12,
  },
  {
    id: 'rew-daily-2',
    title: 'Sobre de Oro Monumental',
    description: 'Incluye monedas para el club y un extra para el mercado de fichajes.',
    category: 'Sobre' as const,
    coins: 3000,
    xp: 400,
    budgetM: 25,
  },
  {
    id: 'rew-season-1',
    title: 'Premio de Temporada · Nivel 4',
    description: 'Recompensa por alcanzar el nivel 4 de club con Atlético del Sol.',
    category: 'Temporada' as const,
    coins: 2200,
    xp: 500,
    budgetM: 18,
  },
  {
    id: 'rew-season-2',
    title: 'Primas de Derechos de TV',
    description: 'Ingreso extra de la directiva para fichar una estrella mundial.',
    category: 'Sobre' as const,
    coins: 4500,
    xp: 650,
    budgetM: 40,
  },
  {
    id: 'rew-season-3',
    title: 'Trofeo de Estrellas — Leyenda',
    description: 'Desbloquea un presupuesto épico y gran bonificación de experiencia.',
    category: 'Temporada' as const,
    coins: 6000,
    xp: 900,
    budgetM: 55,
  },
];

export const NEWS_ITEMS: NewsItem[] = [
  {
    id: 'n-1',
    category: 'Liga Nacional',
    title: 'Noche de lleno total en el Estadio Monumental',
    summary: 'Más de 85.000 aficionados agotan las entradas para el choque estelar frente a Real Iberia CF.',
    dateLabel: 'Hoy · 19:45',
  },
  {
    id: 'n-2',
    category: 'Análisis Táctico',
    title: 'El tridente Mendoza–Romero–Soler lidera en peligro',
    summary: 'La presión alta y los desmarques de ruptura disparan la química ofensiva del Atlético del Sol.',
    dateLabel: 'Ayer · 14:20',
  },
  {
    id: 'n-3',
    category: 'Mercado',
    title: 'Abierta la ventana de fichajes de temporada',
    summary: 'La directiva aprueba un presupuesto de 95,0 M€ para reforzar la plantilla en cualquier línea.',
    dateLabel: 'Hace 2 días',
  },
];

const AWAY_SURNAMES = [
  'Almeida', 'Bauer', 'Campos', 'Díaz', 'Estévez', 'Fuentes', 'Gómez', 'Ibarra',
  'Jiménez', 'Keller', 'Lozano', 'Martín', 'Núñez', 'Ortega', 'Prieto', 'Quintero',
  'Ramos', 'Santos', 'Torres', 'Vidal', 'Werner', 'Zamora',
];

const SKIN_TONES = ['#f1ceb3', '#e5b796', '#d8a37c', '#b77f59', '#8c5638', '#623822'];
const HAIR_COLORS = ['#111111', '#231812', '#3a271c', '#5e3f27', '#a67f4a'];

/** Deterministically generates an 11-man opponent roster from a ClubInfo record */
export function buildClubRoster(club: ClubInfo): PlayerProfile[] {
  const roles: PlayerProfile['position'][] = ['POR', 'LI', 'DFC', 'DFC', 'LD', 'MCD', 'MC', 'MC', 'EI', 'DC', 'ED'];
  const numbers = [1, 3, 4, 5, 2, 6, 8, 10, 11, 9, 7];
  let seed = 0;
  for (let i = 0; i < club.id.length; i++) seed = (seed * 31 + club.id.charCodeAt(i)) >>> 0;

  return roles.map((pos, idx) => {
    const h = (seed + idx * 7919) >>> 0;
    const surname = AWAY_SURNAMES[h % AWAY_SURNAMES.length];
    const base =
      idx === 0
        ? club.defense
        : idx <= 4
          ? club.defense
          : idx <= 7
            ? club.midfield
            : club.attack;
    const jitter = (h % 5) - 2;
    const ovr = Math.max(70, Math.min(91, base + jitter));
    return {
      id: `${club.id}-p-${idx}`,
      name: `${club.shortName} ${surname}`,
      shortName: surname,
      number: numbers[idx],
      position: pos,
      nationality: 'ESP',
      age: 20 + (h % 12),
      ovr,
      valueM: Math.max(8, Math.round((ovr - 65) * 2.4)),
      skinTone: SKIN_TONES[h % SKIN_TONES.length],
      hairColor: HAIR_COLORS[(h >>> 3) % HAIR_COLORS.length],
      height: pos === 'POR' || pos === 'DFC' ? 1.88 : 1.79,
      stats: {
        pac: Math.min(94, Math.max(55, ovr + (idx >= 8 ? 5 : idx === 0 ? -25 : 0))),
        sho: Math.min(93, Math.max(45, ovr + (idx === 9 ? 5 : idx <= 4 ? -18 : -2))),
        pas: Math.min(93, Math.max(60, ovr + (idx >= 5 && idx <= 7 ? 4 : -4))),
        dri: Math.min(93, Math.max(58, ovr + (idx >= 7 ? 3 : -6))),
        def: Math.min(93, Math.max(38, ovr + (idx <= 5 ? 4 : -30))),
        phy: Math.min(92, Math.max(64, ovr + (idx === 2 || idx === 3 ? 4 : -2))),
      },
    };
  });
}
