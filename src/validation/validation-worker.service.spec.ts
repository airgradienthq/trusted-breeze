import { ValidationWorkerService } from './validation-worker.service';

describe('ValidationWorkerService', () => {
  const measuredAt = new Date('2026-12-15T10:04:00.000Z');

  function setup(options: { algorithmFails?: boolean; queued?: boolean } = {}) {
    const settings: Record<string, number | boolean> = {
      OUTLIER_WORKER_BATCH_SIZE: 1000,
      OUTLIER_WORKER_POLL_INTERVAL_MS: 1,
      OUTLIER_WORKER_DB_SCAN_ENABLED: true,
    };
    const config = { getOrThrow: (key: string) => settings[key] };
    const database = {
      query: jest
        .fn()
        .mockResolvedValueOnce({
          rows: [{ locationId: 12, measuredAt, pm25: 80, listVersion: 'v1' }],
        })
        .mockResolvedValue({ rows: [] }),
    };
    const queue = {
      enqueue: jest.fn().mockResolvedValue(1),
      pop: jest
        .fn()
        .mockResolvedValue(options.queued === false ? [] : [`12:${measuredAt.getTime()}`]),
    };
    const neighbors = { getNeighbors: jest.fn().mockResolvedValue([20, 21]) };
    const algorithm = {
      validate: options.algorithmFails
        ? jest.fn().mockRejectedValue(new Error('algorithm failed'))
        : jest.fn().mockResolvedValue({
            locationId: 12,
            measuredAt,
            status: 'COMPLETED',
            isPm25Outlier: true,
          }),
    };
    const service = new ValidationWorkerService(
      config as never,
      database as never,
      queue as never,
      neighbors as never,
      algorithm as never,
    );
    return { service, database, queue, neighbors, algorithm };
  }

  it('loads queued measurements, uses consumer-selected neighbors, and persists the result', async () => {
    const { service, database, algorithm } = setup();
    await (service as any).processNextBatch();

    expect(algorithm.validate).toHaveBeenCalledWith(
      { locationId: 12, measuredAt, pm25: 80, listVersion: 'v1' },
      [20, 21],
    );
    expect(database.query.mock.calls[1][1]).toEqual([12, measuredAt, 'COMPLETED', true]);
  });

  it('falls back to the pending database scan when the queue is empty', async () => {
    const { service, database, algorithm } = setup({ queued: false });
    await (service as any).processNextBatch();

    expect(String(database.query.mock.calls[0][0])).toContain(
      "WHERE validation_status = 'PENDING'",
    );
    expect(algorithm.validate).toHaveBeenCalledTimes(1);
  });

  it('keeps a reading pending while its neighbour list is being rebuilt', async () => {
    const { service, database, neighbors, algorithm, queue } = setup();
    neighbors.getNeighbors.mockResolvedValueOnce(null);
    await (service as any).processNextBatch();
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
    expect(algorithm.validate).not.toHaveBeenCalled();
    expect(database.query).toHaveBeenCalledTimes(1);
  });

  it('marks only the affected measurement failed when processing throws', async () => {
    const { service, database } = setup({ algorithmFails: true });
    jest.spyOn((service as any).logger, 'warn').mockImplementation();
    await (service as any).processNextBatch();

    expect(database.query.mock.calls[1][1]).toEqual([12, measuredAt, 'FAILED', false]);
  });
});
