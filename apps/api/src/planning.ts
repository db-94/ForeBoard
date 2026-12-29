import type { ScoringRule } from '@foreboard/shared';

import { isNew, requireInGroup, requireMember, retryOnDuplicate } from './access';
import type { Db, Query } from './db';
import { ApiError } from './errors';

export function createSuggestion(
  db: Db,
  sub: string,
  groupId: string,
  input: { id: string; setId?: string; courseId?: string; playDate?: string },
) {
  return retryOnDuplicate(db, async (query) => {
    const me = await requireMember(query, sub, groupId);
    if (!(await isNew(query, 'suggestions', input.id, groupId))) return { created: false, id: input.id };
    if (input.setId) await requireInGroup(query, 'round_sets', input.setId, groupId);
    if (input.courseId) await requireInGroup(query, 'courses', input.courseId, groupId);
    await query(
      'INSERT INTO suggestions (id, group_id, set_id, course_id, play_date, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
      [input.id, groupId, input.setId ?? null, input.courseId ?? null, input.playDate ?? null, me.userId],
    );
    return { created: true, id: input.id };
  });
}

export function listSuggestions(db: Db, sub: string, groupId: string) {
  return db.transaction(async (query) => {
    const me = await requireMember(query, sub, groupId);
    const suggestions = await query<{ id: string; createdBy: string }>(
      `SELECT id, set_id AS "setId", course_id AS "courseId", play_date::text AS "playDate", created_by AS "createdBy"
         FROM suggestions WHERE group_id = $1 ORDER BY created_at`,
      [groupId],
    );
    const votes = await query<{ suggestionId: string; playerId: string; displayName: string; response: string }>(
      `SELECT v.suggestion_id AS "suggestionId", v.player_id AS "playerId", p.display_name AS "displayName", v.response
         FROM suggestion_votes v
         JOIN suggestions s ON s.id = v.suggestion_id
         JOIN players p ON p.id = v.player_id
        WHERE s.group_id = $1 AND p.removed_at IS NULL
        ORDER BY p.display_name`,
      [groupId],
    );
    return suggestions.map(({ createdBy, ...s }) => {
      const mine = votes.filter((v) => v.suggestionId === s.id);
      const names = (response: string) => mine.filter((v) => v.response === response).map((v) => v.displayName);
      return {
        ...s,
        votes: { yes: names('yes'), maybe: names('maybe'), no: names('no') },
        myVote: mine.find((v) => v.playerId === me.playerId)?.response ?? null,
        canRemove: me.role === 'admin' || createdBy === me.userId,
      };
    });
  });
}

export function voteOnSuggestion(db: Db, sub: string, groupId: string, suggestionId: string, response: string) {
  return retryOnDuplicate(db, async (query) => {
    const me = await requireMember(query, sub, groupId);
    await requireInGroup(query, 'suggestions', suggestionId, groupId);
    const key = [suggestionId, me.playerId];
    const [existing] = await query(
      'SELECT 1 FROM suggestion_votes WHERE suggestion_id = $1 AND player_id = $2',
      key,
    );
    await query(
      existing
        ? 'UPDATE suggestion_votes SET response = $3 WHERE suggestion_id = $1 AND player_id = $2'
        : 'INSERT INTO suggestion_votes (suggestion_id, player_id, response) VALUES ($1, $2, $3)',
      [...key, response],
    );
  });
}

export function removeSuggestion(db: Db, sub: string, groupId: string, suggestionId: string) {
  return db.transaction(async (query) => {
    const me = await requireMember(query, sub, groupId);
    const [suggestion] = await query<{ createdBy: string }>(
      'SELECT created_by AS "createdBy" FROM suggestions WHERE id = $1 AND group_id = $2',
      [suggestionId, groupId],
    );
    if (!suggestion) throw new ApiError(404, 'Suggestion not found');
    if (me.role !== 'admin' && suggestion.createdBy !== me.userId) {
      throw new ApiError(403, 'Only an admin or the person who suggested it can do that');
    }
    await query('DELETE FROM suggestion_votes WHERE suggestion_id = $1', [suggestionId]);
    await query('DELETE FROM suggestions WHERE id = $1', [suggestionId]);
  });
}

interface Rule {
  scoringRule: ScoringRule;
  bestN?: number;
}

export function createSet(
  db: Db,
  sub: string,
  groupId: string,
  input: { id: string; name: string; decidedBy: 'creator' | 'vote'; scoringRule?: ScoringRule; bestN?: number },
) {
  return retryOnDuplicate(db, async (query) => {
    const me = await requireMember(query, sub, groupId);
    if (!(await isNew(query, 'round_sets', input.id, groupId))) return { created: false, id: input.id };
    await query(
      'INSERT INTO round_sets (id, group_id, name, created_by, decided_by, scoring_rule, best_n) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [input.id, groupId, input.name, me.userId, input.decidedBy, input.scoringRule ?? null, input.bestN ?? null],
    );
    return { created: true, id: input.id };
  });
}

export function listSets(db: Db, sub: string, groupId: string) {
  return db.transaction(async (query) => {
    await requireMember(query, sub, groupId);
    return query(
      `SELECT id, name, decided_by AS "decidedBy", scoring_rule AS "scoringRule", best_n AS "bestN"
         FROM round_sets WHERE group_id = $1 ORDER BY name`,
      [groupId],
    );
  });
}

export function voteOnRule(db: Db, sub: string, groupId: string, setId: string, vote: Rule) {
  return retryOnDuplicate(db, async (query) => {
    const me = await requireMember(query, sub, groupId);
    const set = await getSet(query, groupId, setId);
    if (set.decidedBy !== 'vote' || set.scoringRule) throw new ApiError(409, 'This set is not open for voting');
    const key = [setId, me.playerId];
    const [existing] = await query('SELECT 1 FROM set_rule_votes WHERE set_id = $1 AND voter_player_id = $2', key);
    await query(
      existing
        ? 'UPDATE set_rule_votes SET scoring_rule = $3, best_n = $4 WHERE set_id = $1 AND voter_player_id = $2'
        : 'INSERT INTO set_rule_votes (set_id, voter_player_id, scoring_rule, best_n) VALUES ($1, $2, $3, $4)',
      [...key, vote.scoringRule, vote.bestN ?? null],
    );
  });
}

/** The set's creator settles the rule: directly, or by closing the vote (breaking a tie if needed). */
export function settleRule(db: Db, sub: string, groupId: string, setId: string, choice: Partial<Rule>) {
  return db.transaction(async (query) => {
    const me = await requireMember(query, sub, groupId);
    const set = await getSet(query, groupId, setId);
    if (set.createdBy !== me.userId) throw new ApiError(403, 'Only the person who made the set can do that');

    let rule = choice.scoringRule ? (choice as Rule) : undefined;
    if (set.decidedBy === 'vote') {
      if (set.scoringRule) throw new ApiError(409, 'The vote is already closed');
      const tally = await query<{ scoringRule: ScoringRule; bestN: number | null; votes: number }>(
        `SELECT v.scoring_rule AS "scoringRule", v.best_n AS "bestN", COUNT(*)::int AS votes
           FROM set_rule_votes v JOIN players p ON p.id = v.voter_player_id
          WHERE v.set_id = $1 AND p.removed_at IS NULL
          GROUP BY v.scoring_rule, v.best_n ORDER BY votes DESC`,
        [setId],
      );
      const leaders = tally.filter((t) => t.votes === tally[0].votes);
      if (leaders.length === 1) {
        rule = { scoringRule: leaders[0].scoringRule, bestN: leaders[0].bestN ?? undefined };
      } else if (
        leaders.length > 1 &&
        !leaders.some((l) => l.scoringRule === rule?.scoringRule && l.bestN === (rule?.bestN ?? null))
      ) {
        throw new ApiError(409, 'The vote is tied: send one of the tied rules');
      }
    }
    if (!rule) throw new ApiError(400, 'Send a scoring rule');
    await query('UPDATE round_sets SET scoring_rule = $1, best_n = $2 WHERE id = $3', [
      rule.scoringRule,
      rule.bestN ?? null,
      setId,
    ]);
    return { scoringRule: rule.scoringRule, bestN: rule.bestN ?? null };
  });
}

export async function getSet(query: Query, groupId: string, setId: string) {
  const [set] = await query<{
    decidedBy: string;
    scoringRule: ScoringRule | null;
    bestN: number | null;
    createdBy: string;
  }>(
    `SELECT decided_by AS "decidedBy", scoring_rule AS "scoringRule", best_n AS "bestN", created_by AS "createdBy"
       FROM round_sets WHERE id = $1 AND group_id = $2`,
    [setId, groupId],
  );
  if (!set) throw new ApiError(404, 'Set not found');
  return set;
}
