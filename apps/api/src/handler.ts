import { createHandler } from './app';
import { dsqlDb } from './db';

export const handler = createHandler(dsqlDb(process.env.DSQL_ENDPOINT!, process.env.DB_USER!));
