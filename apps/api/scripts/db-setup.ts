// One-time setup of a new, empty DSQL database. Run with AWS admin credentials:
//   DSQL_ENDPOINT=... API_ROLE_ARN=... npm run db:setup -w @foreboard/api
import { AuroraDSQLClient } from '@aws/aurora-dsql-node-postgres-connector';

import { schemaStatements } from '../db/statements';

const { DSQL_ENDPOINT, API_ROLE_ARN } = process.env;
if (!DSQL_ENDPOINT || !/^arn:aws:iam::\d{12}:role\/[\w+=,.@/-]+$/.test(API_ROLE_ARN ?? '')) {
  throw new Error('Set DSQL_ENDPOINT and API_ROLE_ARN from the stack outputs');
}

async function main() {
  const client = new AuroraDSQLClient({ host: DSQL_ENDPOINT!, user: 'admin', database: 'postgres' });
  await client.connect();
  try {
    for (const statement of [
      ...schemaStatements(),
      'CREATE ROLE foreboard_api WITH LOGIN',
      `AWS IAM GRANT foreboard_api TO '${API_ROLE_ARN}'`,
      'GRANT USAGE ON SCHEMA public TO foreboard_api',
      // Only the tables the API uses so far. Grant more as features are added.
      'GRANT SELECT, INSERT, UPDATE ON users, golf_groups, players, invites TO foreboard_api',
    ]) {
      console.log(statement.split('\n')[0]);
      await client.query(statement);
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
