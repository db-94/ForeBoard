import { AuroraDSQLPool } from '@aws/aurora-dsql-node-postgres-connector';

export type Query = <Row = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<Row[]>;

export interface Db {
  /** Runs `work` in one transaction. It may be run again after a write conflict. */
  transaction<T>(work: (query: Query) => Promise<T>): Promise<T>;
}

export function dsqlDb(host: string, user: string): Db {
  const pool = new AuroraDSQLPool({ host, user, database: 'postgres', max: 1 });
  return {
    // The connector retries DSQL's write conflicts.
    transaction: (work) =>
      pool.transaction((client) =>
        work(async (sql, params) => (await client.query(sql, params)).rows as never),
      ),
  };
}
