import type { Knex } from 'knex';
import { getDatabaseSettings } from '../../src/config/database.config';
import { NEIGHBOR_CACHE_TABLE, relation } from '../../src/database/contract';

export async function up(db: Knex): Promise<void> {
  const table = relation(getDatabaseSettings().stagingTable);
  // Neighbor queries need PostGIS on the same search path as this connection.
  try {
    await db.raw('SELECT PostGIS_Version()');
  } catch (error) {
    // Only translate PostgreSQL's undefined_function error.
    if (error instanceof Error && 'code' in error && error.code === '42883') {
      throw new Error(
        'Trusted Breeze requires PostGIS for neighbor calculations. Enable PostGIS in the target database and include its schema in the search path before retrying the migration.',
        { cause: error },
      );
    }
    throw error;
  }

  await db.raw(`
      CREATE TYPE "${table.schema}".validation_status AS ENUM ('PENDING','COMPLETED','FAILED');
      CREATE TABLE ${table.sql} (
        location_id integer NOT NULL,
        measured_at timestamp NOT NULL,
        created_at timestamp NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
        pm25 double precision,
        validation_status "${table.schema}".validation_status NOT NULL DEFAULT 'PENDING',
        is_pm25_outlier boolean NOT NULL DEFAULT false,
        validated_at timestamp,
        copied_at timestamp,
        PRIMARY KEY (location_id, measured_at),
        CHECK (copied_at IS NULL OR validation_status = 'COMPLETED')
      );
      CREATE INDEX staging_pending_idx ON ${table.sql} (created_at, location_id, measured_at)
        WHERE validation_status = 'PENDING';
      CREATE INDEX staging_transfer_idx ON ${table.sql} (created_at, location_id, measured_at)
        WHERE validation_status = 'COMPLETED' AND copied_at IS NULL;
      CREATE INDEX staging_expiry_idx ON ${table.sql} (copied_at) WHERE copied_at IS NOT NULL;

      CREATE TABLE ${NEIGHBOR_CACHE_TABLE} (
        location_id integer NOT NULL,
        comparison_group text NOT NULL,
        neighbor_ids integer[] NOT NULL,
        radius_used integer NOT NULL,
        neighbor_count integer NOT NULL,
        group_hash text NOT NULL,
        calculated_at timestamp NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
        PRIMARY KEY (location_id, comparison_group),
        UNIQUE (location_id)
      );
      CREATE INDEX neighbor_group_idx ON ${NEIGHBOR_CACHE_TABLE} (comparison_group);
    `);
}

export async function down(): Promise<void> {
  throw new Error('Restore a coordinated backup to undo staging without losing consumer data.');
}
