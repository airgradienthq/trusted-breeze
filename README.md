# Trusted Breeze

Trusted Breeze flags potential outliers in PM2.5 sensor readings and records the results in PostgreSQL.

## Runtime flow

1. A consumer inserts eligible measurements into PostgreSQL with `validation_status = 'PENDING'`.
2. The consumer submits `locationId` and `measuredAt` identifiers to `POST /internal/validation`.
3. Trusted Breeze buffers the identifiers in a Valkey Set and processes controlled batches.
4. The worker reads measurements, history and the current neighbour list version from PostgreSQL.
5. It writes `validation_status` and `is_pm25_outlier` back to the measurement row.

The consumer supplies eligible neighbour lists. The [PostgreSQL schema reference](docs/database-schema.md) describes the required tables and views, column types, list version, and worker permissions.

Both internal endpoints require `Authorization: Bearer <TRUSTED_BREEZE_API_TOKEN>`.

### Internal API

Submit a batch (maximum 1,000 identifiers):

```http
POST /internal/validation
Authorization: Bearer <token>
Content-Type: application/json

{
  "measurements": [
    { "locationId": 123, "measuredAt": "2026-12-15T10:04:00.000Z" }
  ]
}
```

After the consumer saves a list, send its complete contents (up to 1,000 locations per request and 20 neighbours per location). An empty array means the location has no eligible neighbours.

```http
POST /internal/neighbors/update
Authorization: Bearer <token>
Content-Type: application/json

{ "locations": [{ "locationId": 12, "neighborIds": [34, 78] }] }
```

## Run with Docker Compose

Compose starts Trusted Breeze and its own Valkey. If your data source application provides PostgreSQL or creates the Docker network, start that application first.

1. On first setup, copy `.env.example` to `.env`.
2. Set the PostgreSQL host, port, database name and credentials in `.env`. Set `DATASOURCE_DOCKER_NETWORK` to the name of an existing Docker network from which Trusted Breeze can reach PostgreSQL.
3. Set `TRUSTED_BREEZE_API_TOKEN` to the same token used by the consumer application.
4. From the Trusted Breeze repository, run:

   ```bash
   docker compose up -d --build
   ```

## License

AGPL-3.0-only.
