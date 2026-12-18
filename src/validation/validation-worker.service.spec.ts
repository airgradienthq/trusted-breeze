import { getValidationSettings } from 'src/config/validation.config';
import { ValidationWorkerService } from './validation-worker.service';

describe('ValidationWorkerService', () => {
  const reading = {
    locationId: 12,
    measuredAt: new Date('2026-12-15T10:04:00.123Z'),
    timestampKey: '2026-12-15 10:04:00.123456',
    pm25: 80,
    groupHash: 'v1',
    neighborIds: [20, 21],
  };

  function setup() {
    const config = getValidationSettings({
      OUTLIER_WORKER_BATCH_SIZE: '25',
      OUTLIER_WORKER_POLL_INTERVAL_MS: '1',
    });
    const database = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const neighbors = { ready: true };
    const algorithm = {
      validate: jest.fn().mockResolvedValue({
        locationId: reading.locationId,
        measuredAt: reading.measuredAt,
        status: 'COMPLETED',
        isPm25Outlier: true,
      }),
    };
    const service = new ValidationWorkerService(
      config,
      database as never,
      neighbors as never,
      algorithm as never,
    );
    const fetchPending = jest.spyOn(service as any, 'fetchPending').mockResolvedValue([reading]);
    return { service, database, neighbors, algorithm, fetchPending };
  }

  it('reads staging and writes the result using the exact PostgreSQL timestamp and group hash', async () => {
    const { service, database, algorithm, fetchPending } = setup();
    await service['processNextBatch']();

    expect(fetchPending).toHaveBeenCalledWith(25);
    expect(algorithm.validate).toHaveBeenCalledWith(reading, [20, 21]);
    expect(database.query.mock.calls[0][1]).toEqual([
      [12],
      [reading.timestampKey],
      ['COMPLETED'],
      [true],
      ['v1'],
    ]);
  });

  it('waits for the first successful neighbor refresh before reading staging', async () => {
    const { service, neighbors, fetchPending } = setup();
    neighbors.ready = false;
    await service['processNextBatch']();
    expect(fetchPending).not.toHaveBeenCalled();
  });

  it('leaves staging untouched when no pending readings are eligible', async () => {
    const { service, database, algorithm, fetchPending } = setup();
    fetchPending.mockResolvedValue([]);
    await service['processNextBatch']();
    expect(algorithm.validate).not.toHaveBeenCalled();
    expect(database.query).not.toHaveBeenCalled();
  });

  it('continues validating the batch after a single failure', async () => {
    const { service, database, algorithm, fetchPending } = setup();
    jest.spyOn(service['logger'], 'warn').mockImplementation();
    fetchPending.mockResolvedValue([{ ...reading, locationId: 10 }, reading]);
    algorithm.validate.mockRejectedValueOnce(new Error('algorithm failed'));
    await service['processNextBatch']();
    expect(database.query.mock.calls[0][1]).toEqual([
      [10, 12],
      [reading.timestampKey, reading.timestampKey],
      ['FAILED', 'COMPLETED'],
      [false, true],
      ['v1', 'v1'],
    ]);
  });
});
