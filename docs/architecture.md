# How Trusted Breeze works

Your application decides which readings need a check and stores the final results. Trusted Breeze processes readings in your Data Source App’s PostgreSQL database. The diagrams show the default table names and refresh intervals. The demo checks for neighbor changes every five seconds.

## Reading flow

Write every reading to staging. Set `validation_status` to `PENDING` for automatic checks or `COMPLETED` with your own flag to bypass them. The staging insert is the only handoff.

Trusted Breeze polls for pending readings with cached neighbors. By default it processes up to 1,000 readings per batch and waits one second when idle. After downtime it resumes with the oldest eligible readings. Your application copies completed rows and sets `copied_at` in the same transaction.

Neighbor refresh runs independently of ingestion. A successful check sets `validation_status` to `COMPLETED` even when the reading is an outlier. The `is_pm25_outlier` flag tells you the result.

```text
 DATA SOURCE APP                  | TRUSTED BREEZE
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

## Components and database access

Run the Trusted Breeze migration first. Your application then provides a view of eligible locations and can add its own columns to staging. The arrows show which component reads or writes each database object.

```text
+----------------------------------------+     +----------------------------------------+
| DATA SOURCE APP                        |     | TRUSTED BREEZE                         |
| Decide which readings need checks      |     | Refresh neighbors and validate PM2.5   |
| Store final readings and flags         |     | Clean up expired staging rows          |
|                                        |     |                                        |
| [2] Application migrations             |     | [1] db-migrate container               |
|   Create the location view             |     |   Create the trusted_breeze schema     |
|   Add optional staging columns         |     |   Create the staging and cache tables  |
+---+------------------------------------+     +------------------------------------+---+
    |                                                                               |
+---+-------------------------------------------------------------------------------+---+
|   |                    DATA SOURCE APP DATABASE (POSTGRESQL)                      |   |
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

Your application can use any PostgreSQL client. See the [database contract](database-schema.md) for the four required view columns, configurable names and example SQL.

## How readings are checked

When a new reading is ready to check, Trusted Breeze applies three rules in order. It flags the reading as soon as one rule matches.

1. **High value.** Does the reading reach or exceed the configured PM2.5 limit?
2. **Stuck value.** Has this location reported essentially the same value across enough recent readings to suggest the sensor is stuck?
3. **Nearby readings.** When nearby locations have readings from around the same time, does this value differ unusually from theirs?

Trusted Breeze runs these checks in the background and saves the result in staging. For example, if one location reports a sharp spike while nearby locations report much lower values, an application can use the flag to mark that reading for review.
