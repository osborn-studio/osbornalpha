/** Fresh vs seeded pre-migration upgrade. Local synthetic data only. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { startLocalDatabase, stopLocalDatabase, ownedPool } from '../s4/local-db';
import { migrationInventory, recoveredMigration } from './research-checks';
import { entityMigrations, checkEntityFunctionAccess, entityFunctions, hostedFunctionGrants, schemaFile } from './entity-master';

const onboardingMigration = '20261220090000_profiles_onboarding.sql';

async function rehearseEntityMasterRollback(db: ReturnType<typeof ownedPool>) {
  await checkEntityFunctionAccess(db);
  const runbook = readFileSync('docs/runbooks/entity-master.md', 'utf8');
  const rollback = /<!-- entity-master-rollback:start -->\s*```sql\r?\n([\s\S]+?)\r?\n```\s*<!-- entity-master-rollback:end -->/.exec(runbook)?.[1];
  if (!rollback) throw new Error('Entity master rollback SQL missing from runbook');

  // Complete the existing SYNTH fixture so all five legacy counts are nonzero.
  await db.query(`insert into public.issuers(issuer_id,canonical_name_en,cik)
      values('00000000-0000-4000-8000-000000000007','Synthetic','1717171');
    insert into public.issuer_securities(issuer_id,ticker,share_class,valid_from,valid_from_method,source)
      values('00000000-0000-4000-8000-000000000007','SYNTH','unknown','2020-01-01','curated','fixture');
    insert into public.security_aliases(alias,ticker,alias_type,source) values('SYNTH.A','SYNTH','symbol','fixture');
    insert into public.security_universe_memberships(ticker,universe,as_of_date,source)
      values('SYNTH','sp500','2026-01-01','fixture');`);
  const legacyCounts = async () => (await db.query(`select
    (select count(*) from public.stocks_universe) as stocks_universe,
    (select count(*) from public.issuers) as issuers,
    (select count(*) from public.issuer_securities) as issuer_securities,
    (select count(*) from public.security_aliases) as security_aliases,
    (select count(*) from public.security_universe_memberships) as security_universe_memberships`)).rows[0];
  const before = await legacyCounts();
  await db.query(rollback);
  await db.query(rollback); // A second rollback must be harmless.
  const after = await legacyCounts();
  for (const table of Object.keys(before)) {
    if (before[table] !== after[table]) throw new Error(`Entity master rollback changed row count for ${table}`);
  }

  const remaining = await db.query(`select tablename as name from pg_tables where schemaname='public'
      and tablename in ('exchanges','instruments','listings','identifier_schemes','identifiers','indexes','index_memberships')
    union all select proname from pg_proc where pronamespace='public'::regnamespace
      and proname=any($1::name[])
    union all select column_name from information_schema.columns
      where table_schema='public' and table_name='stocks_universe' and column_name='listing_id'`, [entityFunctions]);
  if (remaining.rows.length) throw new Error(`Entity master rollback left objects: ${remaining.rows.map(r => r.name).join(', ')}`);
  // Separate autocommit queries release the schema locks before backfill.
  await db.query(hostedFunctionGrants);
  await db.query(readFileSync(join('supabase/migrations', schemaFile), 'utf8'));
  const pending = await db.query("select listing_id from public.stocks_universe where ticker='SYNTH'");
  if (pending.rows[0]?.listing_id !== null) throw new Error('Expected SYNTH to await backfill');
  for (const file of entityMigrations.slice(1)) await db.query(readFileSync(join('supabase/migrations', file), 'utf8'));
  await checkEntityFunctionAccess(db);
  const drift = await db.query('select * from public.entity_master_drift() limit 1');
  if (drift.rows.length) throw new Error(`Entity master drift after replay: ${JSON.stringify(drift.rows[0])}`);
}

async function main() {
  migrationInventory();
  mkdirSync('reports', { recursive: true }); rmSync('reports/migration-rehearsal.json', { force: true });
  const states: Awaited<ReturnType<typeof startLocalDatabase>>[] = [];
  let seeded = false, schemaHash = '', interrupted = false;
  let primaryError: unknown;
  const stop = () => { interrupted = true; };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  try {
    states.push(await startLocalDatabase({ rehearsalDefaultTableGrants: true }));
    states.push(await startLocalDatabase({ rehearsalDefaultTableGrants: true, beforeMigration: async (db, file) => {
      if (file === '20261229090000_llm_fallback_consent.sql') {
        await db.query(`insert into public.llm_settings(user_id,provider,model,api_key_cipher)
          values ('00000000-0000-4000-8000-000000000001','synthetic','example','fixture')`);
      }
      if (file !== recoveredMigration.file) return;
      await db.query(`insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000001','migration@example.test');
        insert into public.stocks_universe(ticker,name,market,exchange,currency) values('SYNTH','Synthetic','US','NYSE','USD');
        insert into public.watchlists(id,user_id,name) values('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','Synthetic');
        insert into public.watchlist_items(id,watchlist_id,user_id,ticker,notes) values('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','SYNTH','preserve me');
        insert into public.broker_reports(user_id,ticker,broker) values('00000000-0000-4000-8000-000000000001','SYNTH','Synthetic');
        insert into public.briefs(id,user_id,brief_date) values('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','2026-01-01');
        insert into public.perspectives(brief_id,user_id,ticker,persona,stance) values('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','SYNTH','buffett','neutral');
        insert into public.news_items(id,user_id,ticker,title,published_at) values('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','SYNTH','Synthetic',now());`);
      seeded = true;
    } }));
    if (!seeded) throw new Error('Upgrade fixture was not inserted before recovered migration');
    const dump = (state: typeof states[number]) => {
      const url = new URL(state.adminUrl); const password = url.password; url.password = '';
      return execFileSync(join(state.bin, 'pg_dump'), ['--schema-only', '--no-owner', '--schema=public', '--dbname', url.toString()], { encoding: 'utf8', env: { ...process.env, PGPASSWORD: password }, maxBuffer: 8 * 1024 * 1024, timeout: 30_000 })
        .split('\n').filter(line => !line.startsWith('\\restrict ') && !line.startsWith('\\unrestrict ')).join('\n');
    };
    const fresh = dump(states[0]);
    if (fresh !== dump(states[1])) throw new Error('Fresh and seeded-upgrade public schemas differ');
    schemaHash = createHash('sha256').update(fresh).digest('hex');
    const db = ownedPool({ connectionString: states[1].adminUrl });
    try {
      const item = (await db.query("select notes,status,decision_version from public.watchlist_items where ticker='SYNTH'")).rows[0];
      if (item?.notes !== 'preserve me' || item.status !== 'watching' || item.decision_version !== 0) throw new Error('Upgrade did not preserve existing item/defaults');
      const news = (await db.query("select id::text,source_key from public.news_items where ticker='SYNTH'")).rows[0];
      if (!news || news.id !== news.source_key) throw new Error('Existing news source_key not backfilled');
      const broker = (await db.query("select id::text,source_key from public.broker_reports where ticker='SYNTH'")).rows[0];
      if (!broker || broker.id !== broker.source_key) throw new Error('Existing broker source_key not backfilled');
      const perspective = (await db.query("select brief_id from public.perspectives where ticker='SYNTH'")).rows[0];
      if (!perspective?.brief_id) throw new Error('Existing perspective origin lost');
      const acl = (await db.query(`select has_table_privilege('authenticated','public.watchlist_alerts','UPDATE') as default_update_allowed,
        has_table_privilege('authenticated','public.watchlist_alert_events','UPDATE') as update_allowed,
        has_function_privilege('authenticated','public.claim_watchlist_alert_events(integer)','EXECUTE') as claim_allowed,
        has_function_privilege('anon','public.update_watchlist_item_decision(uuid,integer,jsonb)','EXECUTE') as anon_allowed,
        has_function_privilege('authenticated','public.update_watchlist_item_decision(uuid,integer,jsonb)','EXECUTE') as owner_allowed`)).rows[0];
      if (!acl.default_update_allowed || acl.update_allowed || acl.claim_allowed || acl.anon_allowed || !acl.owner_allowed) throw new Error('Recovered migration ACL regression');

      const existingProfile = (await db.query("select onboarding_dismissed_at::text as dismissed_at from public.profiles where id='00000000-0000-4000-8000-000000000001'")).rows[0];
      if (!existingProfile?.dismissed_at) throw new Error('Onboarding migration did not backfill an existing profile');
      await db.query("insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000006','onboarding@example.test')");
      await db.query(`insert into public.llm_settings(user_id,provider,model,api_key_cipher)
        values ('00000000-0000-4000-8000-000000000006','synthetic','example','fixture')`);
      const consent = await db.query("select allow_platform_fallback from public.llm_settings where provider='synthetic'");
      if (consent.rowCount !== 2 || consent.rows.some(row => row.allow_platform_fallback !== false)) {
        throw new Error('Existing and new personal settings must default to no platform fallback');
      }
      const readNewProfile = async () => (await db.query("select onboarding_dismissed_at from public.profiles where id='00000000-0000-4000-8000-000000000006'")).rows[0];
      if ((await readNewProfile())?.onboarding_dismissed_at !== null) throw new Error('New profile must start with onboarding undismissed');
      await db.query(readFileSync(join('supabase/migrations', onboardingMigration), 'utf8'));
      if ((await readNewProfile())?.onboarding_dismissed_at !== null) throw new Error('Onboarding migration replay dismissed a new profile');
      await rehearseEntityMasterRollback(db);
    } finally { await db.end(); }
    // Exercise cleanup when a cluster has already stopped, without touching any external cluster.
    execFileSync(join(states[0].bin, 'pg_ctl'), ['-D', join(states[0].directory, 'data'), '-m', 'immediate', '-w', 'stop'], { stdio: 'pipe', timeout: 30_000 });
    if (interrupted) throw new Error('Rehearsal interrupted');
  } catch (e) { primaryError = e; throw e; } finally {
    const failures: unknown[] = [];
    for (const state of states.reverse()) { try { stopLocalDatabase(state); } catch (e) { failures.push(e); } }
    process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop);
    if (failures.length) throw new AggregateError(primaryError ? [primaryError, ...failures] : failures, `${primaryError instanceof Error ? primaryError.message + '; ' : ''}Local rehearsal cleanup failed`);
  }
  writeFileSync('reports/migration-rehearsal.json', JSON.stringify({ schemaHash, fresh: 'passed', seededUpgrade: 'passed', entityMasterRollback: 'passed', cleanup: 'stopped', productionEquivalence: 'not_verified', acl: 'passed', scope: 'public schema and ACL excluding owners; not full Supabase parity' }, null, 2));
  console.log('PASS: fresh schema equals seeded upgrade; existing rows preserved; entity master rollback and replay passed; both local clusters stopped.');
}
main().catch(e => { console.error((e as Error).message); process.exitCode = 1; });
