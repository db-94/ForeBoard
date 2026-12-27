import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';

export async function handler(
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<APIGatewayProxyResultV2> {
  switch (event.routeKey) {
    case 'GET /health':
      return json(200, { ok: true });
    case 'GET /me':
      // API Gateway has already verified the Cognito token on this route.
      return json(200, { userId: event.requestContext.authorizer.jwt.claims.sub });
    default:
      return json(404, { message: 'Not found' });
  }
}

function json(statusCode: number, body: unknown): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}
