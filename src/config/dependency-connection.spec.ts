import { connectWithRetry } from './dependency-connection';

describe('connectWithRetry', () => {
  it('waits for an unavailable dependency and continues when it becomes available', async () => {
    const connection = { connected: true };
    const connect = jest
      .fn()
      .mockRejectedValueOnce(new Error('connection refused'))
      .mockRejectedValueOnce(new Error('timed out'))
      .mockResolvedValue(connection);
    const logger = { log: jest.fn(), warn: jest.fn() };
    const wait = jest.fn().mockResolvedValue(undefined);

    await expect(
      connectWithRetry({
        name: 'Valkey (validation queue and neighbour cache)',
        address: 'valkey:6379',
        retryIntervalMs: 5000,
        connect,
        logger,
        wait,
      }),
    ).resolves.toBe(connection);

    expect(connect).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith(
      'Startup is waiting for Valkey (validation queue and neighbour cache) at valkey:6379. ' +
        'Check that the service is running and reachable. Retrying in 5 s. Error: connection refused',
    );
    expect(logger.log).toHaveBeenCalledWith(
      'Connected to Valkey (validation queue and neighbour cache) at valkey:6379.',
    );
  });

  it('returns immediately when the dependency is already available', async () => {
    const connection = { connected: true };
    const logger = { log: jest.fn(), warn: jest.fn() };
    const wait = jest.fn();

    await expect(
      connectWithRetry({
        name: 'PostgreSQL',
        address: 'postgres:5432',
        retryIntervalMs: 5000,
        connect: jest.fn().mockResolvedValue(connection),
        logger,
        wait,
      }),
    ).resolves.toBe(connection);

    expect(wait).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.log).toHaveBeenNthCalledWith(1, 'Connecting to PostgreSQL at postgres:5432.');
    expect(logger.log).toHaveBeenNthCalledWith(2, 'Connected to PostgreSQL at postgres:5432.');
  });
});
