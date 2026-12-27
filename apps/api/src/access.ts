import { randomUUID } from 'node:crypto';

import type { Db, Query } from './db';
import { ApiError } from './errors';

export async function findMember(query: Query, sub: string, groupId: string) {
  const [member] = await query<{ userId: string; playerId: string; role: string }>(
    `SELECT u.id AS "userId", p.id AS "playerId", p.role
       FROM players p
       JOIN users u ON u.id = p.user_id
      WHERE u.cognito_sub = $1 AND p.group_id = $2 AND p.removed_at IS NULL`,
    [sub, groupId],
  );
  return member;
}

export async function requireMember(query: Query, sub: string, groupId: string) {
  const member = await findMember(query, sub, groupId);
  // Not 403: people outside a group shouldn't learn that it exists.
  if (!member) throw new ApiError(404, 'Group not found');
  return member;
}

export async function requireAdmin(query: Query, sub: string, groupId: string) {
  const member = await requireMember(query, sub, groupId);
  if (member.role !== 'admin') throw new ApiError(403, 'Only a group admin can do that');
  return member;
}

export async function ensureUser(query: Query, sub: string, displayName: string) {
  const [user] = await query<{ id: string }>('SELECT id FROM users WHERE cognito_sub = $1', [sub]);
  if (user) return user.id;
  const id = randomUUID();
  await query('INSERT INTO users (id, cognito_sub, display_name) VALUES ($1, $2, $3)', [id, sub, displayName]);
  return id;
}

/** Throws 404 unless the row belongs to the group. `table` must be a fixed name, never input. */
export async function requireInGroup(
  query: Query,
  table: 'courses' | 'rounds' | 'round_sets' | 'suggestions' | 'players',
  id: string,
  groupId: string,
) {
  const [row] = await query(`SELECT id FROM ${table} WHERE id = $1 AND group_id = $2`, [id, groupId]);
  if (!row) throw new ApiError(404, 'Not found');
}

/**
 * IDs are made by the app, which may resend a create it never got an answer to. Returns false if
 * the group already has this row.
 */
export async function isNew(
  query: Query,
  table: 'courses' | 'rounds' | 'round_sets' | 'suggestions' | 'players',
  id: string,
  groupId: string,
) {
  const [row] = await query<{ groupId: string }>(`SELECT group_id AS "groupId" FROM ${table} WHERE id = $1`, [id]);
  if (!row) return true;
  if (row.groupId === groupId) return false;
  throw new ApiError(409, 'That ID is already in use');
}

/** Two requests can race to insert the same row. The second attempt sees the first one's row. */
export async function retryOnDuplicate<T>(db: Db, work: (query: Query) => Promise<T>): Promise<T> {
  try {
    return await db.transaction(work);
  } catch (error) {
    if ((error as { code?: string }).code !== '23505') throw error;
    return db.transaction(work);
  }
}
