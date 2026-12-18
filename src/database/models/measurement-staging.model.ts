import { STAGING_TABLE } from '../contract';
import { BaseModel } from './base.model';

export class MeasurementStagingModel extends BaseModel {
  static tableName = STAGING_TABLE;
  static idColumn = ['location_id', 'measured_at'];
  locationId: number;
  measuredAt: Date;
  createdAt: Date;
  pm25: number | null;
  validationStatus: 'PENDING' | 'COMPLETED' | 'FAILED';
  isPm25Outlier: boolean;
  validatedAt: Date | null;
  copiedAt: Date | null;
}
