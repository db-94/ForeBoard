import { randomUUID } from 'node:crypto';

import { PGlite } from '@electric-sql/pglite';

import * as local from '../local/pglite';
import { createHandler } from '../src/app';

export const pg = new PGlite();
const handler = createHandler(local.pgliteDb(pg));

export const applied: string[] = [];
export const autocommit = local.autocommit(pg);
export const setUpDatabase = () => local.setUpDatabase(pg, (message) => applied.push(message));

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

