import { readFileSync } from 'node:fs';
import type { Pool, PoolClient } from 'pg';

export const schemaFile = '20261228090000_entity_master.sql';
export const backfillFile = '20261228091000_entity_master_backfill.sql';
export const sharedFile = '20261229103000_entity_master_shared_instrument.sql';
export const readMigration = '20261229110000_search_securities_v2.sql';
export const entityMigrations = [schemaFile, backfillFile, sharedFile, readMigration];

// Apply only around entity master. Direct grants survive REVOKE ... FROM PUBLIC.
export const hostedFunctionGrants =
  'alter default privileges in schema public grant execute on functions to anon, authenticated';

export const entityFunctions = [...new Set(entityMigrations.flatMap(file => Array.from(
  readFileSync('supabase/migrations/' + file, 'utf8')
    .matchAll(/^create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\s*\(/gim),
  match => match[1],
)))];

export async function checkEntityFunctionAccess(db: Pool | PoolClient) {
  const { rows } = await db.query(`select proname, prosecdef,
      has_function_privilege('anon',oid,'execute') as anon,
      has_function_privilege('authenticated',oid,'execute') as authenticated
    from pg_proc where pronamespace='public'::regnamespace and proname=any($1::name[])`, [entityFunctions]);
  const resolvers = ['resolve_identifier', 'ticker_for_listing', 'search_securities_v2'];
  if (!resolvers.every(name => entityFunctions.includes(name)) || rows.length !== entityFunctions.length) {
    throw new Error('Unexpected entity master function inventory');
  }
  for (const name of entityFunctions) {
    const fn = rows.find(row => row.proname === name);
    const exposed = resolvers.includes(name);
    if (fn?.anon !== exposed || fn.authenticated !== exposed || (exposed && fn.prosecdef)) {
      throw new Error(`Unexpected entity master function access: ${name}`);
    }
  }
}
