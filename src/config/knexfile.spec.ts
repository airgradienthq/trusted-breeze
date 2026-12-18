import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDatabaseSettings } from './database.config';
import { getEnvFilePaths } from './env-file-paths';

describe('Knex configuration', () => {
  it('selects the same environment files as the application', () => {
    expect(getEnvFilePaths('production')).toEqual(['.env']);
    expect(getEnvFilePaths('staging')).toEqual(['.env.staging']);
    expect(getEnvFilePaths('development')).toEqual(['.env.development']);
    expect(getEnvFilePaths('test')).toEqual([]);
  });

  it('shares database settings, keeps process overrides and isolates migration history', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'breeze-knex-'));
    const originalEnv = process.env;
    const cwd = process.cwd();
    try {
      writeFileSync(
        join(directory, '.env.staging'),
        [
          'DATABASE_HOST=file-host',
          'DATABASE_PORT=6543',
          'DATABASE_NAME=sample',
          'DATABASE_USER=postgres',
          'DATABASE_PASSWORD=',
          'BREEZE_STAGING_TABLE=partner.samples',
        ].join('\n'),
      );
      process.chdir(directory);
      process.env = { NODE_ENV: 'staging', DATABASE_HOST: 'override-host' };
      const { default: config } = await import('../../knexfile');
      const settings = getDatabaseSettings();
      expect(settings.stagingTable).toBe('partner.samples');
      expect(config.connection).toEqual(settings.connection);
      expect(config.connection).toMatchObject({ host: 'override-host', port: 6543 });
      expect(config.migrations).toMatchObject({
        schemaName: 'trusted_breeze',
        tableName: 'schema_migrations',
        directory: './database/migrations',
        extension: 'ts',
      });
    } finally {
      process.chdir(cwd);
      process.env = originalEnv;
      rmSync(directory, { recursive: true });
    }
  });
});
