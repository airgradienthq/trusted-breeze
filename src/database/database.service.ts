import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { knex, Knex } from 'knex';
import databaseConfig from '../config/database.config';
import { relation } from './contract';
import { LocationNeighborCacheModel } from './models/location-neighbor-cache.model';
import { MeasurementStagingModel } from './models/measurement-staging.model';

const RETENTION_HOURS = 120;
const CLEANUP_BATCH_SIZE = 5000;

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly db: Knex;
  readonly staging: string;
  readonly statusType: string;
  readonly locations: string;
  readonly readings: typeof MeasurementStagingModel;
  readonly neighbors: typeof LocationNeighborCacheModel;

  constructor(@Inject(databaseConfig.KEY) config: ConfigType<typeof databaseConfig>) {
    const name = config.stagingTable;
    const table = relation(name);
    this.staging = table.sql;
    this.statusType = `"${table.schema}".validation_status`;
    this.locations = relation(config.locationView).sql;
    this.db = knex({ client: 'postgresql', connection: config.connection });
    // Bind per application so consumers can choose their staging relation.
    class ConsumerReading extends MeasurementStagingModel {
      static tableName = name;
    }
    this.readings = ConsumerReading.bindKnex(this.db);
    this.neighbors = LocationNeighborCacheModel.bindKnex(this.db);
  }

  async query<T>(sql: string, params: Knex.RawBinding[] = []): Promise<{ rows: T[] }> {
    return this.db.raw(sql, params);
  }

  async removeExpiredCopies(): Promise<void> {
    const expired = this.db.raw("(now() AT TIME ZONE 'UTC') - ? * interval '1 hour'", [
      RETENTION_HOURS,
    ]);
    let count: number;
    do {
      // Missing targets, failed checks and uncopied results must survive outages.
      const keys = this.readings
        .query()
        .select('location_id', 'measured_at')
        .where('copied_at', '<', expired)
        .orderBy('copied_at')
        .limit(CLEANUP_BATCH_SIZE);
      count = await this.readings
        .query()
        .delete()
        .where('copied_at', '<', expired)
        .whereInComposite(['location_id', 'measured_at'], keys);
    } while (count === CLEANUP_BATCH_SIZE);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}
