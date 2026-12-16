import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { envValidationSchema } from './config/env';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health.controller';
import { NeighborRepository } from './neighbors/neighbor.repository';
import { NeighborService } from './neighbors/neighbor.service';
import { ServiceTokenGuard } from './auth/service-token.guard';
import { ValkeyModule } from './valkey/valkey.module';
import { Pm25OutlierAlgorithmService } from './validation/pm25-outlier-algorithm.service';
import { ValidationController } from './validation/validation.controller';
import { ValidationQueueService } from './validation/validation-queue.service';
import { ValidationWorkerService } from './validation/validation-worker.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: { abortEarly: false, allowUnknown: true },
    }),
    DatabaseModule,
    ValkeyModule,
  ],
  controllers: [HealthController, ValidationController],
  providers: [
    ServiceTokenGuard,
    NeighborRepository,
    NeighborService,
    ValidationQueueService,
    Pm25OutlierAlgorithmService,
    ValidationWorkerService,
  ],
})
export class AppModule {}
