import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import validationConfig from 'src/config/validation.config';
import { NEIGHBOR_CACHE_TABLE } from 'src/database/contract';
import { DatabaseService } from 'src/database/database.service';
import { NeighborService } from 'src/neighbors/neighbor.service';
import { Pm25OutlierAlgorithmService } from './pm25-outlier-algorithm.service';
import { PendingMeasurement, ValidationResult } from './validation.types';

// JS Dates round to milliseconds. Keep the exact PostgreSQL key when draining
// older rows whose timestamps have microseconds.
type CheckedReading = ValidationResult & { groupHash: string; timestampKey: string };
type StagedReading = PendingMeasurement & {
  timestampKey: string;
  neighborIds: number[];
  groupHash: string;
};

const sleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

@Injectable()
export class ValidationWorkerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ValidationWorkerService.name);
  private running = false;

  constructor(
    @Inject(validationConfig.KEY) private readonly config: ConfigType<typeof validationConfig>,
    private readonly database: DatabaseService,
    private readonly neighbors: NeighborService,
    private readonly algorithm: Pm25OutlierAlgorithmService,
  ) {}

  onApplicationBootstrap(): void {
    this.running = true;
    void this.run();
  }

  onApplicationShutdown(): void {
    this.running = false;
  }

  private async run(): Promise<void> {
    this.logger.log('Validation worker started');
    while (this.running) {
      try {
        await this.processNextBatch();
      } catch (error) {
        this.logger.error('Validation worker loop failed', error as Error);
        await sleep(5000);
      }
    }
  }

  private async processNextBatch(): Promise<void> {
    const batchSize = this.config.workerBatchSize;
    const pollInterval = this.config.workerPollIntervalMs;

    if (!this.neighbors.ready) {
      await sleep(pollInterval);
      return;
    }

    const measurements = await this.fetchPending(batchSize);
    if (!measurements.length) {
      await sleep(pollInterval);
      return;
    }

    const results: CheckedReading[] = [];
    for (const measurement of measurements) {
      const { neighborIds, groupHash, timestampKey } = measurement;
      try {
        results.push({
          ...(await this.algorithm.validate(measurement, neighborIds)),
          groupHash,
          timestampKey,
        });
      } catch (error) {
        this.logger.warn(
          `Validation failed for ${measurement.locationId}:${measurement.measuredAt.toISOString()}: ${(error as Error).message}`,
        );
        results.push({
          locationId: measurement.locationId,
          measuredAt: measurement.measuredAt,
          status: 'FAILED',
          groupHash,
          timestampKey,
          isPm25Outlier: false,
        });
      }
    }

    await this.persistResults(results);
    this.logger.debug(`Processed ${results.length} measurements`);
  }

  private async fetchPending(limit: number): Promise<StagedReading[]> {
    // An inner join keeps absent targets from blocking the oldest-first scan.
    return this.database.readings
      .query()
      .alias('m')
      .join(`${NEIGHBOR_CACHE_TABLE} as n`, 'm.location_id', 'n.location_id')
      .select(
        'm.location_id',
        'm.measured_at',
        'm.pm25',
        'n.neighbor_ids',
        'n.group_hash',
        this.database.db.raw('m.measured_at::text AS timestamp_key'),
      )
      .where('m.validation_status', 'PENDING')
      .orderBy(['m.created_at', 'm.location_id', 'm.measured_at'])
      .limit(limit)
      .castTo<StagedReading[]>();
  }

  private async persistResults(results: CheckedReading[]): Promise<void> {
    await this.database.query(
      `
        UPDATE ${this.database.staging} AS m
        SET validation_status = v.status::${this.database.statusType},
            is_pm25_outlier = v.outlier, validated_at = now() AT TIME ZONE 'UTC'
        FROM unnest(?::int[],?::timestamp[],?::text[],?::boolean[],?::text[])
          v(location_id,measured_at,status,outlier,group_hash)
        JOIN ${NEIGHBOR_CACHE_TABLE} n USING (location_id,group_hash)
        JOIN ${this.database.locations} l ON l.location_id = n.location_id
          AND l.comparison_group = n.comparison_group
        WHERE m.location_id = v.location_id AND m.measured_at = v.measured_at
          AND m.validation_status = 'PENDING' AND m.copied_at IS NULL
      `,
      [
        results.map((r) => r.locationId),
        results.map((r) => r.timestampKey),
        results.map((r) => r.status),
        results.map((r) => r.isPm25Outlier),
        results.map((r) => r.groupHash),
      ],
    );
  }
}
