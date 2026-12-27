import { readFileSync } from 'node:fs';
import path from 'node:path';

/** schema.sql as single statements, because DSQL takes one DDL statement per transaction. */
export function schemaStatements(): string[] {
  return readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .replace(/--.*$/gm, '')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}
