// Run with node --import tsx scripts/ontology/gen-vocab-sql.ts.
// The scheme model has one display name. Use the English label and leave
// issuing_body unknown. MIC market codes supply the exchange country.
import schemes from '../../src/lib/ontology/core/vocab/identifier_scheme.json';
import venues from '../../src/lib/ontology/core/vocab/mic.json';

function literal(value: string | null): string {
  return value === null ? 'null' : "'" + value.replaceAll("'", "''") + "'";
}

const schemeRows = schemes.items.map(({ code, name_en, pattern, is_public, applies_to }) =>
  `  (${literal(code)}, ${literal(name_en)}, null, ${literal(pattern)}, ${is_public}, array[${applies_to.map(literal).join(', ')}]::text[])`);
const exchangeRows = venues.items.map(({ code, market, name_zh, name_en }) =>
  `  (${[code, market, name_zh, name_en].map(literal).join(', ')})`);

console.log(`insert into public.identifier_schemes (code, name, issuing_body, pattern, is_public, applies_to) values
${schemeRows.join(',\n')}
on conflict (code) do nothing;

insert into public.exchanges (mic, country, name_zh, name_en) values
${exchangeRows.join(',\n')}
on conflict (mic) do nothing;`);
