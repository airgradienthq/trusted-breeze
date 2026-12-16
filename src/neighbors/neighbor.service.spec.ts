import { createHash } from 'node:crypto';
import { NeighborService } from './neighbor.service';

const version = (ids: number[]) => createHash('sha256').update(ids.join(',')).digest('hex');

function setup() {
  const cache = new Map<string, string>();
  const valkey = {
    get: jest.fn(async (key: string) => cache.get(key) ?? null),
    set: jest.fn(async (key: string, value: string) => cache.set(key, value)),
  };
  const repository = { getNeighborIds: jest.fn() };
  return { service: new NeighborService(valkey as never, repository as never), repository };
}

describe('NeighborService', () => {
  it('uses the published list selected by the database even after a delayed older update', async () => {
    const { service, repository } = setup();
    await service.store(12, []);
    await service.store(12, [2, 3]);
    await expect(service.getNeighbors(12, version([]))).resolves.toEqual([]);
    expect(repository.getNeighborIds).not.toHaveBeenCalled();
  });

  it('loads and caches the saved list on a miss', async () => {
    const { service, repository } = setup();
    repository.getNeighborIds.mockResolvedValue([3]);
    await expect(service.getNeighbors(12, version([3]))).resolves.toEqual([3]);
    await expect(service.getNeighbors(12, version([3]))).resolves.toEqual([3]);
    expect(repository.getNeighborIds).toHaveBeenCalledTimes(1);
  });

  it('distinguishes a missing list from a list with zero neighbours', async () => {
    const { service, repository } = setup();
    repository.getNeighborIds.mockResolvedValue(null);
    await expect(service.getNeighbors(12, version([]))).resolves.toBeNull();
  });
});
