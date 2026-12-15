import {readFileSync, readdirSync} from 'node:fs';
import {expect, it} from 'vitest';
import {SOURCE_CATALOG} from './catalog';

it('seeds every source and alias exactly once with the catalog audience', () => {
  const directory = 'supabase/migrations';
  const files = readdirSync(directory).filter(file => file.endsWith('_source_audience.sql')).sort();
  expect(files.length).toBeGreaterThan(0);
  // The baseline is followed by additive publisher migrations.
  const rows = [...files.slice(-1), ...readdirSync(directory).filter(f=>f.endsWith('_macro_official_us.sql'))].flatMap(file=>{
    const sql=readFileSync(directory+'/'+file,'utf8');
    const seed=sql.match(/insert into public\.source_audience\s*\(source,\s*audience\) values([\s\S]+?)on conflict/i)?.[1];
    expect(seed).toBeDefined();
    return Array.from(seed!.matchAll(/\('([^']+)',\s*'([^']+)'\)/g), m => [m[1], m[2]]);
  });
  const expected = SOURCE_CATALOG.flatMap(s => [s.id, ...s.aliases].map(name => [name, s.audience]));
  expect(rows.sort()).toEqual(expected.sort());
  expect(new Set(rows.map(([name]) => name)).size).toBe(rows.length);
});

it('keeps service tables private and computes audience sets outside row predicates',()=>{
  const sql=readFileSync('supabase/migrations/20261222090000_source_audience.sql','utf8');
  expect(sql).not.toMatch(/(?:grant select .*|create policy .*)on public\.(company_fact_evidence|issuer_events) /i);
  expect(sql).toContain('(select public.allowed_sources())');
  expect(sql).not.toContain('public.may_serve_inputs(');
});
