import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from 'src/database/database.service';
import { PendingMeasurement, ValidationResult } from './validation.types';

@Injectable()
export class Pm25OutlierAlgorithmService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  async validate(measurement: PendingMeasurement, neighbors: number[]): Promise<ValidationResult> {
    try {
      return {
        locationId: measurement.locationId,
        measuredAt: measurement.measuredAt,
        status: 'COMPLETED',
        isPm25Outlier: await this.isPm25Outlier(measurement, neighbors),
      };
    } catch {
      return {
        locationId: measurement.locationId,
        measuredAt: measurement.measuredAt,
        status: 'FAILED',
        isPm25Outlier: false,
      };
    }
  }

  private async isPm25Outlier(
    measurement: PendingMeasurement,
    neighbors: number[],
  ): Promise<boolean> {
    const pm25 = measurement.pm25;
    if (pm25 === null || pm25 === undefined) return false;

    const hardMax = this.config.getOrThrow<number>('OUTLIER_PM25_HARD_MAX');
    if (hardMax > 0 && pm25 >= hardMax) return true;
    if (await this.checkSameValueOutlier(measurement)) return true;
    return this.checkSpatialOutlier(measurement, neighbors);
  }

  private async checkSameValueOutlier(measurement: PendingMeasurement): Promise<boolean> {
    const pm25 = measurement.pm25;
    if (pm25 === null || pm25 === undefined) return false;
    if (!this.config.getOrThrow<boolean>('OUTLIER_ENABLE_SAME_VALUE_CHECK')) return false;
    if (pm25 === 0 && !this.config.getOrThrow<boolean>('OUTLIER_SAME_VALUE_INCLUDE_ZERO')) {
      return false;
    }
    if (pm25 !== 0 && pm25 < this.config.getOrThrow<number>('OUTLIER_SAME_VALUE_MIN_VALUE')) {
      return false;
    }

    const hours = this.config.getOrThrow<number>('OUTLIER_SAME_VALUE_WINDOW_HOURS');
    const windowStart = new Date(measurement.measuredAt.getTime() - hours * 3_600_000);
    const result = await this.database.query<{
      n: number;
      min_pm25: number | null;
      max_pm25: number | null;
    }>(
      `
        SELECT COUNT(*)::int AS n, MIN(pm25) AS min_pm25, MAX(pm25) AS max_pm25
        FROM public.measurement
        WHERE location_id = $1
          AND validation_status != 'FAILED'
          AND pm25 IS NOT NULL
          AND measured_at >= $2
          AND measured_at < $3;
      `,
      [measurement.locationId, windowStart, measurement.measuredAt],
    );

    const row = result.rows[0];
    if (!row || Number(row.n) < this.config.getOrThrow<number>('OUTLIER_SAME_VALUE_MIN_COUNT')) {
      return false;
    }
    if (row.min_pm25 === null || row.max_pm25 === null) return false;
    const tolerance = this.config.getOrThrow<number>('OUTLIER_SAME_VALUE_TOLERANCE');
    return Number(row.max_pm25) <= pm25 + tolerance && Number(row.min_pm25) >= pm25 - tolerance;
  }

  private async checkSpatialOutlier(
    measurement: PendingMeasurement,
    neighborIds: number[],
  ): Promise<boolean> {
    const pm25 = measurement.pm25;
    if (pm25 === null || pm25 === undefined || neighborIds.length === 0) return false;

    const intervalHours = this.config.getOrThrow<number>('OUTLIER_MEASURED_AT_INTERVAL_HOURS');
    const windowMs = intervalHours * 3_600_000;
    const storedFilter = this.config.getOrThrow<boolean>(
      'OUTLIER_USE_STORED_OUTLIER_FLAG_FOR_NEIGHBORS',
    )
      ? "AND m.validation_status = 'COMPLETED' AND m.is_pm25_outlier = false"
      : '';
    const result = await this.database.query<{ pm25: number }>(
      `
        SELECT DISTINCT ON (m.location_id) m.location_id, m.pm25
        FROM public.measurement m
        WHERE m.location_id = ANY($1::int[])
          AND m.validation_status != 'FAILED'
          ${storedFilter}
          AND m.pm25 IS NOT NULL
          AND m.measured_at BETWEEN $2::timestamp AND $3::timestamp
        ORDER BY m.location_id,
          ABS(EXTRACT(EPOCH FROM (m.measured_at - $4::timestamp))) ASC;
      `,
      [
        neighborIds,
        new Date(measurement.measuredAt.getTime() - windowMs),
        new Date(measurement.measuredAt.getTime() + windowMs),
        measurement.measuredAt,
      ],
    );

    const values = result.rows.map((row) => Number(row.pm25)).filter(Number.isFinite);
    if (values.length === 0) return false;
    values.sort((a, b) => a - b);
    const baseline = this.calculateRobustBaseline(values);
    const minNearbyCount = this.config.getOrThrow<number>('OUTLIER_MIN_NEARBY_COUNT');
    const sparsityFactor =
      values.length >= minNearbyCount ? 1 : Math.sqrt(minNearbyCount / values.length);
    const zScoreThreshold = this.config.getOrThrow<number>('OUTLIER_Z_SCORE_THRESHOLD');

    if (
      baseline.center >= this.config.getOrThrow<number>('OUTLIER_Z_SCORE_MIN_MEAN') &&
      baseline.scale !== null &&
      baseline.scale > 0
    ) {
      return Math.abs((pm25 - baseline.center) / baseline.scale) > zScoreThreshold * sparsityFactor;
    }

    const absoluteThreshold = this.config.getOrThrow<number>('OUTLIER_ABSOLUTE_THRESHOLD');
    const threshold =
      baseline.scale !== null && baseline.scale > 0
        ? Math.max(absoluteThreshold, zScoreThreshold * baseline.scale)
        : absoluteThreshold;
    return Math.abs(pm25 - baseline.center) > threshold * sparsityFactor;
  }

  private percentile(sorted: number[], percentile: number): number | null {
    if (sorted.length === 0) return null;
    const rank = percentile * (sorted.length - 1);
    const lower = Math.floor(rank);
    const fraction = rank - lower;
    return (
      sorted[lower] + fraction * (sorted[Math.min(lower + 1, sorted.length - 1)] - sorted[lower])
    );
  }

  private calculateRobustBaseline(sorted: number[]): { center: number; scale: number | null } {
    const median = this.percentile(sorted, 0.5)!;
    const p25 = this.percentile(sorted, 0.25)!;
    const p75 = this.percentile(sorted, 0.75)!;
    const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
    const stddev =
      sorted.length < 2
        ? 0
        : Math.sqrt(
            sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (sorted.length - 1),
          );
    const iqrScale = (p75 - p25) / 1.349;
    return {
      center: median,
      scale: iqrScale > 0 && Number.isFinite(iqrScale) ? iqrScale : stddev > 0 ? stddev : null,
    };
  }
}
