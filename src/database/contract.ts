export const BREEZE_SCHEMA = 'trusted_breeze';
export const STAGING_TABLE = `${BREEZE_SCHEMA}.measurement_staging`;
export const NEIGHBOR_CACHE_TABLE = `${BREEZE_SCHEMA}.location_neighbor_cache`;
export const LOCATION_VIEW = 'public.trusted_breeze_locations';
export const QUALIFIED_NAME = /^[a-z_][a-z0-9_]{0,62}\.[a-z_][a-z0-9_]{0,62}$/;

// PostgreSQL parameters only bind values. Validate both parts before quoting identifiers.
export function relation(name: string) {
  if (!QUALIFIED_NAME.test(name)) throw new Error('Expected a schema-qualified PostgreSQL name');
  const [schema, tableName] = name.split('.');
  return { schema, tableName, sql: `"${schema}"."${tableName}"` };
}
