import { randomUUID } from 'node:crypto';

import { PGlite } from '@electric-sql/pglite';

import { migrate } from '../db/migrate';
import { createHandler } from '../src/app';
import type { Query } from '../src/db';

// An in-process Postgres stands in for DSQL. It has no INDEX ASYNC.
export const pg = new PGlite();
const handler = createHandler({
  transaction: (work) =>
    pg.transaction((tx) => work(async (sql, params) => (await tx.query(sql, params)).rows as never)),
});

export const applied: string[] = [];
export const autocommit: Query = async (sql, params) =>
  (await pg.query(sql.replace('INDEX ASYNC', 'INDEX'), params)).rows as never;

export async function setUpDatabase() {
  await pg.query('CREATE ROLE foreboard_api');
  await migrate(autocommit, (message) => applied.push(message));
}

export async function call(routeKey: string, sub: string, body?: unknown, pathParameters?: Record<string, string>) {
  const response = await handler({
    routeKey,
    pathParameters,
    body: body === undefined ? undefined : JSON.stringify(body),
    requestContext: { authorizer: { jwt: { claims: { sub } } } },
  } as never);
  return { status: response.statusCode, body: response.body ? JSON.parse(response.body) : undefined };
}

export async function newGroup(owner: string) {
  const groupId = randomUUID();
  await call('POST /groups', owner, { id: groupId, name: 'Saturday', displayName: 'Owner' });
  return groupId;
}

