import { randomInt } from 'node:crypto';

import { isNew, requireAdmin, requireMember, retryOnDuplicate } from './access';
import type { Db, Query } from './db';
import { ApiError } from './errors';

export function addGuest(
  db: Db,
  sub: string,
  groupId: string,
  input: { id: string; displayName: string; handicapIndex?: number | null },
) {
  return retryOnDuplicate(db, async (query) => {
    await requireMember(query, sub, groupId);
    if (!(await isNew(query, 'players', input.id, groupId))) return { created: false, id: input.id };
    await query('INSERT INTO players (id, group_id, display_name, handicap_index) VALUES ($1, $2, $3, $4)', [
      input.id,
      groupId,
      input.displayName,
      input.handicapIndex ?? null,
    ]);
    return { created: true, id: input.id };
  });
}

export function updateGuest(
  db: Db,
  sub: string,
  groupId: string,
  playerId: string,
  input: { displayName?: string; handicapIndex?: number | null },
) {
  return db.transaction(async (query) => {
    await requireMember(query, sub, groupId);
    await requireGuest(query, groupId, playerId);
    if (input.displayName !== undefined) {
      await query('UPDATE players SET display_name = $1 WHERE id = $2', [input.displayName, playerId]);
    }
    if (input.handicapIndex !== undefined) {
      await query('UPDATE players SET handicap_index = $1 WHERE id = $2', [input.handicapIndex, playerId]);
    }
  });
}

export function removeGuest(db: Db, sub: string, groupId: string, playerId: string) {
  return db.transaction(async (query) => {
    await requireAdmin(query, sub, groupId);
    await requireGuest(query, groupId, playerId);
    await query('UPDATE players SET removed_at = now() WHERE id = $1', [playerId]);
  });
}

/** The name and handicap are null until the person creates or joins a group. */
export function getMe(db: Db, sub: string) {
  return db.transaction(async (query) => {
    const [user] = await query<{ displayName: string; handicapIndex: number | null }>(
      'SELECT display_name AS "displayName", handicap_index::float AS "handicapIndex" FROM users WHERE cognito_sub = $1',
      [sub],
    );
    return user ?? { displayName: null, handicapIndex: null };
  });
}

/** Updates the signed-in person's own name and handicap, across all their groups. */
export function updateMe(db: Db, sub: string, input: { displayName?: string; handicapIndex?: number | null }) {
  return db.transaction(async (query) => {
    const [user] = await query<{ id: string }>('SELECT id FROM users WHERE cognito_sub = $1', [sub]);
    if (!user) throw new ApiError(404, 'Create or join a group first');
    if (input.displayName !== undefined) {
      await query('UPDATE users SET display_name = $1 WHERE id = $2', [input.displayName, user.id]);
      await query('UPDATE players SET display_name = $1 WHERE user_id = $2', [input.displayName, user.id]);
    }
    if (input.handicapIndex !== undefined) {
      await query('UPDATE users SET handicap_index = $1 WHERE id = $2', [input.handicapIndex, user.id]);
    }
  });
}

export async function leaveGroup(db: Db, sub: string, groupId: string) {
  const me = await db.transaction((query) => requireMember(query, sub, groupId));
  await leave(db, groupId, me.playerId);
}

/** The app must also delete the Cognito user. Safe to call again if something fails partway. */
export async function deleteAccount(db: Db, sub: string) {
  const memberships = await db.transaction((query) =>
    query<{ groupId: string; playerId: string }>(
      `SELECT p.group_id AS "groupId", p.id AS "playerId"
         FROM players p JOIN users u ON u.id = p.user_id
        WHERE u.cognito_sub = $1`,
      [sub],
    ),
  );
  for (const { groupId, playerId } of memberships) await leave(db, groupId, playerId);
  await db.transaction((query) =>
    query(
      `UPDATE users SET cognito_sub = NULL, display_name = 'Deleted user', handicap_index = NULL,
              deleted_at = now()
        WHERE cognito_sub = $1`,
      [sub],
    ),
  );
}

/** If this stops partway, the player is still a member and it can be run again. */
async function leave(db: Db, groupId: string, playerId: string) {
  // Rounds they played alone are erased. Shared rounds stay, under a random name.
  const solo = await db.transaction((query) =>
    query<{ id: string }>(
      `SELECT round_id AS id FROM round_players
        WHERE round_id IN (SELECT round_id FROM round_players WHERE player_id = $1)
        GROUP BY round_id HAVING COUNT(*) = 1`,
      [playerId],
    ),
  );
  // A transaction per round stays within DSQL's limit on rows changed.
  for (const { id } of solo) {
    await db.transaction(async (query) => {
      await query('DELETE FROM scores WHERE round_id = $1', [id]);
      await query('DELETE FROM round_players WHERE round_id = $1', [id]);
      await query('DELETE FROM rounds WHERE id = $1', [id]);
    });
  }
  await db.transaction((query) => anonymize(query, groupId, playerId));
}

async function anonymize(query: Query, groupId: string, playerId: string) {
  await query(
    `UPDATE players SET user_id = NULL, handicap_index = NULL, role = 'member', display_name = $1,
            removed_at = now()
      WHERE id = $2`,
    [`Golfer ${randomInt(1000, 10000)}`, playerId],
  );

  // A group with members left must keep an admin.
  const members = await query<{ id: string; role: string }>(
    `SELECT id, role FROM players
      WHERE group_id = $1 AND user_id IS NOT NULL AND removed_at IS NULL ORDER BY id`,
    [groupId],
  );
  if (members.length && !members.some((m) => m.role === 'admin')) {
    await query("UPDATE players SET role = 'admin' WHERE id = $1", [members[0].id]);
  }
}

async function requireGuest(query: Query, groupId: string, playerId: string) {
  const [guest] = await query(
    'SELECT id FROM players WHERE id = $1 AND group_id = $2 AND user_id IS NULL AND removed_at IS NULL',
    [playerId, groupId],
  );
  if (!guest) throw new ApiError(404, 'Guest not found');
}
