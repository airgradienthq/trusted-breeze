import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ValkeyService } from 'src/valkey/valkey.service';
import { NeighborRepository } from './neighbor.repository';

const CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;

@Injectable()
export class NeighborService {
  constructor(
    private readonly valkey: ValkeyService,
    private readonly repository: NeighborRepository,
  ) {}

  async getNeighbors(locationId: number, version: string): Promise<number[] | null> {
    const cached = await this.valkey.get(this.key(locationId, version));
    if (cached !== null) return JSON.parse(cached) as number[];
    const ids = await this.repository.getNeighborIds(locationId);
    if (ids !== null) await this.store(locationId, ids);
    return ids;
  }

  async store(locationId: number, ids: number[]): Promise<void> {
    // The PostgreSQL view uses the same fingerprint. Late deliveries cannot
    // overwrite another revision, including a list loaded on a concurrent miss.
    const version = createHash('sha256').update(ids.join(',')).digest('hex');
    await this.valkey.set(this.key(locationId, version), JSON.stringify(ids), CACHE_TTL_SECONDS);
  }

  private key(locationId: number, version: string): string {
    return `neighbors:${locationId}:${version}`;
  }
}
