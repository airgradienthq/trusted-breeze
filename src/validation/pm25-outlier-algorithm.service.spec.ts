import { getValidationSettings } from 'src/config/validation.config';
import { Pm25OutlierAlgorithmService } from './pm25-outlier-algorithm.service';

describe('Pm25OutlierAlgorithmService', () => {
  it('preserves the current hard-maximum rule without querying history', async () => {
    const database = { query: jest.fn() };
    const service = new Pm25OutlierAlgorithmService(database as never, getValidationSettings({}));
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
    const service = new Pm25OutlierAlgorithmService(database as never, getValidationSettings({}));
    await expect(
      service.validate(
        { locationId: 12, measuredAt: new Date('2026-12-15T10:04:00Z'), pm25: null },
        [],
      ),
    ).resolves.toMatchObject({ status: 'COMPLETED', isPm25Outlier: false });
  });
});
