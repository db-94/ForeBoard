import type { PGlite } from '@electric-sql/pglite';

import { migrate, runOnce } from '../db/migrate';
import type { Db, Query } from '../src/db';

/** An in-process Postgres stands in for DSQL, for tests and local development only. */
export function pgliteDb(pg: PGlite): Db {
  return {
    transaction: (work) =>
      pg.transaction((tx) => work(async (sql, params) => (await tx.query(sql, params)).rows as never)),
  };
}

/** Plain Postgres has no INDEX ASYNC. */
export function autocommit(pg: PGlite): Query {
  return async (sql, params) => (await pg.query(sql.replace('INDEX ASYNC', 'INDEX'), params)).rows as never;
}

export async function setUpDatabase(pg: PGlite, log?: (message: string) => void) {
  const query = autocommit(pg);
  await runOnce(query, 'CREATE ROLE foreboard_api');
  await migrate(query, log);
}
