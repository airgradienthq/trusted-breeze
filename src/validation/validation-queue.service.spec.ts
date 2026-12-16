import { ValidationQueueService } from './validation-queue.service';

describe('ValidationQueueService', () => {
  it('stores the same location/timestamp identifiers used by the existing worker', async () => {
    const valkey = { sadd: jest.fn().mockResolvedValue(2) };
    const service = new ValidationQueueService(valkey as never);
    const accepted = await service.enqueue([
      { locationId: 12, measuredAt: new Date('2026-12-15T10:04:00Z') },
      { locationId: 13, measuredAt: new Date('2026-12-15T10:04:00Z') },
    ]);
    expect(accepted).toBe(2);
    expect(valkey.sadd).toHaveBeenCalledWith('validation:queue', [
      `12:${Date.parse('2026-12-15T10:04:00Z')}`,
      `13:${Date.parse('2026-12-15T10:04:00Z')}`,
    ]);
  });
});
