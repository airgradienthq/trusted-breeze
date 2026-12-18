import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import neighborsConfig from 'src/config/neighbors.config';
import { DatabaseService } from 'src/database/database.service';

const REFRESH_LOCK = 178494212;

@Injectable()
export class NeighborRepository {
  constructor(
    private readonly database: DatabaseService,
    @Inject(neighborsConfig.KEY) private readonly config: ConfigType<typeof neighborsConfig>,
  ) {}

  async refresh(): Promise<void> {
    const { db, locations, neighbors } = this.database;
    const { radiiMeters, maxNeighbors, minCandidates } = this.config;
    await db.transaction(async (trx) => {
      const lock = await trx.raw('SELECT pg_try_advisory_xact_lock(?) AS acquired', [REFRESH_LOCK]);
      if (!lock.rows[0].acquired) return;

      // Take one snapshot. A failed view read or rebuild rolls back all cache changes.
      await trx.raw(`
        CREATE TEMP TABLE breeze_locations ON COMMIT DROP AS
          SELECT location_id, comparison_group, latitude, longitude FROM ${locations};
        ALTER TABLE breeze_locations ADD PRIMARY KEY (location_id),
          ALTER comparison_group SET NOT NULL, ALTER latitude SET NOT NULL, ALTER longitude SET NOT NULL;
      `);

      // The search settings affect every list. A change of schedule alone does not.
      const search = JSON.stringify({ radiiMeters, minCandidates, maxNeighbors });
      await trx.raw(
        `
        CREATE TEMP TABLE breeze_changes ON COMMIT DROP AS
        WITH current_groups AS (
          SELECT comparison_group, count(*) AS size,
            encode(sha256(convert_to(?::text || jsonb_agg(
              jsonb_build_array(comparison_group,location_id,latitude,longitude)
              ORDER BY location_id)::text, 'UTF8')), 'hex') AS group_hash
          FROM breeze_locations GROUP BY comparison_group
        ), cached AS (
          SELECT comparison_group, count(*) AS size, min(group_hash) AS first_hash, max(group_hash) AS last_hash
          FROM ${neighbors.tableName} GROUP BY comparison_group
        )
        SELECT comparison_group, g.group_hash
        FROM current_groups g FULL JOIN cached c USING (comparison_group)
        WHERE g.size IS DISTINCT FROM c.size OR g.group_hash IS DISTINCT FROM c.first_hash
          OR g.group_hash IS DISTINCT FROM c.last_hash;
      `,
        [search],
      );
      if (!(await trx('breeze_changes').first('comparison_group'))) return;

      // Removing an absent location only evicts its cache. Its pending readings
      // stay uncopied until the consumer decides what to do with them.
      await neighbors
        .query(trx)
        .delete()
        .whereRaw('comparison_group IN (SELECT comparison_group FROM breeze_changes)');
      await trx.raw(`
        CREATE TEMP TABLE breeze_targets ON COMMIT DROP AS
          SELECT location_id, comparison_group, group_hash,
            ST_SetSRID(ST_MakePoint(longitude, latitude),4326)::geography AS point
          FROM breeze_locations JOIN breeze_changes USING (comparison_group);
        CREATE INDEX ON breeze_targets USING gist(point);
        ANALYZE breeze_targets;
      `);

      // Materialize each radius once, stopping at the first sufficient list.
      await trx.raw(
        `
        INSERT INTO ${neighbors.tableName}
          (location_id,comparison_group,group_hash,neighbor_ids,radius_used,neighbor_count)
        SELECT t.location_id,t.comparison_group,t.group_hash,chosen.ids,chosen.radius,cardinality(chosen.ids)
        FROM breeze_targets t
        CROSS JOIN LATERAL (
          SELECT r.radius, candidates.ids
          FROM unnest(?::int[]) AS r(radius)
          CROSS JOIN LATERAL (
            SELECT ARRAY(
              SELECT n.location_id FROM breeze_targets n
              WHERE n.comparison_group = t.comparison_group AND n.location_id <> t.location_id
                AND ST_DWithin(n.point, t.point, r.radius)
              ORDER BY ST_Distance(n.point,t.point), n.location_id LIMIT ?
            ) AS ids OFFSET 0
          ) candidates
          WHERE cardinality(candidates.ids) >= ? OR r.radius = ?
          LIMIT 1
        ) chosen
      `,
        [radiiMeters, maxNeighbors, minCandidates, radiiMeters[radiiMeters.length - 1]],
      );
    });
  }
}
