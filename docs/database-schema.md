# PostgreSQL integration contract

Use the Data Source App’s PostgreSQL database with PostGIS enabled and timestamps in UTC. The Knex CLI runs TypeScript migrations separately from the application. Objection maps model properties such as `locationId` to `location_id`. Bulk validation and PostGIS calculations use parameterized SQL on the same Knex pool.

## Installation

1. Create the database and install PostGIS. Choose the schema-qualified names below before migrating. The default schema is created automatically. Create any custom schema first.
2. Configure the same database and login as the consumer in `.env`. The example uses `DATABASE_USER=postgres`. Apply [the baseline migration](../database/migrations/20261218000000_create_baseline_tables.ts) from the service repository.

   ```sh
   npm ci
   npx knex migrate:latest --knexfile knexfile.ts
   ```

   For Docker Compose, follow the [first installation steps](deployment.md#first-installation) to build the tagged image and run `db-migrate`. The Knex CLI creates `trusted_breeze` before recording migrations in `trusted_breeze.schema_migrations`. The consumer keeps its own migration history.
3. Install the consumer's location view and any extra staging columns. Keep extra columns nullable or supply defaults for the consumer's inserts.
4. Start the service with the same connection settings. Keep the configured relation names consistent across migrations and runtime. When you [start or update Trusted Breeze](deployment.md#start-or-update-trusted-breeze), Compose waits for `db-migrate` to apply pending migrations.

When both applications share a login, they have the same database privileges. The separate schemas organize the tables. Each application is responsible for limiting its writes to the operations described below.

## Reading contract

`BREEZE_STAGING_TABLE` defaults to `trusted_breeze.measurement_staging`. The primary key is `(location_id, measured_at)`. The consumer inserts all readings. Trusted Breeze ignores additional fields.

| Column | Type | Meaning |
| --- | --- | --- |
| location_id | integer | Same stable ID as the location view |
| measured_at | timestamp | Observation time in UTC. Preserve the full timestamp when matching staging keys |
| created_at | timestamp | Ingestion time, defaults to current UTC time |
| pm25 | double precision, nullable | Original PM2.5 reading |
| validation_status | validation_status enum in the staging schema | Consumer chooses PENDING or COMPLETED. The worker finishes pending rows as COMPLETED or FAILED |
| is_pm25_outlier | boolean | Consumer's bypass decision or worker's flag. Defaults to false |
| validated_at | timestamp, nullable | Worker completion time, including failures |
| copied_at | timestamp, nullable | Consumer sets this only after transferring a completed result |

A consumer can install just the required relations and a four-column view. Here is an example using an existing location catalog.

```sql
CREATE VIEW public.trusted_breeze_locations AS
SELECT id::integer AS location_id, network::text AS comparison_group,
       latitude::double precision, longitude::double precision
FROM sensor_catalog
WHERE available_for_comparison;

INSERT INTO trusted_breeze.measurement_staging
  (location_id, measured_at, pm25, validation_status)
VALUES (123, '2026-12-15 10:04:00.123', 18, 'PENDING')
ON CONFLICT (location_id, measured_at) DO NOTHING;
```

The validation worker polls staging for the oldest `PENDING` rows with a cached neighbor list. The default batch size is 1,000 (`OUTLIER_WORKER_BATCH_SIZE`). The worker starts another batch immediately when there is work and sleeps for 1,000 ms (`OUTLIER_WORKER_POLL_INTERVAL_MS`) when idle or waiting for the neighbor cache. It resumes from staging after a restart.

The worker reads pending and completed history for the 48-hour same-value check and the nearest readings within two hours. Failed readings stay available for investigation. The consumer can reset a repaired, uncopied failure to PENDING with a null validation time.

Copy only COMPLETED rows with null `copied_at`. In a single transaction, lock a batch with `FOR UPDATE SKIP LOCKED`, insert into the consumer's unique destination, then set `copied_at`. A copied reading remains available for 120 hours. A null copy time never expires. Three days offline plus 48 hours of comparison history uses the full retention window.

## Location contract

`BREEZE_LOCATION_VIEW` defaults to `public.trusted_breeze_locations`. The consumer supplies one row per eligible location. Use a unique integer `location_id`, text `comparison_group`, and non-null double precision `latitude` and `longitude` in WGS84 degrees. Both configured names must use lowercase SQL identifiers in `schema.relation` form.

Trusted Breeze hashes each group in ID order every minute by default. It atomically rebuilds changed or incomplete groups and removes departed entries from `trusted_breeze.location_neighbor_cache`. The cache stores the target ID, group, ordered neighbor IDs, count, radius, hash and calculation time. Search settings can be overridden in the environment.

| Variable | Default | Meaning |
| --- | --- | --- |
| `NEIGHBORS_REFRESH_INTERVAL_MS` | `60000` | Time between cache checks and retention cleanup runs in milliseconds |
| `NEIGHBORS_RADII_METERS` | `10000,50000,300000` | Positive integer search radii in increasing order |
| `NEIGHBORS_MIN_CANDIDATES` | `5` | Minimum count to stop expanding the search, at most the configured maximum |
| `NEIGHBORS_MAX_NEIGHBORS` | `20` | Maximum number of locations returned for each target |

The first radius with enough candidates wins, otherwise the last radius applies. Results exclude the target and are ordered by distance then ID. Changing the radii or either count changes the group hash and rebuilds the cache on the next refresh. Changing only the interval preserves the cache.

An empty list permits validation. A missing target defers its readings. Removing a location from the view does not delete unfinished work. The consumer must explicitly resolve readings for permanently retired targets. A failed refresh retains the last complete cache and pauses new checks until a successful refresh.
