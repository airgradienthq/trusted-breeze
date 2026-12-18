import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configModuleOptions } from './config/configuration';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health.controller';
import { NeighborRepository } from './neighbors/neighbor.repository';
import { NeighborService } from './neighbors/neighbor.service';
import { Pm25OutlierAlgorithmService } from './validation/pm25-outlier-algorithm.service';
import { ValidationWorkerService } from './validation/validation-worker.service';

@Module({
  imports: [ConfigModule.forRoot(configModuleOptions), DatabaseModule],
  controllers: [HealthController],
  providers: [
    NeighborRepository,
    NeighborService,
    Pm25OutlierAlgorithmService,
    ValidationWorkerService,
  ],
})
export class AppModule {}
