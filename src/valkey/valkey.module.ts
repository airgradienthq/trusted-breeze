import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GlideClient } from '@valkey/valkey-glide';
import { connectWithRetry } from 'src/config/dependency-connection';
import { VALKEY_CLIENT, ValkeyService } from './valkey.service';

@Global()
@Module({
  providers: [
    {
      provide: VALKEY_CLIENT,
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const host = config.getOrThrow<string>('VALKEY_HOST');
        const port = config.getOrThrow<number>('VALKEY_PORT');
        return connectWithRetry({
          name: 'Valkey (validation queue and neighbour cache)',
          address: `${host}:${port}`,
          retryIntervalMs: config.getOrThrow<number>('DEPENDENCY_RETRY_INTERVAL_MS'),
          connect: () =>
            GlideClient.createClient({
              addresses: [{ host, port }],
              databaseId: config.getOrThrow<number>('VALKEY_DB_ID'),
            }),
          logger: new Logger('ValkeyConnection'),
        });
      },
    },
    ValkeyService,
  ],
  exports: [ValkeyService],
})
export class ValkeyModule {}
