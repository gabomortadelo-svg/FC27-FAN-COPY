import {
  FORMATIONS,
  type ClubInfo,
  type CupMatch,
  type Fixture,
  type FormationId,
  type PlayerProfile,
  type PositionCode,
  type StandingRow,
  type TacticsConfig,
} from './types';

export function computePlayerOvr(p: PlayerProfile): number {
  const s = p.stats;
  if (p.position === 'POR') {
    return Math.round(s.def * 0.42 + s.phy * 0.25 + s.pas * 0.15 + s.dri * 0.12 + s.pac * 0.06);
  }
  if (p.position === 'DFC' || p.position === 'LD' || p.position === 'LI') {
    return Math.round(s.def * 0.4 + s.phy * 0.24 + s.pac * 0.18 + s.pas * 0.1 + s.dri * 0.08);
  }
  if (p.position === 'MCD' || p.position === 'MC' || p.position === 'MCO' || p.position === 'MD' || p.position === 'MI') {
    return Math.round(s.pas * 0.3 + s.dri * 0.26 + s.pac * 0.14 + s.sho * 0.12 + s.def * 0.1 + s.phy * 0.08);
  }
  return Math.round(s.sho * 0.32 + s.pac * 0.26 + s.dri * 0.24 + s.pas * 0.1 + s.phy * 0.08);
}

const POSITION_GROUPS: Record<PositionCode, 'GK' | 'DEF' | 'MID' | 'FWD'> = {
  POR: 'GK',
  DFC: 'DEF',
  LD: 'DEF',
  LI: 'DEF',
  MCD: 'MID',
  MC: 'MID',
  MCO: 'MID',
  MD: 'MID',
  MI: 'MID',
  ED: 'FWD',
  EI: 'FWD',
  DC: 'FWD',
};

/** Computes squad average OVR and chemistry (0..100) based on natural role fit */
export function evaluateSquad(
  squad: PlayerProfile[],
  tactics: TacticsConfig,
): { ovr: number; chemistry: number; att: number; mid: number; def: number } {
  const slots = FORMATIONS[tactics.formation];
  const byId = new Map(squad.map((p) => [p.id, p]));
  let totalOvr = 0;
  let totalChem = 0;
  let count = 0;
  let attSum = 0;
  let attCnt = 0;
  let midSum = 0;
  let midCnt = 0;
  let defSum = 0;
  let defCnt = 0;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const player = byId.get(tactics.lineupIds[i]) ?? squad[i];
    if (!player) continue;
    count++;
    totalOvr += player.ovr;

    if (player.position === slot.role) {
      totalChem += 100;
    } else if (POSITION_GROUPS[player.position] === POSITION_GROUPS[slot.role]) {
      totalChem += 82;
    } else if (slot.role === 'POR' || player.position === 'POR') {
      totalChem += 20;
    } else {
      totalChem += 55;
    }

    const grp = POSITION_GROUPS[slot.role];
    if (grp === 'FWD') {
      attSum += player.ovr;
      attCnt++;
    } else if (grp === 'MID') {
      midSum += player.ovr;
      midCnt++;
    } else {
      defSum += player.ovr;
      defCnt++;
    }
  }

  return {
    ovr: count ? Math.round(totalOvr / count) : 75,
    chemistry: count ? Math.round(totalChem / count) : 0,
    att: attCnt ? Math.round(attSum / attCnt) : 75,
    mid: midCnt ? Math.round(midSum / midCnt) : 75,
    def: defCnt ? Math.round(defSum / defCnt) : 75,
  };
}

/** Swaps two player IDs inside the starting XI or swaps a starter with a bench player */
export function swapLineupPlayer(
  lineupIds: string[],
  slotIndex: number,
  incomingPlayerId: string,
): string[] {
  const next = [...lineupIds];
  const existingIdx = next.indexOf(incomingPlayerId);
  if (existingIdx === slotIndex) return next;
  if (existingIdx !== -1) {
    const temp = next[slotIndex];
    next[slotIndex] = incomingPlayerId;
    next[existingIdx] = temp;
  } else {
    next[slotIndex] = incomingPlayerId;
  }
  return next;
}

/** Computes world-space (meters) home/away normalized tactical anchor for a formation slot */
export function getSlotNormalizedPos(
  formation: FormationId,
  slotIndex: number,
  tactics: TacticsConfig,
): { nx: number; nz: number } {
  const slot = FORMATIONS[formation][slotIndex];
  const offset = tactics.customOffsets[slotIndex];
  const depthShift = slotIndex === 0 ? 0 : ((tactics.depth - 50) / 100) * 0.14;
  const widthScale = slotIndex === 0 ? 1 : 0.72 + (tactics.width / 100) * 0.52;
  const nx = Math.max(0.04, Math.min(0.88, slot.nx + depthShift + (offset?.dx ?? 0)));
  const nz = Math.max(0.06, Math.min(0.94, 0.5 + (slot.nz - 0.5) * widthScale + (offset?.dz ?? 0)));
  return { nx, nz };
}

/** Generates a single round-robin schedule (19 matchdays) for 20 clubs using the circle method */
export function generateLeagueSchedule(clubs: ClubInfo[]): Fixture[] {
  const ids = clubs.map((c) => c.id);
  const n = ids.length;
  const half = n / 2;
  const rotating = ids.slice(1);
  const fixtures: Fixture[] = [];

  for (let round = 0; round < n - 1; round++) {
    const matchday = round + 1;
    const roundTeams = [ids[0], ...rotating];
    for (let i = 0; i < half; i++) {
      const a = roundTeams[i];
      const b = roundTeams[n - 1 - i];
      const swap = (round + i) % 2 === 1;
      fixtures.push({
        id: `md-${matchday}-${i}`,
        matchday,
        homeId: swap ? b : a,
        awayId: swap ? a : b,
        played: false,
        homeGoals: 0,
        awayGoals: 0,
      });
    }
    const last = rotating.pop()!;
    rotating.unshift(last);
  }
  return fixtures;
}

export function createInitialStandings(clubs: ClubInfo[]): StandingRow[] {
  return clubs.map((c) => ({
    clubId: c.id,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    gf: 0,
    ga: 0,
    points: 0,
  }));
}

export function sortStandings(rows: StandingRow[], clubsById: Map<string, ClubInfo>): StandingRow[] {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const gdDiff = b.gf - b.ga - (a.gf - a.ga);
    if (gdDiff !== 0) return gdDiff;
    if (b.gf !== a.gf) return b.gf - a.gf;
    const na = clubsById.get(a.clubId)?.name ?? a.clubId;
    const nb = clubsById.get(b.clubId)?.name ?? b.clubId;
    return na.localeCompare(nb);
  });
}

export function simulateScoreline(
  homeOvr: number,
  awayOvr: number,
  rng: () => number = Math.random,
  allowDraw = true,
): { homeGoals: number; awayGoals: number } {
  const diff = (homeOvr - awayOvr + 2.2) / 14; // slight home advantage
  const lambdaH = Math.max(0.35, 1.35 + diff * 0.85);
  const lambdaA = Math.max(0.25, 1.1 - diff * 0.7);
  let homeGoals = samplePoisson(lambdaH, rng);
  let awayGoals = samplePoisson(lambdaA, rng);
  if (!allowDraw && homeGoals === awayGoals) {
    if (rng() < 0.5 + diff * 0.12) homeGoals += 1;
    else awayGoals += 1;
  }
  return { homeGoals, awayGoals };
}

function samplePoisson(lambda: number, rng: () => number): number {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rng();
  } while (p > L && k < 9);
  return k - 1;
}

export function applyFixtureResult(
  standings: StandingRow[],
  fixture: Fixture,
  homeGoals: number,
  awayGoals: number,
): StandingRow[] {
  return standings.map((row) => {
    if (row.clubId !== fixture.homeId && row.clubId !== fixture.awayId) return row;
    const isHome = row.clubId === fixture.homeId;
    const gf = isHome ? homeGoals : awayGoals;
    const ga = isHome ? awayGoals : homeGoals;
    const won = gf > ga ? 1 : 0;
    const drawn = gf === ga ? 1 : 0;
    const lost = gf < ga ? 1 : 0;
    return {
      ...row,
      played: row.played + 1,
      won: row.won + won,
      drawn: row.drawn + drawn,
      lost: row.lost + lost,
      gf: row.gf + gf,
      ga: row.ga + ga,
      points: row.points + won * 3 + drawn,
    };
  });
}

export function simulateMatchday(
  matchday: number,
  fixtures: Fixture[],
  standings: StandingRow[],
  clubsById: Map<string, ClubInfo>,
  userClubId: string,
  userOvr: number,
  rng: () => number = Math.random,
): { fixtures: Fixture[]; standings: StandingRow[]; nextMatchday: number } {
  let nextStandings = [...standings];
  const nextFixtures = fixtures.map((fx) => {
    if (fx.matchday !== matchday || fx.played) return fx;
    const hClub = clubsById.get(fx.homeId);
    const aClub = clubsById.get(fx.awayId);
    const hOvr = fx.homeId === userClubId ? userOvr : (hClub?.ovr ?? 76);
    const aOvr = fx.awayId === userClubId ? userOvr : (aClub?.ovr ?? 76);
    const res = simulateScoreline(hOvr, aOvr, rng, true);
    nextStandings = applyFixtureResult(nextStandings, fx, res.homeGoals, res.awayGoals);
    return { ...fx, played: true, homeGoals: res.homeGoals, awayGoals: res.awayGoals };
  });
  return {
    fixtures: nextFixtures,
    standings: sortStandings(nextStandings, clubsById),
    nextMatchday: Math.min(19, matchday + 1),
  };
}

/** Transfer market buy/sell with budget & minimum squad size guards */
export function buyPlayerFromMarket(
  squad: PlayerProfile[],
  market: PlayerProfile[],
  budgetM: number,
  playerId: string,
): { ok: boolean; error?: string; squad: PlayerProfile[]; market: PlayerProfile[]; budgetM: number } {
  const player = market.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Jugador no disponible.', squad, market, budgetM };
  if (budgetM < player.valueM) {
    return { ok: false, error: 'Presupuesto insuficiente para este fichaje.', squad, market, budgetM };
  }
  return {
    ok: true,
    squad: [...squad, player],
    market: market.filter((p) => p.id !== playerId),
    budgetM: Math.round((budgetM - player.valueM) * 10) / 10,
  };
}

export function sellPlayerToMarket(
  squad: PlayerProfile[],
  market: PlayerProfile[],
  lineupIds: string[],
  budgetM: number,
  playerId: string,
): { ok: boolean; error?: string; squad: PlayerProfile[]; market: PlayerProfile[]; budgetM: number } {
  if (squad.length <= 14) {
    return { ok: false, error: 'Debes mantener al menos 14 jugadores en plantilla.', squad, market, budgetM };
  }
  if (lineupIds.includes(playerId)) {
    return { ok: false, error: 'Quita al jugador del once titular antes de venderlo.', squad, market, budgetM };
  }
  const player = squad.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Jugador no encontrado.', squad, market, budgetM };
  const salePrice = Math.round(player.valueM * 0.9 * 10) / 10;
  return {
    ok: true,
    squad: squad.filter((p) => p.id !== playerId),
    market: [player, ...market],
    budgetM: Math.round((budgetM + salePrice) * 10) / 10,
  };
}

/** Generates a 16-team knockout bracket (R16, QF, SF, Final) always including userClubId */
export function generateCupBracket(clubs: ClubInfo[], userClubId: string): CupMatch[] {
  const others = clubs.filter((c) => c.id !== userClubId).slice(0, 15).map((c) => c.id);
  const seeded = [userClubId, ...others];
  const matches: CupMatch[] = [];

  for (let i = 0; i < 8; i++) {
    matches.push({
      id: `cup-0-${i}`,
      round: 0,
      index: i,
      homeId: seeded[i * 2],
      awayId: seeded[i * 2 + 1],
      homeGoals: null,
      awayGoals: null,
      winnerId: null,
    });
  }
  for (let i = 0; i < 4; i++) {
    matches.push({
      id: `cup-1-${i}`,
      round: 1,
      index: i,
      homeId: null,
      awayId: null,
      homeGoals: null,
      awayGoals: null,
      winnerId: null,
    });
  }
  for (let i = 0; i < 2; i++) {
    matches.push({
      id: `cup-2-${i}`,
      round: 2,
      index: i,
      homeId: null,
      awayId: null,
      homeGoals: null,
      awayGoals: null,
      winnerId: null,
    });
  }
  matches.push({
    id: 'cup-3-0',
    round: 3,
    index: 0,
    homeId: null,
    awayId: null,
    homeGoals: null,
    awayGoals: null,
    winnerId: null,
  });
  return matches;
}

export function advanceCupRound(
  cup: CupMatch[],
  round: 0 | 1 | 2 | 3,
  clubsById: Map<string, ClubInfo>,
  userClubId: string,
  userOvr: number,
  rng: () => number = Math.random,
): { cup: CupMatch[]; nextRound: 0 | 1 | 2 | 3 | 4 } {
  const next = cup.map((m) => ({ ...m }));
  const roundMatches = next.filter((m) => m.round === round);

  for (const m of roundMatches) {
    if (!m.winnerId && m.homeId && m.awayId) {
      const hOvr = m.homeId === userClubId ? userOvr : (clubsById.get(m.homeId)?.ovr ?? 77);
      const aOvr = m.awayId === userClubId ? userOvr : (clubsById.get(m.awayId)?.ovr ?? 77);
      const res = simulateScoreline(hOvr, aOvr, rng, false);
      m.homeGoals = res.homeGoals;
      m.awayGoals = res.awayGoals;
      m.winnerId = res.homeGoals >= res.awayGoals ? m.homeId : m.awayId;
    }
  }

  if (round < 3) {
    const targetRound = (round + 1) as 1 | 2 | 3;
    const targets = next.filter((m) => m.round === targetRound);
    for (let i = 0; i < targets.length; i++) {
      targets[i].homeId = roundMatches[i * 2]?.winnerId ?? null;
      targets[i].awayId = roundMatches[i * 2 + 1]?.winnerId ?? null;
    }
  }

  return { cup: next, nextRound: (round + 1) as 0 | 1 | 2 | 3 | 4 };
}

export function recordCupMatchResult(
  cup: CupMatch[],
  matchId: string,
  homeGoals: number,
  awayGoals: number,
): CupMatch[] {
  const next = cup.map((m) => ({ ...m }));
  const target = next.find((m) => m.id === matchId);
  if (!target || !target.homeId || !target.awayId) return next;
  let hg = homeGoals;
  let ag = awayGoals;
  if (hg === ag) hg += 1; // tiebreaker on penalties for played match
  target.homeGoals = hg;
  target.awayGoals = ag;
  target.winnerId = hg >= ag ? target.homeId : target.awayId;
  return next;
}
