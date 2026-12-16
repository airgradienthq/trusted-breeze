import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { connectWithRetry } from 'src/config/dependency-connection';
import { DATABASE_POOL, DatabaseService } from './database.service';

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_POOL,
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const host = config.getOrThrow<string>('DATABASE_HOST');
        const port = config.getOrThrow<number>('DATABASE_PORT');
        const pool = new Pool({
          host,
          port,
          user: config.getOrThrow<string>('DATABASE_USER'),
          password: config.getOrThrow<string>('DATABASE_PASSWORD'),
          database: config.getOrThrow<string>('DATABASE_NAME'),
        });
        return connectWithRetry({
          name: 'PostgreSQL (measurement database)',
          address: `${host}:${port}`,
          retryIntervalMs: config.getOrThrow<number>('DEPENDENCY_RETRY_INTERVAL_MS'),
          connect: async () => {
            await pool.query('SELECT 1');
            return pool;
          },
          logger: new Logger('PostgreSQLConnection'),
        });
      },
    },
    DatabaseService,
  ],
  exports: [DatabaseService],
})
export class DatabaseModule {}
