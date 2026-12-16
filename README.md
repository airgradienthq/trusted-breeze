# Trusted Breeze

Trusted Breeze helps air quality networks spot PM2.5 readings that may be unreliable. It flags individual readings so an application can decide which values to show, filter, or review.

Trusted Breeze connects directly to the data source application’s PostgreSQL database. It reads sensor measurements and neighbour lists from that database and writes the check result back to the measurement row. The [database schema reference](docs/database-schema.md) describes the required table, view, and permissions.

## How it works

When a new reading is ready to check, Trusted Breeze applies three rules in order. It flags the reading as soon as one rule matches.

1. **High value.** Does the reading reach or exceed the configured PM2.5 limit?
2. **Stuck value.** Has this location reported essentially the same value across enough recent readings to suggest the sensor is stuck?
3. **Nearby readings.** When nearby locations have readings from around the same time, does this value differ unusually from theirs?

Trusted Breeze runs these checks in the background and saves the result alongside the original measurement. For example, if one location reports a sharp spike while nearby locations report much lower values, an application can use the flag to mark that reading for review.

## Run with Docker Compose

Compose starts Trusted Breeze and its own Valkey. If your data source application provides PostgreSQL or creates the Docker network, start that application first.

1. On first setup, copy `.env.example` to `.env`.
2. Set the PostgreSQL host, port, database name and credentials in `.env`. Set `DATASOURCE_DOCKER_NETWORK` to the name of an existing Docker network from which Trusted Breeze can reach PostgreSQL.
3. Set `TRUSTED_BREEZE_API_TOKEN` to the same token used by the consumer application.
4. From the Trusted Breeze repository, run:

   ```bash
   docker compose up -d --build
   ```

## Connect an application

Your application chooses which readings to check and which locations to use as neighbours. It saves each selected reading as `PENDING` in PostgreSQL and sends its identifier to Trusted Breeze. Trusted Breeze queues the work in Valkey and writes the outcome to `validation_status` and `is_pm25_outlier` on the measurement row. See the [PostgreSQL schema and required permissions](docs/database-schema.md).

Both endpoints use the bearer token configured in `TRUSTED_BREEZE_API_TOKEN`.

Send up to 1,000 readings per request. Each location ID and timestamp identifies a reading already in PostgreSQL.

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

After saving a neighbour list, send its complete contents. A request can include up to 1,000 locations with up to 20 neighbours each. An empty array means the location has no eligible neighbours.

```http
POST /internal/neighbors/update
Authorization: Bearer <token>
Content-Type: application/json

{ "locations": [{ "locationId": 12, "neighborIds": [34, 78] }] }
```

## License

AGPL-3.0-only.
