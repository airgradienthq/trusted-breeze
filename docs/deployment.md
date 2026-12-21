# Connect your Data Source App with Docker Compose

Compose runs the Knex migrations in a separate `db-migrate` container. Trusted Breeze waits for that container to finish successfully. Your Data Source App provides PostgreSQL and the Docker network. See the [database contract](database-schema.md) for the location view and staging table.

## First installation

1. From the repository root, copy [`.env.example`](../.env.example) to `.env`.
2. Set the PostgreSQL host, port, database name and credentials in `.env`. Set `DATASOURCE_DOCKER_NETWORK` to the name of an existing Docker network from which Trusted Breeze can reach PostgreSQL.
3. Enable PostGIS in the target database for neighbor calculations. If the server already has PostGIS installed, a database administrator can run `CREATE EXTENSION IF NOT EXISTS postgis;` in that database.
4. Create the [base tables](database-schema.md#installation) from the Trusted Breeze repository. The baseline migration runs `SELECT PostGIS_Version()` before creating the enum or tables. If the check fails, verify that PostGIS is enabled and its schema is on the database user's search path, then retry the migration.

   ```sh
   export IMAGE_TAG=$(git describe --tags --always)
   docker compose build trusted-breeze
   docker compose run --rm db-migrate
   ```

5. Run your Data Source App’s migrations to create the location view and add any extra staging columns. Then start Trusted Breeze as shown below.

## Start or update Trusted Breeze

From the Trusted Breeze repository, run both commands in the same shell after checking out the version to deploy.

```sh
export IMAGE_TAG=$(git describe --tags --always)
docker compose up -d
```

Both `trusted-breeze` and `db-migrate` use the image `trusted-breeze:${IMAGE_TAG}`. Run `docker compose config --images` to check the resolved tag. Knex skips migrations already applied.

Use Docker-compatible Git tags. Uncommitted edits keep the same image tag, so use `docker compose up -d --build` to include local changes when reusing a tag.

## Swagger UI and health check

Open [Swagger UI](http://localhost:3010/docs) to try [`GET /health`](http://localhost:3010/health). It returns `{"status":"ok"}` when the HTTP service is running. Swagger shows the Docker image tag from `IMAGE_TAG`, defaulting to `latest`.

Compose publishes the service on `127.0.0.1` only. To change the port, set `PORT` in `.env` and run `docker compose up -d` again. The host and container use the same port.
