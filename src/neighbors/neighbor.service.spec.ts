import neighborsConfig from 'src/config/neighbors.config';
import { NeighborService } from './neighbor.service';

it('pauses validation on failed snapshots and retries without overlapping maintenance', async () => {
  const repository = {
    refresh: jest
      .fn()
      .mockRejectedValueOnce(new Error('view unavailable'))
      .mockResolvedValue(undefined),
  };
  const db = { removeExpiredCopies: jest.fn() };
  const service = new NeighborService(repository as never, db as never, neighborsConfig());
  jest.spyOn((service as any).logger, 'error').mockImplementation();
  await Promise.all([service.tick(), service.tick()]);
  expect(repository.refresh).toHaveBeenCalledTimes(1);
  expect(service.ready).toBe(false);
  await service.tick();
  expect(service.ready).toBe(true);
  expect(db.removeExpiredCopies).toHaveBeenCalledTimes(2);
});
