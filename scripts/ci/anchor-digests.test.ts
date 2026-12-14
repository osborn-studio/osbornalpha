import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { GENESIS_PREV, dayDigest } from '../../src/lib/judgments/track-record/ledger';
import type { DayDigest } from '../../src/lib/judgments/track-record/types';

const days: DayDigest[] = [];
for (let n = 1; n <= 5; n++) {
  days.push(dayDigest('2028-03-0' + n, n, days.at(-1)?.digest ?? GENESIS_PREV, []));
}
const lines = (rows: DayDigest[]) => rows.map(row => JSON.stringify(row) + '\n').join('');
let root: string, file: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'anchor-'));
  file = join(root, 'digests.jsonl');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function run(digests: DayDigest[], status = 200, after?: string) {
  const body = JSON.stringify({ digests });
  const expected = '/api/track-record/digests' + (after ? '?after=' + after : '');
  const server = createServer((req, res) => {
    if (!status) return req.socket.destroy();
    res.writeHead(req.url === expected ? status : 400).end(body);
  });
  const args: string[] = [];
  let base = 'http://127.0.0.1';
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject).listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (address && typeof address !== 'string') base += ':' + address.port;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error;
    // Restricted runners cannot bind loopback. Keep running the real CLI and filesystem checks.
    const mock = `globalThis.fetch = async url => {
      if (!${status}) throw new TypeError('offline');
      return new Response(${JSON.stringify(body)}, {status: String(url) === '${base + expected}' ? ${status} : 400});
    }`;
    args.push('--import', 'data:text/javascript,' + encodeURIComponent(mock));
  }
  try {
    const result = await promisify(execFile)(process.execPath, [
      ...args, 'scripts/judgments/anchor-digests.mjs', '--base', base, '--file', file,
    ]).catch(error => error);
    expect(result.stderr).not.toContain('MODULE_NOT_FOUND');
    return { code: result.code ?? 0, stdout: result.stdout };
  } finally {
    server.close();
  }
}

it('writes ordered JSONL and bilingual verification instructions on bootstrap', async () => {
  writeFileSync(file, '');
  expect((await run(days)).code).toBe(0);
  expect(readFileSync(file, 'utf8')).toBe(lines(days));
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  for (const word of ['核对', 'ledger-digest/1', 'verify-ledger.ts', '--anchor']) expect(readme).toContain(word);
});

it('requests only the two days after the existing three', async () => {
  writeFileSync(file, lines(days.slice(0, 3)));
  expect((await run(days.slice(3), 200, days[2].day)).code).toBe(0);
  expect(readFileSync(file, 'utf8')).toBe(lines(days));
});

it.each([
  ['conflicting replay', [{ ...days[1], n_judgments: 1 }, ...days.slice(3)]],
  ['broken link', [days[3], dayDigest(days[4].day, 5, GENESIS_PREV, [])]],
] as const)('rejects %s without writing a prefix', async (_, rows) => {
  const before = lines(days.slice(0, 3));
  writeFileSync(file, before);
  expect((await run([...rows], 200, days[2].day)).code).toBe(1);
  expect(readFileSync(file, 'utf8')).toBe(before);
});

it.each([404, 503, 0])('skips unavailable API (%i) without changing any files', async status => {
  expect(await run([], status)).toMatchObject({ code: 0, stdout: expect.stringContaining('skipped') });
  expect(readdirSync(root)).toEqual([]);
  writeFileSync(file, lines(days));
  expect(await run([], status, days[4].day)).toMatchObject({ code: 0, stdout: expect.stringContaining('skipped') });
  expect(readFileSync(file, 'utf8')).toBe(lines(days));
  expect(readdirSync(root)).toEqual(['digests.jsonl']);
});

it('limits the workflow and exits before committing an unchanged index', () => {
  const yaml = readFileSync('.github/workflows/ledger-anchor.yml', 'utf8');
  for (const part of ['schedule:', "cron: '0 2 * * *'", 'workflow_dispatch:', 'contents: write',
    "github.repository == 'osborn-studio/osbornalpha'", 'node-version-file: package.json',
    'anchor-digests.mjs --base https://www.osbornalpha.com', 'github-actions[bot]', 'ledger-digests']) {
    expect(yaml).toContain(part);
  }
  expect(yaml).toMatch(/git add [^\n]*digests\.jsonl\s+if git diff --cached --quiet; then\s+exit 0\s+fi[\s\S]*git commit[\s\S]*git push/);
  expect(yaml).not.toMatch(/secrets\.|npm (ci|install)|continue-on-error/);
});
