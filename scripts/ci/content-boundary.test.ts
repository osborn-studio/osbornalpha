import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {evaluateBoundary, loadTerms, main, readText, scan, termPattern} from './content-boundary';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'zorblat-'));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, {recursive: true, force: true});
});

describe('B1', () => {
  it('loads inline, explicit file and default file in order, ignoring blanks and comments', () => {
    const config = join(root, '.config/osborn');
    mkdirSync(config, {recursive: true});
    writeFileSync(join(config, 'content-boundary-terms.txt'), 'zorblat');
    const file = join(root, 'terms');
    writeFileSync(file, 'quux portal');
    const env = {CONTENT_BOUNDARY_TERMS_FILE: file};
    expect(loadTerms({}, root)).toEqual(['zorblat']);
    expect(loadTerms(env, root)).toEqual(['quux portal']);
    expect(loadTerms({...env, CONTENT_BOUNDARY_TERMS: '  # note\r\n \n zimzo \n#x\nflorbo'}, root)).toEqual(['zimzo', 'florbo']);
    expect(loadTerms({...env, CONTENT_BOUNDARY_TERMS: ''}, root)).toEqual([]);
  });

  it.each(['quux portal', 'quux-portal', 'quux_portal'])('varies separators for %s', term => {
    expect(scan('QuuxPortal QUUX_PORTAL quux-portal quux portal', [termPattern(term)])).toHaveLength(4);
  });
  it('uses ASCII alphanumeric boundaries for single terms', () => {
    expect(scan('zorblats azorblat 3zorblat zorblat2', [termPattern('zorblat')])).toEqual([]);
    expect(scan('ZORBLAT_URL _zorblat (Zorblat) 雾zorblat', [termPattern('zorblat')])).toHaveLength(4);
  });
  it('matches CJK substrings and literal case-insensitive paths', () => {
    expect(scan('x雾绒星y', [termPattern('雾绒星')])).toHaveLength(1);
    expect(scan('z/Quux-Zim.a/b /quux_zim.a /quux-zimXa', [termPattern('/quux-zim.a')])).toHaveLength(1);
  });
});

describe('B2', () => {
  it.each([
    ['local mailbox', 'demo.ts', 'const email = "tester@paperbox.local"'],
    ['translation key', 'panel.tsx', "t('widgets.local')"],
    ['schema identifier', 'widget.schema.json', '"$id": "https://paperbox.local/widgets/v2"'],
    ['tailnet placeholder', 'notes.md', '<machine>.<tailnet>.ts.net'],
  ])('ignores %s', (_, path, text) => {
    expect(scan(text, [], new Set(), path)).toEqual([]);
  });

  it.each([
    ['tailnet-host', 'quux-box.tail0000aa.ts.net'],
    ['private-ipv4', 'HOST=10.47.32.18'],
    ['private-ipv4', 'https://172.27.39.14/path'],
    ['private-ipv4', '192.168.78.23:8443'],
    ['private-ipv4', 'proxy="100.94.37.12"'],
    ['private-ipv4', 'http://100.107.48.35/api'],
    ['internal-hostname', 'https://tester@paperbox.local/path'],
    ['internal-hostname', 'host=paperbox.internal'],
    ['internal-hostname', 'http://paperbox.lan:8080'],
    ['cloud-instance-id', 'instance=i-abcd1234abcd1234a'],
  ])('still reports %s in test files (%#)', (kind, text) => {
    expect(scan(text, [], new Set(), 'config.test.ts').map(hit => hit.kind)).toEqual([kind]);
  });

  it.each([
    ['tailnet-host', 'quux.zorblat.ts.net:90'],
    ['internal-hostname', 'quux.local z.zorblat.INTERNAL https://quux-portal.lan/'],
    ['cloud-instance-id', 'lhins-zor999 lhins-zor999zor999 ins-zorblat3 postgres-zorblat2 i-a0bc12de i-123456789abcdefab'],
    ['private-ipv4', '10.0.0.1 172.16.0.0 172.31.255.255 192.168.1.2 100.64.0.1 100.127.255.255'],
  ])('identifies %s', (kind, text) => {
    expect(scan(text, []).map(hit => hit.kind)).toEqual(text.split(' ').map(() => kind));
  });
  it.each([
    '127.0.0.1 127.255.255.255 localhost ::1 0.0.0.0',
    '192.0.2.1 198.51.100.3 203.0.113.4 example.com example.org example.net',
    'quux.invalid z.test z.example z.local.invalid z.ts.net.example',
    'ins-zorblat3.invalid 10.1.2.3.example.net i-abc12345.quux.test',
    '172.15.1.1 172.32.0.1 100.63.0.1 100.128.1.1 10.256.0.0 192.168.1.300',
    '1.10.0.1.2 10.0.1.2.3 v10.1.2.3 .env.local',
    'lhins-12345 ins-123456789 i-abcdefgz postgres-123',
    "if (z.local==='quux'||z.internal!==q.internal) return f(z.local);",
    'const q = z ? z.local : `${z.local}`;',
    "const a = [[z.internal,'quux']];",
  ])('ignores %s', text => expect(scan(text, [])).toEqual([]));
  it('checks generated and large text for B1 while skipping binary inputs', () => {
    for (const path of ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'q.snap', 'node_modules/q', '.next/q', 'build/q', 'dist/q']) {
      const file = join(root, path);
      mkdirSync(join(file, '..'), {recursive: true});
      writeFileSync(file, 'zorblat');
      expect(readText(path, root)).toBe('zorblat');
      expect(evaluateBoundary({paths: [path], read: () => 'zorblat quux.lan', terms: ['zorblat'],
        baseline: {}, allow: []}).next).toEqual({[path]: {B1: 1}});
    }
    const path = join(root, 'quux');
    writeFileSync(path, 'z\0q');
    expect(readText("quux", root)).toBeUndefined();
    writeFileSync(path, 'q'.repeat(1024 * 1024 + 1));
    expect(readText("quux", root)).toHaveLength(1024 * 1024 + 1);
  });
});

describe('baseline', () => {
  const input = {paths: ['q/z'], read: () => 'zorblat\nquux.lan', terms: ['zorblat'], allow: [], baseline: {}};
  it('redacts identifiers even when they occur in the file name', () => {
    const result = evaluateBoundary({...input, paths: ['zorblat/quux.lan']});
    expect(result.failures).toEqual(['[redacted]/[redacted]:1: B1 term #1', '[redacted]/[redacted]:2: B2 internal-hostname']);
  });
  it('uses exact B2 allowances scoped by glob and requires a reason', () => {
    const entry = {path: 'q/**', value: 'quux.lan', reason: 'invented'};
    const options = {...input, allow: [entry], paths: ['q/z', 'z'], read: () => 'quux.lan aquux.lan'};
    expect(evaluateBoundary(options).next).toEqual({'q/z': {B2: 1}, z: {B2: 2}});
    expect(() => evaluateBoundary({...options, allow: [{...entry, reason: ' '}]})).toThrow();
  });
  it('allows declared literals in the list and the exact target only', () => {
    const list = 'scripts/ci/content-boundary.allow.json';
    const entry = {path: 'q/z', value: 'quux.lan', reason: 'zorblat aquux.lan'};
    const result = evaluateBoundary({...input, allow: [entry], paths: [list, 'q/z', 'q/zz'],
      read: path => path === list ? JSON.stringify([entry]) : entry.value});
    expect(result.next).toEqual({[list]: {B1: 1, B2: 1}, 'q/zz': {B2: 1}});
  });
  it('enforces counts independently in both directions and detects removed paths', () => {
    const baseline = {'q/z': {B1: 1, B2: 1}};
    expect(evaluateBoundary({...input, baseline}).failures).toEqual([]);
    expect(evaluateBoundary({...input, baseline: {'q/z': {B1: 2}}}).failures).toEqual([
      'q/z: lower the B1 baseline with --update-baseline', 'q/z:2: B2 internal-hostname',
    ]);
    expect(evaluateBoundary({...input, baseline, paths: []}).failures[0]).toContain('remove stale');
    expect(evaluateBoundary({...input, baseline, paths: [], update: true}).next).toEqual({});
  });
  it('rejects increases relative to main even when the list is missing', () => {
    const baseline = {'q/z': {B1: 2, B2: 1}};
    const result = evaluateBoundary({...input, terms: [], baseline, base: {'q/z': {B1: 1}}});
    expect(result.failures).toEqual(['q/z: B1 baseline increased since base commit', 'q/z: B2 baseline increased since base commit']);
    expect(evaluateBoundary({...input, terms: [], baseline, base: baseline}).failures).toEqual([]);
  });
  it('preserves B1 on skipped scans, including stale paths', () => {
    const baseline = {'q/z': {B1: 4, B2: 1}, stale: {B1: 3}};
    const result = evaluateBoundary({...input, terms: [], baseline, update: true});
    expect(result.next).toEqual(baseline);
    expect(result.failures).toEqual([]);
  });
});

describe('CLI', () => {
  const baseline = 'scripts/ci/content-boundary.baseline.json';
  const git = vi.fn((command: string, ..._args: string[]) => command === 'ls-files' ? 'q\0' : 'abc1234\0zorblat\n\0def1234\0\nquux.lan\0');
  function run(args: string[], env: Record<string, string | undefined> = {}) {
    return main(args, {CONTENT_BOUNDARY_TERMS: '', ...env}, git, root);
  }
  beforeEach(() => {
    mkdirSync(join(root, 'scripts/ci'), {recursive: true});
    writeFileSync(join(root, baseline), '{}');
    writeFileSync(join(root, 'scripts/ci/content-boundary.allow.json'), '[]');
    writeFileSync(join(root, 'q'), '');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  it('skips an empty list unless required', () => {
    expect(run([])).toBe(0);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('skipped'));
    for (const value of ['1', 'true']) {
      expect(run([], {CONTENT_BOUNDARY_REQUIRE_TERMS: value})).toBe(1);
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining('required'));
    }
  });
  it('protects new paths and raised counts, permits reductions and redacts output', () => {
    const path = join(root, baseline);
    const update = ['--update-baseline'];
    const env = {CONTENT_BOUNDARY_TERMS: 'zimzo\nzorblat'};
    writeFileSync(join(root, 'q'), 'zorblat\nquux.lan');
    expect(run(update, env)).toBe(1);
    expect(readFileSync(path, 'utf8')).toBe('{}');
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('maintainer'));
    expect(console.error).toHaveBeenCalledWith('q:1: B1 term #2');
    expect(console.error).toHaveBeenCalledWith('q:2: B2 internal-hostname');
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/zorblat|quux\.lan/);
    expect(run([...update, '--allow-increase'], env)).toBe(0);
    writeFileSync(join(root, 'q'), 'quux.lan quux.lan');
    expect(run(update)).toBe(1);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({q: {B1: 1, B2: 1}});
    writeFileSync(join(root, 'q'), '');
    expect(run(update)).toBe(0);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({q: {B1: 1}});
  });
  it('never baselines commit or PR hits, even during updates', () => {
    const env = {CONTENT_BOUNDARY_TERMS: 'zorblat', CONTENT_BOUNDARY_COMMIT_RANGE: 'q..z', CONTENT_BOUNDARY_PR_TEXT: 'quux.lan\nzorblat'};
    expect(run(['--update-baseline', '--allow-increase'], env)).toBe(1);
    expect(git).toHaveBeenCalledWith('log', '-z', '--format=%h%x00%B', '--end-of-options', 'q..z', '--');
    expect(vi.mocked(console.error).mock.calls.flat()).toEqual([
      'commit abc1234:1: B1 term #1', 'commit def1234:2: B2 internal-hostname',
      'pull-request-text:1: B2 internal-hostname', 'pull-request-text:2: B1 term #1',
    ]);
    expect(run(['--commit-range', 'z..q'], env)).toBe(1);
    expect(git).toHaveBeenCalledWith('log', '-z', '--format=%h%x00%B', '--end-of-options', 'z..q', '--');
  });
});
