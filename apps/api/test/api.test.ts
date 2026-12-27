import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { PGlite } from '@electric-sql/pglite';

import { migrate } from '../db/migrate';
import { createHandler } from '../src/app';
import type { Query } from '../src/db';

// An in-process Postgres stands in for DSQL. It has no INDEX ASYNC.
const pg = new PGlite();
const handler = createHandler({
  transaction: (work) =>
    pg.transaction((tx) => work(async (sql, params) => (await tx.query(sql, params)).rows as never)),
});

const applied: string[] = [];
const autocommit: Query = async (sql, params) =>
  (await pg.query(sql.replace('INDEX ASYNC', 'INDEX'), params)).rows as never;

before(async () => {
  await pg.query('CREATE ROLE foreboard_api');
  await migrate(autocommit, (message) => applied.push(message));
});

test('migrations run once, and can resume after stopping partway', async () => {
  assert.ok(applied.length > 0);
  const again: string[] = [];
  await migrate(autocommit, (message) => again.push(message));
  assert.equal(again.length, 0);
  // As if the run had stopped after creating a table but before recording it.
  await pg.query('DELETE FROM schema_migrations WHERE step = 0');
  await migrate(autocommit, (message) => again.push(message));
  assert.equal(again.length, 1);
});

async function call(routeKey: string, sub: string, body?: unknown, pathParameters?: Record<string, string>) {
  const response = await handler({
    routeKey,
    pathParameters,
    body: body === undefined ? undefined : JSON.stringify(body),
    requestContext: { authorizer: { jwt: { claims: { sub } } } },
  } as never);
  return { status: response.statusCode, body: response.body ? JSON.parse(response.body) : undefined };
}

async function newGroup(owner: string) {
  const groupId = randomUUID();
  await call('POST /groups', owner, { id: groupId, name: 'Saturday', displayName: 'Owner' });
  return groupId;
}

const invite = async (sub: string, groupId: string) =>
  call('POST /groups/{groupId}/invites', sub, undefined, { groupId });
const accept = (sub: string, token: string) =>
  call('POST /invites/accept', sub, { token, displayName: 'Friend' });

test('health', async () => {
  assert.equal((await call('GET /health', '')).status, 200);
});

test('the creator is the group admin, and resending the create is harmless', async () => {
  const input = { id: randomUUID(), name: 'Sunday', displayName: 'Sam' };
  assert.equal((await call('POST /groups', 'creator', input)).status, 201);
  assert.equal((await call('POST /groups', 'creator', input)).status, 200);
  assert.equal((await call('POST /groups', 'someone-else', input)).status, 409);
  assert.deepEqual((await call('GET /groups', 'creator')).body.groups, [
    { id: input.id, name: 'Sunday', role: 'admin' },
  ]);
});

test('an invited person joins once', async () => {
  const groupId = await newGroup('a1');
  const { body } = await invite('a1', groupId);
  assert.equal((await accept('a2', body.token)).status, 200);
  assert.equal((await accept('a2', body.token)).status, 200);
  const group = (await call('GET /groups/{groupId}', 'a2', undefined, { groupId })).body;
  assert.equal(group.players.length, 2);
});

test('the invite token is not stored', async () => {
  const groupId = await newGroup('t1');
  const { body } = await invite('t1', groupId);
  const { rows } = await pg.query('SELECT 1 FROM invites WHERE token_hash = $1', [body.token]);
  assert.equal(rows.length, 0);
});

test('outsiders cannot see a group or invite to it, and members cannot invite', async () => {
  const groupId = await newGroup('b1');
  assert.equal((await call('GET /groups/{groupId}', 'outsider', undefined, { groupId })).status, 404);
  assert.equal((await invite('outsider', groupId)).status, 404);
  const { body } = await invite('b1', groupId);
  await accept('b2', body.token);
  assert.equal((await invite('b2', groupId)).status, 403);
});

test('revoked, expired and unknown invites are refused', async () => {
  const groupId = await newGroup('c1');
  const revoked = (await invite('c1', groupId)).body;
  const ids = { groupId, inviteId: revoked.id };
  assert.equal((await call('DELETE /groups/{groupId}/invites/{inviteId}', 'c1', undefined, ids)).status, 204);
  const expired = (await invite('c1', groupId)).body;
  await pg.query("UPDATE invites SET expires_at = now() - interval '1 minute' WHERE id = $1", [expired.id]);
  for (const token of [revoked.token, expired.token, 'nonsense']) {
    assert.equal((await accept('c2', token)).status, 404);
  }
});

test("an admin cannot revoke another group's invite", async () => {
  const mine = await newGroup('d1');
  const theirs = await newGroup('d2');
  const other = (await invite('d2', theirs)).body;
  const ids = { groupId: mine, inviteId: other.id };
  assert.equal((await call('DELETE /groups/{groupId}/invites/{inviteId}', 'd1', undefined, ids)).status, 404);
});

test('bad input is rejected', async () => {
  assert.equal((await call('POST /groups', 'e1', { id: 'x', name: ' ', displayName: 'E' })).status, 400);
  assert.equal((await call('GET /groups/{groupId}', 'e1', undefined, { groupId: 'x' })).status, 404);
});
