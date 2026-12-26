import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceCupRound,
  buyPlayerFromMarket,
  createInitialStandings,
  evaluateSquad,
  generateCupBracket,
  generateLeagueSchedule,
  sellPlayerToMarket,
  simulateMatchday,
  swapLineupPlayer,
} from './rules';
import { CLUBS, INITIAL_MARKET, INITIAL_SQUAD, INITIAL_TACTICS, USER_CLUB_ID } from './ui_data';

test('league schedule covers 19 matchdays with 10 matches each for 20 clubs', () => {
  assert.equal(CLUBS.length, 20);
  const fixtures = generateLeagueSchedule(CLUBS);
  assert.equal(fixtures.length, 19 * 10);
  const md1 = fixtures.filter((f) => f.matchday === 1);
  assert.equal(md1.length, 10);
  const seen = new Set<string>();
  for (const f of md1) {
    assert.notEqual(f.homeId, f.awayId);
    seen.add(f.homeId);
    seen.add(f.awayId);
  }
  assert.equal(seen.size, 20);
});

test('simulating a matchday updates played counts and standings conservation', () => {
  const clubsById = new Map(CLUBS.map((c) => [c.id, c]));
  const fixtures = generateLeagueSchedule(CLUBS);
  const standings = createInitialStandings(CLUBS);
  const res = simulateMatchday(1, fixtures, standings, clubsById, USER_CLUB_ID, 84, () => 0.42);
  assert.equal(res.nextMatchday, 2);
  assert.equal(res.fixtures.filter((f) => f.matchday === 1 && f.played).length, 10);
  assert.ok(res.standings.every((r) => r.played === 1));
  const totalGf = res.standings.reduce((s, r) => s + r.gf, 0);
  const totalGa = res.standings.reduce((s, r) => s + r.ga, 0);
  assert.equal(totalGf, totalGa);
});

test('transfer market enforces budget and minimum squad size', () => {
  const star = INITIAL_MARKET[0];
  const fail = buyPlayerFromMarket(INITIAL_SQUAD, INITIAL_MARKET, 1, star.id);
  assert.equal(fail.ok, false);

  const ok = buyPlayerFromMarket(INITIAL_SQUAD, INITIAL_MARKET, 250, star.id);
  assert.equal(ok.ok, true);
  assert.equal(ok.squad.length, INITIAL_SQUAD.length + 1);
  assert.equal(ok.budgetM, Math.round((250 - star.valueM) * 10) / 10);

  // Selling a starter fails
  const sellStarter = sellPlayerToMarket(ok.squad, ok.market, INITIAL_TACTICS.lineupIds, ok.budgetM, INITIAL_TACTICS.lineupIds[0]);
  assert.equal(sellStarter.ok, false);

  // Selling the newly bought bench player succeeds
  const sellBench = sellPlayerToMarket(ok.squad, ok.market, INITIAL_TACTICS.lineupIds, ok.budgetM, star.id);
  assert.equal(sellBench.ok, true);
  assert.equal(sellBench.squad.length, INITIAL_SQUAD.length);
});

test('swapLineupPlayer exchanges two starters without duplicates', () => {
  const next = swapLineupPlayer(INITIAL_TACTICS.lineupIds, 8, INITIAL_TACTICS.lineupIds[9]);
  assert.equal(next[8], INITIAL_TACTICS.lineupIds[9]);
  assert.equal(next[9], INITIAL_TACTICS.lineupIds[8]);
  assert.equal(new Set(next).size, 11);
});

test('evaluateSquad computes higher chemistry when players are in natural roles', () => {
  const natural = evaluateSquad(INITIAL_SQUAD, INITIAL_TACTICS);
  assert.ok(natural.chemistry >= 90, `Expected high natural chemistry, got ${natural.chemistry}`);
  assert.ok(natural.ovr >= 80);

  // Swap goalkeeper and striker
  const swapped = swapLineupPlayer(INITIAL_TACTICS.lineupIds, 0, INITIAL_TACTICS.lineupIds[9]);
  const outOfPos = evaluateSquad(INITIAL_SQUAD, { ...INITIAL_TACTICS, lineupIds: swapped });
  assert.ok(outOfPos.chemistry < natural.chemistry);
});

test('cup bracket starts with 15 matches and advances winners across 4 rounds', () => {
  const clubsById = new Map(CLUBS.map((c) => [c.id, c]));
  let cup = generateCupBracket(CLUBS, USER_CLUB_ID);
  assert.equal(cup.length, 15);
  let round: 0 | 1 | 2 | 3 | 4 = 0;
  for (let r = 0; r < 4; r++) {
    const adv = advanceCupRound(cup, r as 0 | 1 | 2 | 3, clubsById, USER_CLUB_ID, 84, () => 0.35);
    cup = adv.cup;
    round = adv.nextRound;
  }
  assert.equal(round, 4);
  const finalMatch = cup.find((m) => m.round === 3)!;
  assert.ok(finalMatch.winnerId !== null);
});
