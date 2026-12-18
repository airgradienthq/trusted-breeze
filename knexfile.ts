import type { Knex } from 'knex';
import type { Client } from 'pg';
import { getDatabaseSettings } from './src/config/database.config';
import { loadEnvFiles } from './src/config/load-env-files';
import { BREEZE_SCHEMA } from './src/database/contract';

export function createKnexConfig(env?: NodeJS.ProcessEnv): Knex.Config {
  const database = getDatabaseSettings(env);

  return {
    client: 'postgresql',
    connection: database.connection,
    pool: {
      // Knex creates its ledger before the first migration runs. Only the CLI
      // bootstraps this schema, so the application pool never runs DDL.
      afterCreate(connection: Client, done: (error: Error | null, client: Client) => void) {
        connection.query(`CREATE SCHEMA IF NOT EXISTS "${BREEZE_SCHEMA}"`, (error) =>
          done(error, connection),
        );
      },
    },
    migrations: {
      directory: './database/migrations',
      schemaName: BREEZE_SCHEMA,
      tableName: 'schema_migrations',
      extension: 'ts',
      disableMigrationsListValidation: true,
    },
  };
}

loadEnvFiles();

export default createKnexConfig();
