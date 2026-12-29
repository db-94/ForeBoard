import { bestBall, holeResults, placePoints, rank, rankValue, total, type Format, type ScoringRule, type Total } from '@foreboard/shared';

import { requireMember } from './access';
import type { Db } from './db';
import { ApiError } from './errors';
import { getSet } from './planning';
import { loadRound } from './rounds';

type Round = Awaited<ReturnType<typeof loadRound>>;

function standings(round: Round) {
  const results = (playerId: string) => {
    const player = round.players.find((p) => p.playerId === playerId)!;
    const scores = round.scores.filter((s) => s.playerId === playerId);
    return holeResults(round.holes, scores, player.courseHandicap);
  };
  const byValue = (entry: Total) => {
    const value = rankValue(round.format, entry);
    return value === null ? null : [value];
  };
  const players = rank(
    round.players.map((p) => ({ playerId: p.playerId, displayName: p.displayName, ...total(results(p.playerId)) })),
    byValue,
  );
  const teamNumbers = [...new Set(round.players.flatMap((p) => p.teamNumber ?? []))];
  const teams = rank(
    teamNumbers.map((teamNumber) => {
      const members = round.players.filter((p) => p.teamNumber === teamNumber);
      return {
        teamNumber,
        players: members.map((p) => p.displayName),
        ...total(bestBall(members.map((p) => results(p.playerId)))),
      };
    }),
    byValue,
  );
  return { players, teams: round.bestBall ? teams : undefined };
}

export function roundLeaderboard(db: Db, sub: string, groupId: string, roundId: string) {
  return db.transaction(async (query) => {
    await requireMember(query, sub, groupId);
    const round = await loadRound(query, groupId, roundId);
    return { format: round.format, useHandicap: round.useHandicap, ...standings(round) };
  });
}

export function setLeaderboard(db: Db, sub: string, groupId: string, setId: string) {
  return db.transaction(async (query) => {
    await requireMember(query, sub, groupId);
    const set = await getSet(query, groupId, setId);
    if (!set.scoringRule) throw new ApiError(409, 'This set has no scoring rule yet');

    const ids = await query<{ id: string }>('SELECT id FROM rounds WHERE set_id = $1 ORDER BY play_date, id', [setId]);
    let format: Format = 'stroke';
    const players = new Map<string, { playerId: string; displayName: string; scores: number[] }>();
    for (const { id } of ids) {
      const round = await loadRound(query, groupId, id);
      format = round.format;
      const results = standings(round).players;
      const places = placePoints(results.map((r) => r.position));
      results.forEach((result, i) => {
        const entry = players.get(result.playerId) ?? {
          playerId: result.playerId,
          displayName: result.displayName,
          scores: [],
        };
        players.set(result.playerId, entry);
        const value = roundValue(set.scoringRule!, round, result, places[i]);
        if (value !== null) entry.scores.push(value);
      });
    }

    const summed = [...players.values()].map(({ scores, ...player }) => {
      const counted = [...scores].sort((a, b) => b - a).slice(0, set.bestN ?? scores.length);
      const value = counted.reduce((sum, v) => sum + v, 0);
      const isScore = set.scoringRule === 'total' || set.scoringRule === 'best_n';
      return {
        ...player,
        rounds: counted.length,
        strokes: set.scoringRule === 'total_strokes' ? 0 - value : null,
        points: isScore && format === 'stableford' ? value : null,
        toPar: isScore && format === 'stroke' ? 0 - value : null,
        placePoints: set.scoringRule === 'place_points' ? value : null,
        value,
      };
    });
    // For totals, more rounds counted ranks first, so missing a day can't win. A missed round
    // already scores no place points.
    summed.sort((a, b) => a.displayName.localeCompare(b.displayName)); // a steady order for ties
    const ranked = rank(summed, (p) =>
      p.rounds ? (set.scoringRule === 'place_points' ? [p.value] : [p.rounds, p.value]) : null,
    );
    return {
      scoringRule: set.scoringRule,
      bestN: set.bestN,
      format,
      players: ranked.map(({ value, ...player }) => player),
    };
  });
}

/** What one round adds to a player's set total (higher is better), or null if it doesn't count. */
function roundValue(rule: ScoringRule, round: Round, result: Total, places: number) {
  const value = rankValue(round.format, result);
  if (value === null) return null;
  // Running totals and places include the round in progress.
  if (rule === 'total') return value;
  if (rule === 'place_points') return places;
  // Strokes and best N only compare finished rounds.
  if (result.thru !== round.holes.length) return null;
  if (rule === 'best_n') return value;
  return result.net === null ? null : -result.net;
}
