import assert from 'node:assert/strict';
import { test } from 'node:test';

import { handler } from '../src/handler';

const call = (routeKey: string, sub?: string) =>
  handler({ routeKey, requestContext: { authorizer: { jwt: { claims: { sub } } } } } as never) as Promise<{
    statusCode: number;
    body: string;
  }>;

test('health', async () => {
  assert.equal((await call('GET /health')).statusCode, 200);
});

test('me returns the signed-in user', async () => {
  assert.deepEqual(JSON.parse((await call('GET /me', 'abc')).body), { userId: 'abc' });
});

test('unknown route', async () => {
  assert.equal((await call('GET /nope')).statusCode, 404);
});
