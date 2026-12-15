import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshMigratedDatabase, type FreshDatabase } from '../documents/fresh-db';
import schema from './core/fin.schema.json';
import schemes from './core/vocab/identifier_scheme.json';
import venues from './core/vocab/mic.json';
import map from './table-map.json';

type Slot = { $ref?: string; anyOf?: Slot[] };
type Definition = { properties?: Record<string, Slot>; required?: string[]; enum?: string[] };
const definitions: Record<string, Definition> = schema.$defs as Record<string, Definition>;
type Mapping = {
  table: string;
  slot_classes?: Record<string, string>;
  slots: Record<string, string>;
  not_implemented: Record<string, string>;
  local_columns: string[];
  legacy_columns: string[];
};
const classes = Object.entries<Mapping>(map.classes);
const tables = classes.map(([, m]) => m.table);

async function columns(db: PoolClient) {
  const { rows } = await db.query<{ table_name: string; column_name: string; is_nullable: string }>(
    "select table_name, column_name, is_nullable from information_schema.columns where table_schema='public' and table_name=any($1)",
    [tables],
  );
  return new Map(rows.map(r => [r.table_name + '.' + r.column_name, r.is_nullable]));
}

async function checkColumns(db: PoolClient) {
  const actual = await columns(db);
  const declared = classes.flatMap(([name, m]) => {
    if (name !== 'LegalEntity') expect(m.legacy_columns).toEqual([]);
    return [...Object.values(m.slots), ...m.local_columns, ...m.legacy_columns].map(c => m.table + '.' + c);
  });
  expect([...actual.keys()].sort(), 'column inventory').toEqual(declared.sort());
}

async function checkEnums(db: PoolClient) {
  // PostgreSQL 17 deparses text IN (...) as = ANY (ARRAY[...]). Only accept a
  // complete single-column membership test, not literals from unrelated checks.
  const { rows } = await db.query<{ tbl: string; col: string; expr: string }>(
    "select t.relname as tbl, a.attname as col, pg_get_expr(c.conbin,c.conrelid) as expr " +
    "from pg_constraint c join pg_class t on t.oid=c.conrelid " +
    "join pg_attribute a on a.attrelid=t.oid and c.conkey=array[a.attnum] " +
    "where t.relnamespace='public'::regnamespace and c.contype='c' and c.convalidated and t.relname=any($1)",
    [tables],
  );
  for (const [name, m] of classes) {
    for (const [slot, col] of Object.entries(m.slots)) {
      const property = definitions[m.slot_classes?.[slot] ?? name].properties![slot];
      const ref = property.$ref ?? property.anyOf?.find(p => p.$ref)?.$ref;
      if (!ref) continue;
      const kind = ref.split('/').at(-1)!;
      const values = definitions[kind].enum;
      if (!values) continue;
      // §5.5 implements only four of the snapshot's SubjectType targets.
      const expected = kind === 'SubjectType' ? ['LegalEntity', 'Instrument', 'Listing', 'Index'] : values;
      expect(values).toEqual(expect.arrayContaining(expected));
      const checks = rows.filter(r => r.tbl === m.table && r.col === col);
      const key = m.table + '.' + col;
      expect(checks, key).toHaveLength(1);
      const match = /^\((\w+) = ANY \(ARRAY\[(.+)\]\)\)$/.exec(checks[0].expr);
      expect(match?.[1], key).toBe(col);
      expect(match![2].split(', ').sort(), key).toEqual(expected.map(v => "'" + v + "'::text").sort());
    }
  }
}

it('maps the membership start method to snapshot evidence only for IndexMembership', () => {
  const membership = map.classes.IndexMembership;
  expect(definitions.IndexMembership.properties).toHaveProperty('evidence');
  expect(membership.slots).toHaveProperty('evidence', 'valid_from_method');
  expect(membership.not_implemented).not.toHaveProperty('evidence');
  expect(membership.local_columns).not.toContain('valid_from_method');
  expect(map.classes.Identifier.local_columns).toContain('valid_from_method');
});

describe.skipIf(!process.env.S4_TEST_STATE)('entity master snapshot conformance', () => {
  let database: FreshDatabase;
  let db: PoolClient;
  beforeAll(async () => {
    const { adminUrl } = JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8'));
    // Isolate ALTER TABLE locks from concurrently running suites.
    database = await freshMigratedDatabase(adminUrl);
  }, 120_000);
  afterAll(async () => { await database?.drop(); });
  beforeEach(async () => {
    db = await database.pool.connect();
    await db.query('begin');
  });
  afterEach(async () => {
    try { await db.query('rollback'); } finally { db.release(); }
  });

  it('1. maps snapshot classes to public tables', async () => {
    const { rows } = await db.query("select tablename from pg_tables where schemaname='public'");
    for (const [name, m] of classes) {
      expect(definitions[name]?.properties, name).toBeDefined();
      expect(rows).toContainEqual({ tablename: m.table });
    }
  });

  it('2. accounts for every slot with a column or a reason', async () => {
    const actual = await columns(db);
    for (const [name, m] of classes) {
      expect([...Object.keys(m.slots), ...Object.keys(m.not_implemented)].sort(), name)
        .toEqual([...Object.keys(definitions[name].properties!), ...Object.keys(m.slot_classes ?? {})].sort());
      for (const reason of Object.values(m.not_implemented)) expect(reason.trim()).not.toBe('');
      for (const col of Object.values(m.slots)) expect(actual.has(m.table + '.' + col), col).toBe(true);
    }
  });

  it('3. requires non-null columns for required slots', async () => {
    const actual = await columns(db);
    for (const [name, m] of classes) {
      for (const slot of definitions[name].required ?? []) {
        expect(actual.get(m.table + '.' + m.slots[slot]), name + '.' + slot).toBe('NO');
      }
    }
  });

  it('4. matches enum checks', () => checkEnums(db));
  it('5. accounts for every database column', () => checkColumns(db));

  it('6. matches all vocabulary entries and their persisted fields', async () => {
    const { rows: codes } = await db.query(
      'select code, name, issuing_body, pattern, is_public, applies_to from public.identifier_schemes',
    );
    for (const { code, name_en, pattern, is_public, applies_to } of schemes.items) {
      expect(codes).toContainEqual({ code, name: name_en, issuing_body: null, pattern, is_public, applies_to });
    }
    const { rows: exchanges } = await db.query('select mic, country, name_en, name_zh, operating_mic, timezone from public.exchanges');
    for (const { code, market, name_en, name_zh } of venues.items) {
      expect(exchanges).toContainEqual({ mic: code, country: market, name_en, name_zh, operating_mic: null, timezone: null });
    }
  });

  it('7. registers exactly the local schemes and constrains the local ticker', async () => {
    const { rows } = await db.query('select * from public.identifier_schemes where not (code=any($1))',
      [schemes.items.map(s => s.code)]);
    expect(rows.map(r => r.code).sort()).toEqual([...map.local_schemes].sort());
    expect(rows).toContainEqual(expect.objectContaining({
      code: 'OSA_TICKER', applies_to: ['Listing'], is_public: false,
      pattern: '^(?:[0-9]{6}\\.(?:SH|SZ|BJ)|[0-9]{5}\\.HK|[A-Z][A-Z0-9.]{0,7})$',
    }));
  });

  it('pins the local serving policy independently of snapshot is_public', async () => {
    const { rows } = await db.query('select code from public.identifier_schemes where served_publicly');
    expect(rows.map(r => r.code).sort()).toEqual([
      'CIK', 'CNINFO_ORG', 'EXCH_LOCAL', 'HKEX_CODE', 'LEI', 'OSA_TICKER', 'USCI',
    ]);
  });

  it('detects an undeclared column', async () => {
    await db.query('alter table public.exchanges add column unregistered text');
    await expect(checkColumns(db)).rejects.toThrow('column inventory');
  });

  it('detects a missing enum value', async () => {
    await db.query("alter table public.indexes drop constraint indexes_index_kind_check, " +
      "add constraint indexes_index_kind_check check (index_kind in ('equity','bond','commodity'))");
    await expect(checkEnums(db)).rejects.toThrow('indexes.index_kind');
  });
});
