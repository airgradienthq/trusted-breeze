import { Pm25OutlierAlgorithmService } from './pm25-outlier-algorithm.service';

const settings: Record<string, unknown> = {
  OUTLIER_PM25_HARD_MAX: 940,
  OUTLIER_ENABLE_SAME_VALUE_CHECK: true,
  OUTLIER_SAME_VALUE_INCLUDE_ZERO: true,
  OUTLIER_SAME_VALUE_MIN_VALUE: 9,
  OUTLIER_SAME_VALUE_WINDOW_HOURS: 48,
  OUTLIER_SAME_VALUE_MIN_COUNT: 24,
  OUTLIER_SAME_VALUE_TOLERANCE: 0,
  OUTLIER_MEASURED_AT_INTERVAL_HOURS: 2,
  OUTLIER_USE_STORED_OUTLIER_FLAG_FOR_NEIGHBORS: false,
  OUTLIER_MIN_NEARBY_COUNT: 5,
  OUTLIER_Z_SCORE_THRESHOLD: 0.6,
  OUTLIER_Z_SCORE_MIN_MEAN: 60,
  OUTLIER_ABSOLUTE_THRESHOLD: 36,
};

describe('Pm25OutlierAlgorithmService', () => {
  it('preserves the current hard-maximum rule without querying history', async () => {
    const database = { query: jest.fn() };
    const config = { getOrThrow: jest.fn((key: string) => settings[key]) };
    const service = new Pm25OutlierAlgorithmService(database as never, config as never);
    await expect(
      service.validate(
        { locationId: 12, measuredAt: new Date('2026-12-15T10:04:00Z'), pm25: 940 },
        [],
      ),
    ).resolves.toMatchObject({ status: 'COMPLETED', isPm25Outlier: true });
    expect(database.query).not.toHaveBeenCalled();
  });

  it('treats a missing PM2.5 value as a completed non-outlier', async () => {
    const database = { query: jest.fn() };
    const config = { getOrThrow: jest.fn((key: string) => settings[key]) };
    const service = new Pm25OutlierAlgorithmService(database as never, config as never);
    await expect(
      service.validate(
        { locationId: 12, measuredAt: new Date('2026-12-15T10:04:00Z'), pm25: null },
        [],
      ),
    ).resolves.toMatchObject({ status: 'COMPLETED', isPm25Outlier: false });
  });
});
