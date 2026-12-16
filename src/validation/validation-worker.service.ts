import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from 'src/database/database.service';
import { NeighborService } from 'src/neighbors/neighbor.service';
import { Pm25OutlierAlgorithmService } from './pm25-outlier-algorithm.service';
import { ValidationQueueService } from './validation-queue.service';
import { PendingMeasurement, ValidationResult } from './validation.types';

type QueuedReading = PendingMeasurement & { listVersion: string | null };

const sleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

@Injectable()
export class ValidationWorkerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ValidationWorkerService.name);
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly database: DatabaseService,
    private readonly queue: ValidationQueueService,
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
    const batchSize = this.config.getOrThrow<number>('OUTLIER_WORKER_BATCH_SIZE');
    const pollInterval = this.config.getOrThrow<number>('OUTLIER_WORKER_POLL_INTERVAL_MS');
    let measurements: QueuedReading[] = [];

    try {
      const keys = await this.queue.pop(batchSize);
      if (keys.length > 0) measurements = await this.fetchPendingByQueueKeys(keys);
    } catch (error) {
      this.logger.warn(`Valkey queue read failed: ${(error as Error).message}`);
    }

    if (measurements.length === 0) {
      if (!this.config.getOrThrow<boolean>('OUTLIER_WORKER_DB_SCAN_ENABLED')) {
        await sleep(pollInterval);
        return;
      }
      measurements = await this.fetchPendingByDbScan(batchSize);
      if (measurements.length === 0) {
        await sleep(pollInterval);
        return;
      }
    }

    const results: ValidationResult[] = [];
    const deferred: PendingMeasurement[] = [];
    for (const measurement of measurements) {
      try {
        const neighborIds =
          measurement.listVersion === null
            ? null
            : await this.neighbors.getNeighbors(measurement.locationId, measurement.listVersion);
        if (neighborIds === null) {
          deferred.push(measurement);
          continue;
        }
        results.push(await this.algorithm.validate(measurement, neighborIds));
      } catch (error) {
        this.logger.warn(
          `Validation failed for ${measurement.locationId}:${measurement.measuredAt.toISOString()}: ${(error as Error).message}`,
        );
        results.push({
          locationId: measurement.locationId,
          measuredAt: measurement.measuredAt,
          status: 'FAILED',
          isPm25Outlier: false,
        });
      }
    }

    await this.persistResults(results);
    if (deferred.length) {
      await this.queue.enqueue(deferred);
      await sleep(pollInterval);
    }
    this.logger.debug(`Processed ${results.length} measurements`);
  }

  private parseQueueKey(key: string): { locationId: number; measuredAtMs: number } | null {
    const parts = key.split(':');
    if (parts.length !== 2) return null;
    const locationId = Number(parts[0]);
    const measuredAtMs = Number(parts[1]);
    return Number.isFinite(locationId) && Number.isFinite(measuredAtMs)
      ? { locationId, measuredAtMs }
      : null;
  }

  private async fetchPendingByQueueKeys(keys: string[]): Promise<QueuedReading[]> {
    const parsed = keys
      .map((key) => this.parseQueueKey(key))
      .filter((value): value is { locationId: number; measuredAtMs: number } => value !== null);
    if (parsed.length === 0) return [];

    const result = await this.database.query<{
      locationId: number;
      measuredAt: Date;
      pm25: number | null;
      listVersion: string | null;
    }>(
      `
        WITH input AS (
          SELECT *
          FROM unnest($1::int[], $2::bigint[]) AS item(location_id, measured_at_ms)
        )
        SELECT
          m.location_id AS "locationId",
          m.measured_at AS "measuredAt",
          m.pm25, n.list_version AS "listVersion"
        FROM public.measurement m
        LEFT JOIN public.trusted_breeze_neighbors n ON n.location_id = m.location_id
        JOIN input i
          ON m.location_id = i.location_id
         AND m.measured_at = (to_timestamp(i.measured_at_ms / 1000.0) AT TIME ZONE 'UTC')
        WHERE m.validation_status = 'PENDING';
      `,
      [parsed.map((value) => value.locationId), parsed.map((value) => value.measuredAtMs)],
    );
    return this.toMeasurements(result.rows);
  }

  private async fetchPendingByDbScan(limit: number): Promise<QueuedReading[]> {
    const result = await this.database.query<{
      locationId: number;
      measuredAt: Date;
      pm25: number | null;
      listVersion: string | null;
    }>(
      `
        SELECT
          m.location_id AS "locationId",
          m.measured_at AS "measuredAt",
          m.pm25, n.list_version AS "listVersion"
        FROM public.measurement m
        JOIN public.trusted_breeze_neighbors n ON n.location_id = m.location_id
        WHERE validation_status = 'PENDING'
        ORDER BY created_at ASC
        LIMIT $1;
      `,
      [limit],
    );
    return this.toMeasurements(result.rows);
  }

  private toMeasurements(
    rows: Array<{
      locationId: number;
      measuredAt: Date;
      pm25: number | null;
      listVersion: string | null;
    }>,
  ): QueuedReading[] {
    return rows.map((row) => ({
      locationId: Number(row.locationId),
      listVersion: row.listVersion,
      measuredAt: new Date(row.measuredAt),
      pm25: row.pm25 === null ? null : Number(row.pm25),
    }));
  }

  private async persistResults(results: ValidationResult[]): Promise<void> {
    if (results.length === 0) return;
    const tuples = results
      .map((_, index) => {
        const offset = index * 4;
        return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`;
      })
      .join(', ');
    const params = results.flatMap((result) => [
      result.locationId,
      result.measuredAt,
      result.status,
      result.isPm25Outlier,
    ]);
    await this.database.query(
      `
        UPDATE public.measurement AS m
        SET
          validation_status = value.status::validation_status_enum,
          is_pm25_outlier = value.is_pm25_outlier::boolean
        FROM (VALUES ${tuples}) AS value(location_id, measured_at, status, is_pm25_outlier)
        WHERE m.location_id = value.location_id::int4
          AND m.measured_at = value.measured_at::timestamp;
      `,
      params,
    );
  }
}
