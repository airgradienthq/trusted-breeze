# Trusted Breeze

Trusted Breeze helps air quality networks spot PM2.5 readings that may be unreliable. It flags individual readings so an application can decide which values to show, filter, or review.

## How it works

Your application decides which readings need a check and stores the final results. Trusted Breeze processes readings in a shared PostgreSQL database with PostGIS. The diagrams show the default database names and refresh intervals.

### Reading flow

Neighbor refresh runs independently of ingestion. A successful check sets `validation_status` to `COMPLETED` even when the reading is an outlier. The `is_pm25_outlier` flag tells you the result.

```text
 YOUR APPLICATION                 | TRUSTED BREEZE
----------------------------------+----------------------------------------------
 [1] Publish eligible locations   | Refresh neighbors every minute
 public.trusted_breeze_locations -+--> Hash each group and its search settings
                                  |    Rebuild changed or missing lists in
                                  |    trusted_breeze.location_neighbor_cache
----------------------------------+----------------------------------------------
 [2] Stage every reading ---------+--> trusted_breeze.measurement_staging
     Set the initial status       |
     COMPLETED (your own flag) ---+--> Skip automatic checks
     PENDING ---------------------+--> [3] Poll staging every second when idle
                                  |        Check PM2.5 against staged history
                                  |        and readings from nearby locations
                                  |          +-- Success -> COMPLETED with flag
                                  |          +-- Error ---> FAILED for review
----------------------------------+----------------------------------------------
 [4] In one transaction           |    trusted_breeze.measurement_staging
     Save final readings <--------+--- COMPLETED and copied_at IS NULL
     Set copied_at ---------------+--> [5] Keep copied rows for 120 hours
                                  |        Leave uncopied rows in staging
```

### Components and database access

Run the Trusted Breeze migration first. Your application then provides a view of eligible locations and can add its own columns to staging. The arrows show which component reads or writes each database object.

```text
+----------------------------------------+     +----------------------------------------+
| YOUR APPLICATION                       |     | TRUSTED BREEZE                         |
| Decide which readings need checks      |     | Refresh neighbors and validate PM2.5   |
| Store final readings and flags         |     | Clean up expired staging rows          |
|                                        |     |                                        |
| [2] Application migrations             |     | [1] db-migrate container               |
|   Create the location view             |     |   Create the trusted_breeze schema     |
|   Add optional staging columns         |     |   Create the staging and cache tables  |
+---+------------------------------------+     +------------------------------------+---+
    |                                                                               |
+---+-------------------------------------------------------------------------------+---+
|   |                    SHARED POSTGRESQL DATABASE WITH POSTGIS                    |   |
|   |                  +-----------------------------------------+                  |   |
|   |                  | Your application owns this view         |                  |   |
|   +---- DEFINE ----->| public.trusted_breeze_locations         |<--- READ ONLY ---+   |
|   |                  +-----------------------------------------+                  |   |
|   |                                                                               |   |
|   |                  +-----------------------------------------+                  |   |
|   |                  | Trusted Breeze owns these tables        |                  |   |
|   +-- INSERT/READ -->| trusted_breeze.measurement_staging      |<-- READ/UPDATE --+   |
|   +- SET copied_at ->|   Retain copied rows for 120 hours      |<- EXPIRE COPIES -+   |
|   |                  +-----------------------------------------+                  |   |
|   |                  | trusted_breeze.location_neighbor_cache  |<-- READ/WRITE ---+   |
|   |                  +-----------------------------------------+                  |   |
+---------------------------------------------------------------------------------------+
```

Trusted Breeze uses Knex and Objection. Your application can use any PostgreSQL client. See the [database contract](docs/database-schema.md) for the four required view columns, configurable names and example SQL.

### How readings are checked

When a new reading is ready to check, Trusted Breeze applies three rules in order. It flags the reading as soon as one rule matches.

1. **High value.** Does the reading reach or exceed the configured PM2.5 limit?
2. **Stuck value.** Has this location reported essentially the same value across enough recent readings to suggest the sensor is stuck?
3. **Nearby readings.** When nearby locations have readings from around the same time, does this value differ unusually from theirs?

Trusted Breeze runs these checks in the background and saves the result in staging. For example, if one location reports a sharp spike while nearby locations report much lower values, an application can use the flag to mark that reading for review.

## Run with Docker Compose

Compose runs the Knex migrations in a separate `db-migrate` container. Trusted Breeze waits for that container to finish successfully. PostgreSQL and its network come from the consumer.

### First installation

1. Copy `.env.example` to `.env`.
2. Set the PostgreSQL host, port, database name and credentials in `.env`. Set `DATASOURCE_DOCKER_NETWORK` to the name of an existing Docker network from which Trusted Breeze can reach PostgreSQL.
3. Enable PostGIS in the target database for neighbor calculations. If the server already has PostGIS installed, a database administrator can run `CREATE EXTENSION IF NOT EXISTS postgis;` in that database.
4. Create the [base tables](docs/database-schema.md#installation) from the Trusted Breeze repository. The baseline migration runs `SELECT PostGIS_Version()` before creating the enum or tables. If the check fails, verify that PostGIS is enabled and its schema is on the database user's search path, then retry the migration.

   ```sh
   export IMAGE_TAG=$(git describe --tags --always)
   docker compose build trusted-breeze
   docker compose run --rm db-migrate
   ```

5. Run the consumer's migrations to add its staging columns and location view. Then start Trusted Breeze as shown below.

### Start or update Trusted Breeze

From the Trusted Breeze repository, run both commands in the same shell after checking out the version to deploy.

```sh
export IMAGE_TAG=$(git describe --tags --always)
docker compose up -d
```

Both `trusted-breeze` and `db-migrate` use the image `trusted-breeze:${IMAGE_TAG}`. Run `docker compose config --images` to check the resolved tag. Knex skips migrations already applied.

Use Docker-compatible Git tags. Uncommitted edits keep the same image tag, so use `docker compose up -d --build` to include local changes when reusing a tag.

### Swagger UI and health check

Open [Swagger UI](http://localhost:3010/docs) to try [`GET /health`](http://localhost:3010/health). It returns `{"status":"ok"}` when the HTTP service is running. Swagger shows the Docker image tag from `IMAGE_TAG`, defaulting to `latest`.

Compose publishes the service on `127.0.0.1` only. To change the port, set `PORT` in `.env` and run `docker compose up -d` again. The host and container use the same port.

## Connect an application

Write every reading to staging. Set `validation_status` to `PENDING` for automatic checks or `COMPLETED` with your own flag to bypass them. The staging insert is the only handoff.

Trusted Breeze polls for pending readings with cached neighbors. By default it processes up to 1,000 readings per batch and waits one second when idle. After downtime it resumes with the oldest eligible readings. Your application copies completed rows and sets `copied_at` in the same transaction.

## Development

The app and Knex use `.env` by default (production), `.env.development` for development and `.env.staging` for staging. Tests skip env files. Existing process variables take precedence. Set `NODE_ENV` before launching the command to select a file. For `npm run start:dev`, copy `.env.example` to `.env.development` and fill in your development settings.

Run `npx knex migrate:make <name> --knexfile knexfile.ts` to create a TypeScript migration in `database/migrations/`. Apply pending migrations with `npx knex migrate:latest --knexfile knexfile.ts` or its alias `npm run migration:run`.

Run `npm ci`, `npm run build` and `npm test -- --runInBand`. To verify a minimal consumer with custom relation names, run `BREEZE_TEST_DATABASE_URL=... node --test test/contract.test.cjs` after building. Use a local PostgreSQL login allowed to create a disposable database and install PostGIS.

## License

AGPL-3.0-only.
