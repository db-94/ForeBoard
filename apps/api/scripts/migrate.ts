// Brings a stage's database up to date. The deploy workflow runs this after `cdk deploy`.
//   DSQL_ENDPOINT=... API_ROLE_ARN=... npm run db:migrate -w @foreboard/api
import { AuroraDSQLClient } from '@aws/aurora-dsql-node-postgres-connector';

import { migrate, runOnce } from '../db/migrate';
import type { Query } from '../src/db';

const { DSQL_ENDPOINT, API_ROLE_ARN } = process.env;
if (!DSQL_ENDPOINT || !/^arn:aws:iam::\d{12}:role\/[\w+=,.@/-]+$/.test(API_ROLE_ARN ?? '')) {
  throw new Error('Set DSQL_ENDPOINT and API_ROLE_ARN from the stack outputs');
}

async function main() {
  const client = new AuroraDSQLClient({ host: DSQL_ENDPOINT!, user: 'admin', database: 'postgres' });
  await client.connect();
  const query: Query = async (sql, params) => (await client.query(sql, params)).rows as never;
  try {
    // The migrations grant to this role, so it has to exist first.
    await runOnce(query, 'CREATE ROLE foreboard_api WITH LOGIN');
    await runOnce(query, `AWS IAM GRANT foreboard_api TO '${API_ROLE_ARN}'`);
    await migrate(query, console.log);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
