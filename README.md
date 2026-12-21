# Trusted Breeze

Trusted Breeze is a an outlier detection service for PM2.5 sensor networks. It checks each measurement against a configurable upper limit, looks for stuck sensor values in the location’s recent history, and detects spatial outliers using the median of nearby readings.

A background worker validates measurements in batches and writes the validation status and PM2.5 outlier flag to the staging table in your Data Source App’s PostgreSQL database. Your app can use the flag to filter measurements or route them for review.

## Quick start with sample data

The demo includes a Sample Data Source App and a temporary PostgreSQL database with PostGIS.

To customize the simulation, edit [`demo/config.yml`](demo/config.yml) before launch. Each setting includes a comment explaining how to use it.

Run Docker Compose from the repository root.

```sh
docker compose -f demo/compose.demo.yml up --build --attach data-source-app
```

By default, the app generates 72 hours of synthetic measurements for 30 locations, then sends a live batch immediately and another every five minutes. The terminal reports injected anomalies and detected outliers for each batch.

Press **Ctrl+C** to stop the demo and clear the sample data. Run this command to remove the demo containers, network and volumes.

```sh
docker compose -f demo/compose.demo.yml down --volumes
```

## Documentation

- [Configure the demo](docs/demo.md) — set the generation mode, history window, sampling interval and anomaly rate.
- [Architecture and data flow](docs/architecture.md) — explore the validation rules, neighbor selection and database access.
- [Connect your Data Source App](docs/deployment.md) — configure PostgreSQL access, run migrations and deploy with Docker Compose.
- [Database contract](docs/database-schema.md) — review the staging schema, location view and SQL examples.
- [Development and testing](docs/development.md) — check dependencies, build locally and run unit and integration tests.

## License

[AGPL-3.0-only](LICENSE).
