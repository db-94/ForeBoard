import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { z } from 'zod';

import type { Db } from './db';
import { ApiError } from './errors';
import * as groups from './groups';

const name = (max: number) => z.string().trim().min(1).max(max);
const newGroup = z.object({ id: z.uuid(), name: name(80), displayName: name(50) });
const acceptance = z.object({ token: name(100), displayName: name(50) });

export function createHandler(db: Db) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyStructuredResultV2> => {
    try {
      return await route(db, event);
    } catch (error) {
      if (error instanceof ApiError) return json(error.statusCode, { message: error.message });
      console.error(error);
      return json(500, { message: 'Something went wrong' });
    }
  };
}

async function route(db: Db, event: APIGatewayProxyEventV2WithJWTAuthorizer) {
  if (event.routeKey === 'GET /health') return json(200, { ok: true });

  // API Gateway has already verified the Cognito token on every other route.
  const sub = event.requestContext.authorizer.jwt.claims.sub as string;
  const id = (key: string) => {
    const parsed = z.uuid().safeParse(event.pathParameters?.[key]);
    if (!parsed.success) throw new ApiError(404, 'Not found');
    return parsed.data;
  };

  switch (event.routeKey) {
    case 'GET /me':
      return json(200, { userId: sub });
    case 'GET /groups':
      return json(200, { groups: await groups.listGroups(db, sub) });
    case 'POST /groups': {
      const result = await groups.createGroup(db, sub, body(event, newGroup));
      return json(result.created ? 201 : 200, { id: result.id });
    }
    case 'GET /groups/{groupId}':
      return json(200, await groups.getGroup(db, sub, id('groupId')));
    case 'POST /groups/{groupId}/invites':
      return json(201, await groups.createInvite(db, sub, id('groupId')));
    case 'DELETE /groups/{groupId}/invites/{inviteId}':
      await groups.revokeInvite(db, sub, id('groupId'), id('inviteId'));
      return { statusCode: 204 };
    case 'POST /invites/accept':
      return json(200, await groups.acceptInvite(db, sub, body(event, acceptance)));
    default:
      throw new ApiError(404, 'Not found');
  }
}

function body<T>(event: APIGatewayProxyEventV2WithJWTAuthorizer, schema: z.ZodType<T>): T {
  const text = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body;
  let value: unknown;
  try {
    value = JSON.parse(text ?? '');
  } catch {
    throw new ApiError(400, 'The body must be JSON');
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, z.prettifyError(parsed.error));
  return parsed.data;
}

function json(statusCode: number, value: unknown): APIGatewayProxyStructuredResultV2 {
  return { statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) };
}
