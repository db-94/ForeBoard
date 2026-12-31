import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { Query } from '../src/db';

const directory = path.join(__dirname, 'migrations');
const ALREADY_EXISTS = ['42P07', '42710']; // table or index, role or constraint

/**
 * Applies whatever hasn't run yet. `query` must autocommit, because DSQL takes one DDL statement
 * per transaction. That also means a migration can stop halfway, so progress is kept per statement.
 */
export async function migrate(query: Query, log: (message: string) => void = () => {}) {
  await run(
    query,
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name text NOT NULL, step int NOT NULL, applied_at timestamptz NOT NULL DEFAULT now(),
       PRIMARY KEY (name, step))`,
  );
  const done = new Set(
    (await query<{ name: string; step: number }>('SELECT name, step FROM schema_migrations')).map(
      (row) => `${row.name}:${row.step}`,
    ),
  );

  for (const name of readdirSync(directory).filter((file) => file.endsWith('.sql')).sort()) {
    const statements = split(readFileSync(path.join(directory, name), 'utf8'));
    for (const [step, statement] of statements.entries()) {
      if (done.has(`${name}:${step}`)) continue;
      log(`${name} [${step + 1}/${statements.length}] ${statement.split('\n')[0]}`);
      await runOnce(query, statement);
      await run(query, 'INSERT INTO schema_migrations (name, step) VALUES ($1, $2)', [name, step]);
    }
  }
}

/** Runs a statement, accepting that an interrupted earlier run may already have done it. */
export async function runOnce(query: Query, statement: string) {
  try {
    await run(query, statement);
  } catch (error) {
    if (!ALREADY_EXISTS.includes((error as { code: string }).code)) throw error;
  }
}

/** DSQL can reject a statement that follows a schema change. Trying again is safe. */
async function run(query: Query, statement: string, params?: unknown[]) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await query(statement, params);
    } catch (error) {
      const { code } = error as { code?: string };
      if (attempt >= 5 || !['40001', 'OC000', 'OC001'].includes(code ?? '')) throw error;
    }
  }
}

function split(sql: string) {
  return sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}
