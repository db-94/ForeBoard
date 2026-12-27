import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type { Db, Query } from './db';
import { ApiError } from './errors';

const INVITE_DAYS = 7;

export async function createGroup(
  db: Db,
  sub: string,
  input: { id: string; name: string; displayName: string },
) {
  return retryOnDuplicate(db, async (query) => {
    const [existing] = await query('SELECT id FROM golf_groups WHERE id = $1', [input.id]);
    if (existing) {
      // The app may resend a create it never got an answer to.
      if (await findMember(query, sub, input.id)) return { created: false, id: input.id };
      throw new ApiError(409, 'That group ID is already in use');
    }
    const userId = await ensureUser(query, sub, input.displayName);
    await query('INSERT INTO golf_groups (id, name, created_by) VALUES ($1, $2, $3)', [
      input.id,
      input.name,
      userId,
    ]);
    await addPlayer(query, input.id, userId, input.displayName, 'admin');
    return { created: true, id: input.id };
  });
}

export function listGroups(db: Db, sub: string) {
  return db.transaction((query) =>
    query<{ id: string; name: string; role: string }>(
      `SELECT g.id, g.name, p.role
         FROM golf_groups g
         JOIN players p ON p.group_id = g.id
         JOIN users u ON u.id = p.user_id
        WHERE u.cognito_sub = $1 AND p.removed_at IS NULL
        ORDER BY g.name`,
      [sub],
    ),
  );
}

export function getGroup(db: Db, sub: string, groupId: string) {
  return db.transaction(async (query) => {
    const me = await requireMember(query, sub, groupId);
    const [group] = await query<{ id: string; name: string }>(
      'SELECT id, name FROM golf_groups WHERE id = $1',
      [groupId],
    );
    const players = await query<{ id: string; displayName: string; role: string; isGuest: boolean }>(
      `SELECT id, display_name AS "displayName", role, user_id IS NULL AS "isGuest"
         FROM players
        WHERE group_id = $1 AND removed_at IS NULL
        ORDER BY display_name`,
      [groupId],
    );
    return { ...group, players: players.map((p) => ({ ...p, isYou: p.id === me.playerId })) };
  });
}

export function createInvite(db: Db, sub: string, groupId: string) {
  const id = randomUUID();
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  return db.transaction(async (query) => {
    const me = await requireAdmin(query, sub, groupId);
    await query(
      'INSERT INTO invites (id, group_id, token_hash, created_by, expires_at) VALUES ($1, $2, $3, $4, $5)',
      [id, groupId, hash(token), me.userId, expiresAt],
    );
    return { id, token, expiresAt };
  });
}

export function revokeInvite(db: Db, sub: string, groupId: string, inviteId: string) {
  return db.transaction(async (query) => {
    await requireAdmin(query, sub, groupId);
    const revoked = await query(
      `UPDATE invites SET revoked_at = COALESCE(revoked_at, now())
        WHERE id = $1 AND group_id = $2 RETURNING id`,
      [inviteId, groupId],
    );
    if (revoked.length === 0) throw new ApiError(404, 'Invite not found');
  });
}

export function acceptInvite(db: Db, sub: string, input: { token: string; displayName: string }) {
  return retryOnDuplicate(db, async (query) => {
    const [invite] = await query<{ groupId: string }>(
      `SELECT group_id AS "groupId" FROM invites
        WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
      [hash(input.token)],
    );
    // One message for unknown, expired and revoked, so a caller learns nothing about the token.
    if (!invite) throw new ApiError(404, 'This invite is not valid');

    if (!(await findMember(query, sub, invite.groupId))) {
      const userId = await ensureUser(query, sub, input.displayName);
      await addPlayer(query, invite.groupId, userId, input.displayName, 'member');
    }
    return { groupId: invite.groupId };
  });
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** Two requests can race to insert the same row. The second attempt sees the first one's row. */
async function retryOnDuplicate<T>(db: Db, work: (query: Query) => Promise<T>): Promise<T> {
  try {
    return await db.transaction(work);
  } catch (error) {
    if ((error as { code?: string }).code !== '23505') throw error;
    return db.transaction(work);
  }
}

async function findMember(query: Query, sub: string, groupId: string) {
  const [member] = await query<{ userId: string; playerId: string; role: string }>(
    `SELECT u.id AS "userId", p.id AS "playerId", p.role
       FROM players p
       JOIN users u ON u.id = p.user_id
      WHERE u.cognito_sub = $1 AND p.group_id = $2 AND p.removed_at IS NULL`,
    [sub, groupId],
  );
  return member;
}

async function requireMember(query: Query, sub: string, groupId: string) {
  const member = await findMember(query, sub, groupId);
  // Not 403: people outside a group shouldn't learn that it exists.
  if (!member) throw new ApiError(404, 'Group not found');
  return member;
}

async function requireAdmin(query: Query, sub: string, groupId: string) {
  const member = await requireMember(query, sub, groupId);
  if (member.role !== 'admin') throw new ApiError(403, 'Only a group admin can do that');
  return member;
}

async function ensureUser(query: Query, sub: string, displayName: string) {
  const [user] = await query<{ id: string }>('SELECT id FROM users WHERE cognito_sub = $1', [sub]);
  if (user) return user.id;
  const id = randomUUID();
  await query('INSERT INTO users (id, cognito_sub, display_name) VALUES ($1, $2, $3)', [id, sub, displayName]);
  return id;
}

async function addPlayer(query: Query, groupId: string, userId: string, displayName: string, role: string) {
  await query('INSERT INTO players (id, group_id, user_id, display_name, role) VALUES ($1, $2, $3, $4, $5)', [
    randomUUID(),
    groupId,
    userId,
    displayName,
    role,
  ]);
}
