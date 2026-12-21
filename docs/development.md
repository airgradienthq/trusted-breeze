# Development and testing

## Tech stack and minimum requirements

Trusted Breeze runs TypeScript on Node.js 22 in Docker. It uses NestJS 11, Knex for migrations and SQL queries, Objection.js for database models, and PostgreSQL with PostGIS for geographic comparisons.

| To run | What you need |
| --- | --- |
| Sample Data Source App | Docker with Linux containers and the `docker compose` command with `--attach` support. The demo includes the worker and database. |
| Your own Data Source App | Docker Compose, an existing Docker network that can reach your PostgreSQL database, PostGIS enabled, and permissions to run the [database migrations](database-schema.md#installation). |
| Local build and unit tests | npm and a Node.js version supported by the locked dependencies (20.19+ on 20.x, 22.13+ on 22.x, or 24+). |

The demo has been tested with Docker Compose 2.31.0 and PostgreSQL 16.

## Build and run unit tests

Run these commands from the repository root.

```sh
npm ci
npm run build
npm test -- --runInBand
```

## Local configuration

The app and Knex use `.env` by default (production), `.env.development` for development and `.env.staging` for staging. Tests skip env files. Existing process variables take precedence. Set `NODE_ENV` before launching the command to select a file. For `npm run start:dev`, copy `.env.example` to `.env.development` and fill in your development settings.

## Database migrations

Run `npx knex migrate:make <name> --knexfile knexfile.ts` to create a TypeScript migration in `database/migrations/`. Apply pending migrations with `npx knex migrate:latest --knexfile knexfile.ts` or its alias `npm run migration:run`.

## Database integration test

The [contract test](../test/contract.test.cjs) uses a minimal Data Source App with custom table and view names. After building, set `BREEZE_TEST_DATABASE_URL` to a local PostgreSQL connection URL with permission to create a disposable database and enable PostGIS. Run the test from the repository root.

```sh
node --test test/contract.test.cjs
```

The test skips when `BREEZE_TEST_DATABASE_URL` is unset.
