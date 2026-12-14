import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

const readme = `# 判断记录存证 / Judgment ledger anchors

digests.jsonl 每行一个 UTC 日的 JSON 摘要，按日期升序追加。
Each line of digests.jsonl is one UTC day's JSON digest, appended in date order.

ledger-digest/1 使用换行连接以下字段后计算 SHA-256，首日的上一摘要为 64 个零。
ledger-digest/1 hashes these newline-separated fields with SHA-256, starting with 64 zeros for prev_digest.

    algorithm_version
    day
    prev_digest
    leaves_sha256

在默认分支的项目目录运行核对命令，将路径替换为下载的文件路径。
Run this check from the default branch checkout with the downloaded file path.

    npx tsx scripts/judgments/verify-ledger.ts --anchor /path/to/digests.jsonl
`;

function ordered({ day, seq, n_judgments, n_settlements, leaves_sha256, prev_digest, digest, algorithm_version }) {
  return { day, seq, n_judgments, n_settlements, leaves_sha256, prev_digest, digest, algorithm_version };
}

function validate(row, previous) {
  const { day, seq, n_judgments, n_settlements, leaves_sha256, prev_digest, digest, algorithm_version } = row;
  const expected = createHash('sha256').update([algorithm_version, day, prev_digest, leaves_sha256].join('\n')).digest('hex');
  if (algorithm_version !== 'ledger-digest/1' || !/^\d{4}-\d\d-\d\d$/.test(day) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      (previous && Date.parse(day) - Date.parse(previous.day) !== 86400000) ||
      seq !== (previous?.seq ?? 0) + 1 || prev_digest !== (previous?.digest ?? '0'.repeat(64)) ||
      ![n_judgments, n_settlements].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !/^[a-f0-9]{64}$/.test(leaves_sha256) || digest !== expected) {
    throw new Error('Invalid chain');
  }
}

async function main() {
  const { values: { base, file } } = parseArgs({ options: { base: { type: 'string' }, file: { type: 'string' } } });
  if (!base || !file) throw new Error('Missing arguments');
  const api = new URL('/api/track-record/digests', base);
  const original = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const known = new Map();
  let tail;
  for (const line of original.split(/\r?\n/).filter(Boolean)) {
    const row = ordered(JSON.parse(line));
    validate(row, tail);
    known.set(row.day, JSON.stringify(row));
    tail = row;
  }

  const pending = [];
  for (;;) {
    const after = tail?.day;
    if (after) api.searchParams.set('after', after);
    let body;
    try {
      const response = await fetch(api, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error('Unavailable');
      body = await response.text();
    } catch {
      console.log('已跳过，接口不可用 / skipped: API unavailable');
      return;
    }
    const { digests } = JSON.parse(body);
    if (!Array.isArray(digests)) throw new Error('Invalid list');
    for (const item of digests) {
      const row = ordered(item);
      const line = JSON.stringify(row);
      if (known.has(row.day)) {
        if (known.get(row.day) !== line) throw new Error('Conflicting digest');
        continue;
      }
      validate(row, tail);
      known.set(row.day, line);
      pending.push(line);
      tail = row;
    }
    if (digests.length < 400) break;
    if (tail?.day === after) throw new Error('Stalled cursor');
  }

  if (!pending.length) return;
  if (!original) writeFileSync(join(dirname(file), 'README.md'), readme, { flag: 'wx' });
  const separator = original && !original.endsWith('\n') ? '\n' : '';
  appendFileSync(file, separator + pending.join('\n') + '\n');
  console.log('已追加 / Appended:', pending.length);
}

main().catch(() => {
  console.error('存证失败，请检查参数、摘要链和文件 / Anchor failed. Check arguments, digest chain and files.');
  process.exitCode = 1;
});
