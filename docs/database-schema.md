# PostgreSQL schema

The consumer supplies a measurement table and a view of current neighbour lists in the `public` schema. Trusted Breeze reads both and writes validation results to the measurement table.

## Table `public.measurement`

Each reading has a unique key, `(location_id, measured_at)`. Store measurement times in UTC at millisecond precision so a submitted `locationId` and `measuredAt` match the row exactly.

| Column | PostgreSQL type | Purpose |
|---|---|---|
| `location_id` | `integer` | Positive location ID shared with the neighbour view and HTTP API. |
| `measured_at` | `timestamp without time zone` | Time of the reading. Also used for historical and spatial comparisons. |
| `created_at` | `timestamp without time zone` | Insertion time. The worker scans pending readings oldest first. |
| `pm25` | `double precision`, nullable | PM2.5 concentration in µg/m³. A null value produces no outlier flag on a successful check. |
| `validation_status` | `public.validation_status_enum` | The consumer sets `PENDING` to request a check. The worker writes `COMPLETED` or `FAILED`. |
| `is_pm25_outlier` | `boolean` | The worker sets this to true when it flags a reading. Interpret the flag alongside the validation status. |

All columns above except `pm25` are non-null. The worker casts its result to `validation_status_enum`, so the connection’s search path must resolve that type. [Worker queries](../src/validation/validation-worker.service.ts)

## View `public.trusted_breeze_neighbors`

Expose at most one row per location. The consumer selects the eligible neighbours and exposes only current lists.

| Column | PostgreSQL type | Purpose |
|---|---|---|
| `location_id` | `integer` | Location whose reading will be checked. |
| `neighbor_ids` | `integer[]` | Ordered list of up to 20 eligible location IDs, matching the list sent to `POST /internal/neighbors/update`. |
| `list_version` | `text` | Lowercase hex SHA-256 of the ordered IDs joined with commas. For `[34, 78]`, hash the UTF-8 string `34,78`. |

An empty array means the list is ready and has zero eligible neighbours. Hash the empty string for its version. Omit the row while a list is missing or stale, so the reading stays pending. The worker uses the version to look up the corresponding list in Valkey. [Cache implementation](../src/neighbors/neighbor.service.ts)

The PostgreSQL expression for `list_version` is:

```sql
encode(sha256(convert_to(array_to_string(neighbor_ids, ','), 'UTF8')), 'hex')
```

## Worker permissions

The worker role needs database connection access, `USAGE` on schema `public`, `SELECT` on the neighbour view and the six measurement columns above, and `UPDATE` on `measurement.validation_status` and `measurement.is_pm25_outlier`. The consumer maintains the view and its underlying tables.
