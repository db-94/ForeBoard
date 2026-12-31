// Runs the API on this computer, with no AWS: `npm run api` from the repo root.
// Sign-in is a stand-in that trusts whatever name it is given, so this must never be deployed.
import { mkdirSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';

import { createHandler, routes } from '../src/app';
import { pgliteDb, setUpDatabase } from './pglite';

const PORT = Number(process.env.PORT ?? 8787);
const DATA = path.join(__dirname, '../.local-db');
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const matchers = ['GET /health', ...Object.keys(routes)].map((routeKey) => {
  const [method, template] = routeKey.split(' ');
  return { routeKey, method, pattern: new RegExp(`^${template.replace(/\{(\w+)\}/g, '(?<$1>[^/]+)')}$`) };
});

function findRoute(method: string, pathname: string) {
  for (const route of matchers) {
    const match = route.method === method && route.pattern.exec(pathname);
    if (match) return { routeKey: route.routeKey, pathParameters: { ...match.groups } };
  }
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

async function main() {
  const server = createServer();
  // Take the port before opening the database: two servers sharing one would corrupt it.
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });

  mkdirSync(DATA, { recursive: true });
  const pg = new PGlite(DATA);
  await setUpDatabase(pg, console.log);
  const handler = createHandler(pgliteDb(pg));

  server.on('request', async (request, response) => {
    const method = request.method ?? 'GET';
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    const { origin, authorization } = request.headers;
    if (origin && LOCAL_ORIGIN.test(origin)) {
      response.setHeader('access-control-allow-origin', origin);
      response.setHeader('access-control-allow-headers', 'authorization, content-type');
      response.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE');
      response.setHeader('vary', 'origin');
    }
    const send = (status: number, body?: string) => {
      console.log(`${method} ${pathname} ${status}`);
      response.writeHead(status, body ? { 'content-type': 'application/json' } : undefined).end(body);
    };

    try {
      if (method === 'OPTIONS') return void response.writeHead(204).end();
      const route = findRoute(method, pathname);
      if (!route) return send(404, '{"message":"Not found"}');
      // The app signs in locally with "Bearer local.<name>".
      const sub = /^Bearer (local\..+)$/.exec(authorization ?? '')?.[1];
      if (!sub && route.routeKey !== 'GET /health') return send(401, '{"message":"Unauthorized"}');

      const result = await handler({
        ...route,
        body: (await readBody(request)) || undefined,
        requestContext: { authorizer: { jwt: { claims: { sub } } } },
      } as never);
      send(result.statusCode!, result.body);
    } catch (error) {
      console.error(error);
      send(500, '{"message":"Something went wrong"}');
    }
  });

  const stop = () => {
    server.close();
    server.closeAllConnections();
    void pg.close().then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  console.log(`ForeBoard API on http://localhost:${PORT}`);
}

main().catch((error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is already in use` : error);
  process.exit(1);
});
