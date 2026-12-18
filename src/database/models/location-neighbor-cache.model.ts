import { NEIGHBOR_CACHE_TABLE } from '../contract';
import { BaseModel } from './base.model';

export class LocationNeighborCacheModel extends BaseModel {
  static tableName = NEIGHBOR_CACHE_TABLE;
  static idColumn = ['location_id', 'comparison_group'];
  locationId: number;
  comparisonGroup: string;
  neighborIds: number[];
  radiusUsed: number;
  neighborCount: number;
  groupHash: string;
  calculatedAt: Date;
}
