import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../../', import.meta.url));
const git = (...args) => execFileSync('git', args, {cwd:root});

// Changes to an example require reviewing the synthetic content and its SHA-256 together.
const examples = new Map([
  ['integrations/feishu/active-prompt.example.json', 'e6bf76db5dc37ea64a2da5ba6ec7b1817d3ab88ffb0022cb690da8c9be07aedb'],
  ['integrations/feishu/optimization/cases.example.json', '367e7f36d4fb2682ed6a62eb91c452a1d38d8e796771d89a0544724d2d1ff9c5'],
  ['integrations/feishu/optimization/chat-acceptance.example.json', 'e763d32fe8cb055900054e26922fd8dfc0525b46e08a6ad4adf5066e3c774edc'],
  ['integrations/feishu/optimization/extraction-cases/acceptance.example.json', '85516d02615c05b845fb7ea74267173ace8f3692da8d436b523f942753b03df6'],
  ['integrations/feishu/optimization/extraction-cases/business-fixtures.example.json', '1e7d940acdf4f063c576f9f6b541cf5db930d9c1c7bdd412c032344da57ffb14'],
  ['integrations/feishu/optimization/extraction-cases/development.example.json', 'f8218a48ef65df12af3ffe59c45c07a80c8cd763cdffa83f13789c6a7dae92e5'],
  ['integrations/feishu/optimization/seed.example.json', 'e6bf76db5dc37ea64a2da5ba6ec7b1817d3ab88ffb0022cb690da8c9be07aedb'],
  ['integrations/feishu/xlsx-report/fixtures/example.json', '770810e8a60c1fd25f62e114a57692060c9819a7ad25efee2cca3dd36d1bc897'],
  ['integrations/feishu/xlsx-report/nav.env.example', '9d2ae6f61d757ccd2e14fe31c72520262ac29403faad038914f7caba91e3321a'],
]);

test('the Git index contains no Feishu runtime data or unreviewed datasets', () => {
  const paths = git('ls-files', '-z').toString().split('\0');
  const forbidden = paths.filter(path => {
    if (examples.has(path)) return false;
    if (/(?:^|\/)(?:active-prompt\.json(?:\..*)?|feishu-bindings\.json|feishu-app\.env)$/i.test(path)) return true;
    if (/^build\/(?:feishu(?:-optimization)?|reports)(?:\/|$)/i.test(path)) return true;
    return /^(?:integrations\/feishu|optimization)\//i.test(path) &&
      /\.(?:jsonl?|ndjson|csv|tsv|xlsx?|xlsm|sqlite(?:-wal|-shm)?|db|env(?:\.example)?|parquet)(?:\..*)?$/i.test(path);
  });
  assert.deepEqual(forbidden, []);
  for (const [path, digest] of examples) {
    // Read the staged blob. Never log fixture contents, even on a failing PR.
    assert.equal(createHash('sha256').update(git('show', ':' + path)).digest('hex'), digest, path);
  }
});
