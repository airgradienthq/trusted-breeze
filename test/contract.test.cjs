// Run after npm run build with BREEZE_TEST_DATABASE_URL pointing to a local
// PostGIS server. All fixtures live in a uniquely named disposable database.
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { knex } = require('knex');
const { DatabaseService } = require('../dist/database/database.service');
const { NeighborRepository } = require('../dist/neighbors/neighbor.repository');
const { ValidationWorkerService } = require('../dist/validation/validation-worker.service');
const {
  Pm25OutlierAlgorithmService,
} = require('../dist/validation/pm25-outlier-algorithm.service');
const { getDatabaseSettings } = require('../dist/config/database.config');
const { getNeighborsSettings } = require('../dist/config/neighbors.config');
const { getValidationSettings } = require('../dist/config/validation.config');
const { validationSchema } = require('../dist/config/validation');

process.env.TZ = 'UTC';
const url = process.env.BREEZE_TEST_DATABASE_URL;
test(
  'minimal consumer contract, group invalidation, recovery and expiry',
  { skip: !url },
  async () => {
    const server = new URL(url);
    const name = 'contract_' + randomUUID().replaceAll('-', '');
    const admin = knex({ client: 'pg', connection: url });
    let database;
    let created = false;
    try {
      // Start without extensions that the server may have added to template1.
      await admin.raw('CREATE DATABASE ?? TEMPLATE template0', [name]);
      created = true;
      const env = {
        NODE_ENV: 'test',
        DATABASE_HOST: server.hostname,
        DATABASE_PORT: server.port || '5432',
        DATABASE_NAME: name,
        DATABASE_USER: decodeURIComponent(server.username),
        DATABASE_PASSWORD: decodeURIComponent(server.password),
        BREEZE_STAGING_TABLE: 'partner.samples',
        BREEZE_LOCATION_VIEW: 'partner.sites',
      };
      const { error } = validationSchema.validate(env);
      assert.ifError(error);
      // An older reading for a removed target must not block a batch of one.
      const config = getValidationSettings({ OUTLIER_WORKER_BATCH_SIZE: '1' });
      database = new DatabaseService(getDatabaseSettings(env));
      const { db, readings, neighbors } = database;
      await db.raw('CREATE SCHEMA partner');
      const migrate = () =>
        execFileSync(
          process.execPath,
          [require.resolve('knex/bin/cli.js'), 'migrate:latest', '--knexfile', 'knexfile.ts'],
          { cwd: resolve(__dirname, '..'), env: { ...process.env, ...env }, stdio: 'pipe' },
        );
      assert.throws(migrate, /Trusted Breeze requires PostGIS/);
      assert.equal(await db.schema.withSchema('partner').hasTable('samples'), false);
      await db.raw('CREATE EXTENSION postgis');
      migrate();
      migrate();
      const migrations = await db('trusted_breeze.schema_migrations').where(
        'name',
        '20261218000000_create_baseline_tables.ts',
      );
      assert.equal(migrations.length, 1);
      assert.equal(await db.schema.withSchema('public').hasTable('schema_migrations'), false);
      assert.equal(
        await db.schema.withSchema('trusted_breeze').hasTable('measurement_staging'),
        false,
      );
      await db.raw(`
      CREATE TABLE partner.inputs(location_id integer PRIMARY KEY, comparison_group text, latitude float8, longitude float8);
      INSERT INTO partner.inputs SELECT i,'a',0,i*0.001 FROM generate_series(1,23) i;
      INSERT INTO partner.inputs VALUES (24,'b',0,0),(25,'c',0,1);
      CREATE VIEW partner.sites AS SELECT * FROM partner.inputs ORDER BY location_id DESC
    `);
      const repo = new NeighborRepository(database, getNeighborsSettings({}));
      const list = (id) => neighbors.query().findOne({ location_id: id });
      await repo.refresh();
      const first = await list(1);
      assert.deepEqual(
        first.neighborIds,
        Array.from({ length: 20 }, (_, i) => i + 2),
      );
      assert.equal(first.radiusUsed, 10000);
      assert.deepEqual((await list(24)).neighborIds, []);
      await db.raw(
        'CREATE OR REPLACE VIEW partner.sites AS SELECT * FROM partner.inputs ORDER BY location_id',
      );
      await repo.refresh();
      assert.deepEqual(await list(1), first);
      const refreshWith = (settings) =>
        new NeighborRepository(database, getNeighborsSettings(settings)).refresh();
      await refreshWith({ NEIGHBORS_REFRESH_INTERVAL_MS: '30000' });
      assert.deepEqual(await list(1), first);
      await refreshWith({ NEIGHBORS_MAX_NEIGHBORS: '5' });
      assert.deepEqual((await list(1)).neighborIds, [2, 3, 4, 5, 6]);
      await repo.refresh();
      assert.equal((await list(1)).groupHash, first.groupHash);
      const radii = { NEIGHBORS_RADII_METERS: '250,10000' };
      await refreshWith(radii);
      const wider = await list(1);
      assert.notEqual(wider.groupHash, first.groupHash);
      assert.equal(wider.radiusUsed, 10000);
      await refreshWith({ ...radii, NEIGHBORS_MIN_CANDIDATES: '2' });
      assert.equal((await list(1)).radiusUsed, 250);
      assert.deepEqual((await list(1)).neighborIds, [2, 3]);
      await repo.refresh();
      assert.equal((await list(1)).groupHash, first.groupHash);
      const other = await list(25);
      await db.raw("UPDATE partner.inputs SET comparison_group='b' WHERE location_id=2");
      await repo.refresh();
      assert.notEqual((await list(1)).groupHash, first.groupHash);
      assert.deepEqual((await list(24)).neighborIds, [2]);
      assert.deepEqual(await list(25), other);
      await db.raw('UPDATE partner.inputs SET longitude=0.3 WHERE location_id=3');
      await neighbors.query().delete().where('location_id', 24);
      const before = await list(1);
      await repo.refresh();
      assert.notEqual((await list(1)).groupHash, before.groupHash);
      assert.ok(await list(24));
      await db.raw('ALTER VIEW partner.sites RENAME TO unavailable');
      await assert.rejects(repo.refresh());
      assert.deepEqual(await list(25), other);
      await db.raw(
        'ALTER VIEW partner.unavailable RENAME TO sites; DELETE FROM partner.inputs WHERE location_id=25',
      );
      await repo.refresh();
      assert.equal(await list(25), undefined);
      await db.raw(`
      INSERT INTO partner.samples(location_id,measured_at,created_at,pm25,validation_status,copied_at) VALUES
        (25, now(), now()-interval '6 days', 0, 'PENDING',NULL),
        (24, now()-interval '72 hours',now()-interval '72 hours',940,'PENDING',NULL),
        (1, now(),now(),1,'COMPLETED',now()-interval '121 hours'),
        (2, now(),now(),2,'COMPLETED',now()-interval '119 hours'),
        (3, now(),now()-interval '6 days',3,'FAILED',NULL);
    `);
      const worker = new ValidationWorkerService(
        config,
        database,
        { ready: true },
        new Pm25OutlierAlgorithmService(database, config),
      );
      await worker.processNextBatch();
      const checked = await readings.query().findOne({ location_id: 24 });
      assert.equal(checked.validationStatus, 'COMPLETED');
      assert.equal(checked.isPm25Outlier, true);
      assert.ok(checked.validatedAt);
      assert.equal(checked.copiedAt, null);
      await database.removeExpiredCopies();
      assert.deepEqual(
        (await readings.query().orderBy('location_id')).map((r) => r.locationId),
        [2, 3, 24, 25],
      );
      assert.equal(
        (await readings.query().findOne({ location_id: 25 })).validationStatus,
        'PENDING',
      );
    } finally {
      await database?.onApplicationShutdown();
      if (created) await admin.raw('DROP DATABASE ??', [name]);
      await admin.destroy();
    }
  },
);
