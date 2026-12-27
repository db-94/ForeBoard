import { bestBall, holeResults, rank, rankValue, total, type Format, type Total } from '@foreboard/shared';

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
    if (set.scoringRule === 'points_per_day') throw new ApiError(501, 'Points per day is not built yet');

    const ids = await query<{ id: string }>('SELECT id FROM rounds WHERE set_id = $1 ORDER BY play_date, id', [setId]);
    let format: Format = 'stroke';
    const players = new Map<string, { playerId: string; displayName: string; scores: number[] }>();
    for (const { id } of ids) {
      const round = await loadRound(query, groupId, id);
      format = round.format;
      for (const result of standings(round).players) {
        const entry = players.get(result.playerId) ?? {
          playerId: result.playerId,
          displayName: result.displayName,
          scores: [],
        };
        players.set(result.playerId, entry);
        const value = rankValue(round.format, result);
        // Best N compares finished rounds only; a running total includes the round in progress.
        if (value !== null && (set.scoringRule === 'total' || result.thru === round.holes.length)) {
          entry.scores.push(value);
        }
      }
    }

    const summed = [...players.values()].map(({ scores, ...player }) => {
      const counted = [...scores].sort((a, b) => b - a).slice(0, set.bestN ?? scores.length);
      const value = counted.reduce((sum, v) => sum + v, 0);
      return {
        ...player,
        rounds: counted.length,
        points: format === 'stableford' ? value : null,
        toPar: format === 'stroke' ? 0 - value : null,
      };
    });
    return {
      scoringRule: set.scoringRule,
      bestN: set.bestN,
      format,
      // More rounds counted ranks first, so missing a day can't win a stroke play set.
      players: rank(summed, (p) => (p.rounds ? [p.rounds, p.points ?? -p.toPar!] : null)),
    };
  });
}
