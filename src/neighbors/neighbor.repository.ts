import { Injectable } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';

@Injectable()
export class NeighborRepository {
  constructor(private readonly database: DatabaseService) {}

  async getNeighborIds(locationId: number): Promise<number[] | null> {
    const result = await this.database.query<{ neighbor_ids: number[] }>(
      'SELECT neighbor_ids FROM public.trusted_breeze_neighbors WHERE location_id = $1',
      [locationId],
    );
    return result.rows[0]?.neighbor_ids ?? null;
  }
}
