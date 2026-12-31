import { courseHandicap, type Format } from '@foreboard/shared';

import { isNew, requireInGroup, requireMember, retryOnDuplicate } from './access';
import { teeHoles } from './courses';
import type { Db, Query } from './db';
import { ApiError } from './errors';

export interface NewRound {
  id: string;
  setId?: string;
  teeId: string;
  playDate: string;
  format: Format;
  useHandicap: boolean;
  bestBall: boolean;
  players: { playerId: string; teamNumber?: number }[];
}

export function createRound(db: Db, sub: string, groupId: string, input: NewRound) {
  return retryOnDuplicate(db, async (query) => {
    const me = await requireMember(query, sub, groupId);
    if (!(await isNew(query, 'rounds', input.id, groupId))) return { created: false, id: input.id };

    const [tee] = await query<{ rating: number | null; slope: number | null }>(
      `SELECT t.course_rating::float AS rating, t.slope_rating AS slope
         FROM tees t JOIN courses c ON c.id = t.course_id
        WHERE t.id = $1 AND t.archived_at IS NULL AND (c.group_id = $2 OR c.group_id IS NULL)`,
      [input.teeId, groupId],
    );
    if (!tee) throw new ApiError(404, 'Tee not found');
    const holes = await teeHoles(query, input.teeId);
    if (input.useHandicap && (tee.rating === null || tee.slope === null || holes.some((h) => h.strokeIndex === null))) {
      throw new ApiError(400, 'Net scoring needs the tee to have a rating, a slope and every stroke index');
    }
    if (input.bestBall) {
      const teams = input.players.map((p) => p.teamNumber);
      if (teams.some((t) => t === undefined || teams.filter((u) => u === t).length !== 2)) {
        throw new ApiError(400, 'Best ball needs every player in a team of two');
      }
    }
    if (input.setId) await requireMatchingSet(query, groupId, input.setId, input);

    await query(
      `INSERT INTO rounds (id, group_id, set_id, tee_id, play_date, format, use_handicap, best_ball, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        input.id,
        groupId,
        input.setId ?? null,
        input.teeId,
        input.playDate,
        input.format,
        input.useHandicap,
        input.bestBall,
        me.userId,
      ],
    );

    const par = holes.reduce((sum, h) => sum + h.par, 0);
    for (const { playerId, teamNumber } of input.players) {
      const [player] = await query<{ name: string; index: number | null }>(
        `SELECT p.display_name AS name, COALESCE(u.handicap_index, p.handicap_index)::float AS index
           FROM players p LEFT JOIN users u ON u.id = p.user_id
          WHERE p.id = $1 AND p.group_id = $2 AND p.removed_at IS NULL`,
        [playerId, groupId],
      );
      if (!player) throw new ApiError(404, 'Player not found');
      if (input.useHandicap && player.index === null) {
        throw new ApiError(400, `${player.name} needs a handicap index for net scoring`);
      }
      // Kept with the round, so a later change of handicap doesn't alter this result.
      const handicap = input.useHandicap
        ? courseHandicap(player.index!, tee.slope!, tee.rating!, par, holes.length)
        : null;
      await query(
        'INSERT INTO round_players (round_id, player_id, handicap_index, course_handicap, team_number) VALUES ($1, $2, $3, $4, $5)',
        [input.id, playerId, player.index, handicap, input.bestBall ? teamNumber : null],
      );
    }
    return { created: true, id: input.id };
  });
}

/** Totals across a set only make sense if its rounds are scored the same way. */
async function requireMatchingSet(query: Query, groupId: string, setId: string, input: NewRound) {
  await requireInGroup(query, 'round_sets', setId, groupId);
  const [other] = await query<{ format: string; useHandicap: boolean }>(
    'SELECT format, use_handicap AS "useHandicap" FROM rounds WHERE set_id = $1 LIMIT 1',
    [setId],
  );
  if (other && (other.format !== input.format || other.useHandicap !== input.useHandicap)) {
    throw new ApiError(400, 'Rounds in a set must share a format and use of handicaps');
  }
}

export function listRounds(db: Db, sub: string, groupId: string) {
  return db.transaction(async (query) => {
    await requireMember(query, sub, groupId);
    return query(
      `SELECT r.id, r.set_id AS "setId", r.tee_id AS "teeId", c.name AS "courseName", t.name AS "teeName",
              r.play_date::text AS "playDate", r.format, r.use_handicap AS "useHandicap", r.best_ball AS "bestBall"
         FROM rounds r JOIN tees t ON t.id = r.tee_id JOIN courses c ON c.id = t.course_id
        WHERE r.group_id = $1 ORDER BY r.play_date DESC, r.id`,
      [groupId],
    );
  });
}

/** Everything a phone needs to score the round without signal. */
export function getRound(db: Db, sub: string, groupId: string, roundId: string) {
  return db.transaction(async (query) => {
    const me = await requireMember(query, sub, groupId);
    const { createdBy, ...round } = await loadRound(query, groupId, roundId);
    return {
      ...round,
      myPlayerId: isPlaying(round, me.playerId) ? me.playerId : null,
      canScore: canScore({ ...round, createdBy }, me),
    };
  });
}

type LoadedRound = Awaited<ReturnType<typeof loadRound>>;

const isPlaying = (round: Pick<LoadedRound, 'players'>, playerId: string) =>
  round.players.some((p) => p.playerId === playerId);

/** Anyone playing can keep score for the others, as can whoever set the round up. */
function canScore(
  round: Pick<LoadedRound, 'players' | 'createdBy'>,
  me: { playerId: string; userId: string; role: string },
) {
  return isPlaying(round, me.playerId) || round.createdBy === me.userId || me.role === 'admin';
}

export async function loadRound(query: Query, groupId: string, roundId: string) {
  const [round] = await query<{
    id: string;
    teeId: string;
    courseName: string;
    teeName: string;
    playDate: string;
    format: Format;
    useHandicap: boolean;
    bestBall: boolean;
    createdBy: string;
  }>(
    `SELECT r.id, r.tee_id AS "teeId", c.name AS "courseName", t.name AS "teeName",
            r.play_date::text AS "playDate", r.format, r.use_handicap AS "useHandicap",
            r.best_ball AS "bestBall", r.created_by AS "createdBy"
       FROM rounds r JOIN tees t ON t.id = r.tee_id JOIN courses c ON c.id = t.course_id
      WHERE r.id = $1 AND r.group_id = $2`,
    [roundId, groupId],
  );
  if (!round) throw new ApiError(404, 'Round not found');
  const players = await query<{
    playerId: string;
    displayName: string;
    courseHandicap: number | null;
    teamNumber: number | null;
  }>(
    `SELECT rp.player_id AS "playerId", p.display_name AS "displayName",
            rp.course_handicap AS "courseHandicap", rp.team_number AS "teamNumber"
       FROM round_players rp JOIN players p ON p.id = rp.player_id
      WHERE rp.round_id = $1 ORDER BY p.display_name`,
    [roundId],
  );
  const scores = await query<{ playerId: string; holeNumber: number; strokes: number | null }>(
    'SELECT player_id AS "playerId", hole_number AS "holeNumber", strokes FROM scores WHERE round_id = $1',
    [roundId],
  );
  return { ...round, holes: await teeHoles(query, round.teeId), players, scores };
}

export interface ScoreEntry {
  playerId: string;
  holeNumber: number;
  strokes: number | null;
  recordedAt: string;
}

/**
 * Takes a batch, so a phone can send what it recorded offline. The latest entry for a hole wins,
 * and sending a batch twice is harmless.
 */
export function saveScores(db: Db, sub: string, groupId: string, roundId: string, entries: ScoreEntry[]) {
  return retryOnDuplicate(db, async (query) => {
    const me = await requireMember(query, sub, groupId);
    const round = await loadRound(query, groupId, roundId);
    if (!canScore(round, me)) {
      throw new ApiError(403, 'Only people in this round can enter its scores');
    }

    let saved = 0;
    const now = new Date();
    for (const entry of entries) {
      if (!isPlaying(round, entry.playerId) || !round.holes.some((h) => h.number === entry.holeNumber)) {
        throw new ApiError(400, 'A score is for a player or hole that is not in this round');
      }
      // A phone clock that runs fast must not block later corrections.
      const recordedAt = new Date(Math.min(Date.parse(entry.recordedAt), now.getTime())).toISOString();
      const key = [roundId, entry.playerId, entry.holeNumber];
      const [existing] = await query<{ recordedAt: Date }>(
        'SELECT recorded_at AS "recordedAt" FROM scores WHERE round_id = $1 AND player_id = $2 AND hole_number = $3',
        key,
      );
      if (existing && new Date(existing.recordedAt).toISOString() >= recordedAt) continue;
      await query(
        existing
          ? `UPDATE scores SET strokes = $4, entered_by = $5, recorded_at = $6, synced_at = now()
              WHERE round_id = $1 AND player_id = $2 AND hole_number = $3`
          : `INSERT INTO scores (round_id, player_id, hole_number, strokes, entered_by, recorded_at)
             VALUES ($1, $2, $3, $4, $5, $6)`,
        [...key, entry.strokes, me.userId, recordedAt],
      );
      saved++;
    }
    return { saved, ignored: entries.length - saved };
  });
}
