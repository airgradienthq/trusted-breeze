const { setTimeout: sleep } = require('node:timers/promises');
const { Client } = require('pg');
const { createGenerator, readSettings } = require('./generator.cjs');

async function stage(db, readings, batch) {
  await db.query(
    `WITH samples AS (
       INSERT INTO demo.readings (location_id, measured_at, pm25, scenario, batch)
       SELECT location, measured, value, label, $5
       FROM unnest($1::int[], $2::timestamp[], $3::float8[], $4::text[])
         AS input(location, measured, value, label)
       RETURNING location_id, measured_at, pm25
     )
     INSERT INTO trusted_breeze.measurement_staging (location_id, measured_at, pm25)
     SELECT location_id, measured_at, pm25 FROM samples`,
    [
      readings.map((r) => r.location),
      readings.map((r) => r.measuredAt),
      readings.map((r) => r.pm25),
      readings.map((r) => r.label),
      batch,
    ],
  );
}

async function collect(db) {
  // Save the actual result and acknowledge the copy in one transaction.
  const { rows } = await db.query(`
    WITH completed AS (
      UPDATE trusted_breeze.measurement_staging SET copied_at = now() AT TIME ZONE 'UTC'
      WHERE validation_status = 'COMPLETED' AND copied_at IS NULL
      RETURNING location_id, measured_at, is_pm25_outlier
    )
    UPDATE demo.readings r SET is_pm25_outlier = c.is_pm25_outlier
    FROM completed c
    WHERE r.location_id = c.location_id AND r.measured_at = c.measured_at
    RETURNING r.batch, r.scenario, r.is_pm25_outlier,
      -- Score stuck readings against the generated history, independently of the worker's flag.
      CASE WHEN r.scenario = 'stuck' THEN (
        SELECT count(p.pm25) >= 24 AND bool_and(p.pm25 = r.pm25)
        FROM demo.readings p
        WHERE p.location_id = r.location_id
          AND p.measured_at >= r.measured_at - interval '48 hours'
          AND p.measured_at < r.measured_at
      ) ELSE true END AS eligible
  `);
  const failures = await db.query(
    "SELECT 1 FROM trusted_breeze.measurement_staging WHERE validation_status = 'FAILED' LIMIT 1",
  );
  if (failures.rowCount) throw new Error('Validation failed. Check the Trusted Breeze logs.');
  return rows;
}

function recordResult(pending, row) {
  const result = pending.get(row.batch);
  result.validated++;
  if (row.is_pm25_outlier) result.flagged++;

  const counts = result.byScenario.get(row.scenario) ?? { total: 0, flagged: 0 };
  if (row.eligible) {
    counts.total++;
    if (row.is_pm25_outlier) counts.flagged++;
  }
  result.byScenario.set(row.scenario, counts);

  if (result.validated !== result.total) return;

  console.log(`${result.name} | Validated ${result.total} readings | Flagged ${result.flagged}`);
  for (const [scenario, counts] of result.byScenario) {
    const summary = counts.total
      ? `${counts.flagged} of ${counts.total} flagged`
      : 'insufficient history';
    console.log(`  ${scenario} | ${summary}`);
  }
  pending.delete(row.batch);
}

async function run(db, config, signal) {
  const { mode, locations, steps, historyMs, interval } = config;
  const generate = createGenerator(config);
  const pending = new Map();

  await db.query(
    `
    INSERT INTO demo.locations (location_id, latitude, longitude)
    SELECT id, 50.45 + (id / 10) * 0.005, 30.52 + (id % 10) * 0.005
    FROM generate_series(1, $1::int) AS id
  `,
    [locations],
  );

  async function publish(batch, samples, name) {
    let chunk = [];
    let total = 0;
    let injected = 0;
    for (const sample of samples) {
      if (signal.aborted) return;
      chunk.push(sample);
      total++;
      if (sample.label !== 'normal') injected++;
      if (chunk.length === 5000) {
        await stage(db, chunk, batch);
        chunk = [];
      }
    }
    if (chunk.length) await stage(db, chunk, batch);
    pending.set(batch, { name, total, validated: 0, flagged: 0, byScenario: new Map() });
    console.log(`${name} | Generated ${total} readings | Anomalies injected ${injected}`);
  }

  // Anchor both batches to one timestamp so inserting history cannot shift
  // the first live reading past the start of the worker's lookback window.
  const firstLiveAt = Date.now();
  const start = firstLiveAt - historyMs;
  function* history() {
    for (let step = 0; step < steps; step++) {
      yield* generate(step, new Date(start + step * interval));
    }
  }

  console.log(
    `Sample Data Source App | ${mode}, ${locations} locations, ${config.scenario}, seed ${config.seed}`,
  );
  await publish(0, history(), 'History');

  let batch = 0;
  let nextLive = Date.now();
  while (!signal.aborted && (mode === 'realtime' || pending.size)) {
    if (mode === 'realtime' && Date.now() >= nextLive) {
      const measuredAt = new Date(batch === 0 ? firstLiveAt : Date.now());
      nextLive = Date.now() + interval;
      const readings = generate(steps + batch, measuredAt);
      batch++;
      await publish(batch, readings, `Live ${batch} at ${measuredAt.toISOString()}`);
    }

    if (pending.size) {
      for (const row of await collect(db)) recordResult(pending, row);
    }
    if (mode === 'realtime') {
      await sleep(Math.min(1000, Math.max(0, nextLive - Date.now())));
    } else if (pending.size) {
      await sleep(1000);
    }
  }
}

async function main() {
  const config = readSettings();
  const stop = new AbortController();
  process.on('SIGTERM', () => stop.abort());
  process.on('SIGINT', () => stop.abort());
  const db = new Client({
    host: process.env.DATABASE_HOST,
    database: process.env.DATABASE_NAME,
    user: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
  });
  await db.connect();
  try {
    await run(db, config, stop.signal);
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
