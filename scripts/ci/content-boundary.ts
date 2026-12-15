import {execFileSync} from 'node:child_process';
import {existsSync, lstatSync, readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, matchesGlob, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isUtf8} from 'node:buffer';
import {parseArgs} from 'node:util';

type Rule = 'B1' | 'B2';
type Counts = Partial<Record<Rule, number>>;
type Baseline = Record<string, Counts>;
type Allowance = {path: string; value: string; reason: string};
type Hit = {rule: Rule; line: number; kind: string};
type Source = {path: string; text: string};
const baselinePath = 'scripts/ci/content-boundary.baseline.json';
const allowPath = 'scripts/ci/content-boundary.allow.json';

export function loadTerms(env: Record<string, string | undefined>, home = homedir()) {
  let raw = env.CONTENT_BOUNDARY_TERMS;
  if (raw === undefined) {
    const path = env.CONTENT_BOUNDARY_TERMS_FILE || join(home, '.config/osborn/content-boundary-terms.txt');
    if (existsSync(path)) raw = readFileSync(path, 'utf8');
  }
  return (raw ?? '').split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#'));
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function termPattern(term: string) {
  if (term.startsWith('/')) return new RegExp(escapeRegex(term), 'gi');
  const parts = term.split(/[ _-]+/);
  const source = parts.map(escapeRegex).join('[ _-]?');
  if (parts.length > 1 || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(term)) {
    return new RegExp(source, 'gi');
  }
  return new RegExp(`(?<![a-z0-9])${source}(?![a-z0-9])`, 'gi');
}

const networks = {
  'tailnet-host': /(?<![\w.-])(?:[a-z0-9][a-z0-9-]{0,62}\.)+ts\.net(?![\w-]|\.[\w-])/gi,
  'internal-hostname': /(?<![\w.-])(?:[a-z0-9][a-z0-9-]{0,62}\.)+(?:local|internal|lan)(?![\w-]|\.[\w-])/gi,
  'private-ipv4': /(?<![a-z0-9]|\d\.)(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.\d{1,3}){2}(?![a-z0-9]|\.\d)/gi,
  'cloud-instance-id': /(?<![a-z0-9-])(?:lhins-[a-z0-9]{6,12}|(?:ins|postgres)-[a-z0-9]{8}|i-(?:[a-f0-9]{17}|[a-f0-9]{8}))(?![a-z0-9-])/gi,
};

// Source code and quoted diffs often compare or interpolate a property named "local".
function propertyAccess(line: string, index: number, value: string) {
  if (!/^[a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)*$/.test(value)) return false;
  const before = line.slice(0, index);
  const after = line.slice(index + value.length);
  if (/(?:\$\{|===|!==)\s*$/.test(before) || /^\s*(?:===|!==|&&|\|\||\?['"])/.test(after)) return true;
  if (/\[\s*$/.test(before) && /^\s*,\s*['"]/.test(after)) return true;
  return /(?:\w\(|[,?&|{]|\w:)\s*$/.test(before) && /^\s*(?:\)|,|\}|:[^0-9/])/.test(after) &&
    /(?:=>|[=;]|\b(?:const|return)\b)/.test(line);
}

function nonHostContext(line: string, index: number, value: string, path: string) {
  const before = line.slice(0, index);
  const after = line.slice(index + value.length);
  // Local mailbox domains follow an email user name. Preserve URL userinfo and ports.
  if (value.endsWith('.local') && /(?:^|[\s"'`<])[\w.+-]+@$/.test(before) && !/^[:/]/.test(after)) return true;
  // Translation calls take dotted message keys.
  if (/\bt\(\s*['"]$/.test(before) && /^['"]\s*[,)]/.test(after)) return true;
  // A schema's local $id URI names the schema without fetching it.
  return path.endsWith('.schema.json') && /"\$id"\s*:\s*"https?:\/\/$/.test(before) &&
    value.endsWith('.local') && /^\/[^"]+"/.test(after);
}

export function scan(text: string, terms: RegExp[], allowed = new Set<string>(), path = '', network = true) {
  const hits: Hit[] = [];
  const patterns = network ? Object.entries(networks) : [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    for (const [i, term] of terms.entries()) {
      for (const _match of line.matchAll(term)) hits.push({rule: 'B1', line: index + 1, kind: `term #${i + 1}`});
    }
    for (const [kind, pattern] of patterns) {
      for (const match of line.matchAll(pattern)) {
        const value = match[0];
        if (kind === 'internal-hostname' &&
            (propertyAccess(line, match.index, value) || nonHostContext(line, match.index, value, path))) continue;
        if (allowed.has(value)) continue;
        if ((kind === 'private-ipv4' || kind === 'cloud-instance-id') &&
            /^(?:\.[a-z0-9-]+)*\.(?:invalid|test|example|example\.(?:com|org|net))(?![\w.-])/i.test(line.slice(match.index + value.length))) continue;
        if (kind === 'private-ipv4' && value.split('.').some(part => Number(part) > 255)) continue;
        hits.push({rule: 'B2', line: index + 1, kind});
      }
    }
  }
  return hits;
}

function skipNetworkScan(path: string) {
  return path === baselinePath || path === 'scripts/ci/content-boundary.test.ts' ||
      /(^|\/)(node_modules|\.next|build|dist)\//.test(path) ||
      /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.ya?ml|bun\.lockb|.*\.lockfile|.*\.lock\.json|.*\.lock|.*\.snap)$/.test(path);
}

export function readText(path: string, root = '.') {
  const file = join(root, path);
  const stat = lstatSync(file, {throwIfNoEntry: false});
  if (!stat?.isFile()) return;
  const data = readFileSync(file);
  if (!data.includes(0) && isUtf8(data)) return data.toString();
}

type Options = {
  paths: string[];
  read: (path: string) => string | undefined;
  terms: string[];
  required?: boolean;
  baseline: Baseline;
  base?: Baseline;
  allow: Allowance[];
  messages?: Source[];
  update?: boolean;
  increase?: boolean;
};

export function evaluateBoundary(options: Options) {
  const {paths, read, baseline, allow, update, increase} = options;
  const terms = options.terms.map(termPattern);
  const failures: string[] = [];
  const notices: string[] = [];
  if (!terms.length) {
    if (options.required) failures.push('B1 term list is required.');
    else notices.push('B1 term scan skipped (no term list available).');
  }
  if (!Array.isArray(allow) || allow.some(entry => !entry.path?.trim() || !entry.value?.trim() || !entry.reason?.trim())) {
    throw new Error('Invalid boundary allow list');
  }
  if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline) ||
      Object.values(baseline).some(counts => !counts || !Object.keys(counts).length ||
        Object.entries(counts).some(([rule, count]) => !['B1', 'B2'].includes(rule) || !Number.isSafeInteger(count) || count <= 0))) {
    throw new Error('Invalid boundary baseline');
  }
  const next: Baseline = Object.create(null);
  const tracked = new Set(paths);
  function displayPath(path: string) {
    for (const term of terms) path = path.replace(term, '[redacted]');
    for (const pattern of Object.values(networks)) path = path.replace(pattern, '[redacted]');
    return path.replaceAll('\n', '\\n').replaceAll('\r', '\\r');
  }
  const report = (path: string, hit: Hit) => failures.push(`${displayPath(path)}:${hit.line}: ${hit.rule} ${hit.kind}`);
  for (const path of [...new Set([...paths, ...Object.keys(baseline)])].sort()) {
    const previous = Object.hasOwn(baseline, path) ? baseline[path] : {};
    if (options.base) {
      const original = Object.hasOwn(options.base, path) ? options.base[path] : {};
      for (const rule of ['B1', 'B2'] as const) {
        if ((previous[rule] ?? 0) > (original[rule] ?? 0)) {
          failures.push(`${displayPath(path)}: ${rule} baseline increased since base commit`);
        }
      }
    }
    const counts: Counts = {};
    if (!terms.length && previous.B1) counts.B1 = previous.B1;
    if (!tracked.has(path)) {
      if (!update && (terms.length || previous.B2)) failures.push(`${displayPath(path)}: remove stale baseline path (--update-baseline)`);
    } else {
      // The allow list declares every literal. Keep scanning it for B1 and undeclared B2 values.
      const scoped = path === allowPath ? allow : allow.filter(entry => matchesGlob(path, entry.path));
      const allowed = new Set(scoped.map(entry => entry.value));
      const hits = scan(read(path) ?? '', terms, allowed, path, !skipNetworkScan(path));
      for (const rule of ['B1', 'B2'] as const) {
        if (rule === 'B1' && !terms.length) continue;
        const actual = hits.filter(hit => hit.rule === rule);
        const limit = previous[rule] ?? 0;
        if (actual.length) counts[rule] = actual.length;
        if (actual.length > limit && !(update && increase)) {
          for (const hit of actual) report(path, hit);
          if (update) failures.push(`${displayPath(path)}: raising ${rule} requires a maintainer to use --allow-increase`);
        } else if (actual.length < limit && !update) {
          failures.push(`${displayPath(path)}: lower the ${rule} baseline with --update-baseline`);
        }
      }
    }
    if (counts.B1 || counts.B2) next[path] = counts;
  }
  for (const {path, text} of options.messages ?? []) {
    for (const hit of scan(text, terms)) report(path, hit);
  }
  return {notices, failures, next};
}

function git(...args: string[]) {
  return execFileSync('git', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']});
}

export function commitMessages(log: string): Source[] {
  const fields = log.split('\0');
  const messages: Source[] = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    messages.push({path: `commit ${fields[i]}`, text: fields[i + 1]});
  }
  return messages;
}

export function main(args = process.argv.slice(2), env: Record<string, string | undefined> = process.env, runGit = git, root = '.') {
  try {
    const {values} = parseArgs({args, options: {
      'commit-range': {type: 'string'},
      'update-baseline': {type: 'boolean'},
      'allow-increase': {type: 'boolean'},
    }});
    const range = values['commit-range'] ?? env.CONTENT_BOUNDARY_COMMIT_RANGE;
    const messages = range ? commitMessages(runGit('log', '-z', '--format=%h%x00%B', '--end-of-options', range, '--')) : [];
    if (env.CONTENT_BOUNDARY_PR_TEXT) messages.push({path: 'pull-request-text', text: env.CONTENT_BOUNDARY_PR_TEXT});
    const update = values['update-baseline'];
    // The initial rollout has no baseline on main. Once present, enforce it even without B1 secrets.
    const ref = env.CONTENT_BOUNDARY_BASE;
    const base = ref && runGit('ls-tree', '--name-only', ref, '--', baselinePath).trim()
      ? JSON.parse(runGit('show', `${ref}:${baselinePath}`)) : undefined;
    const result = evaluateBoundary({
      base,
      paths: runGit('ls-files', '-z').split('\0').filter(Boolean),
      read: path => readText(path, root),
      terms: loadTerms(env),
      required: /^(1|true)$/i.test(env.CONTENT_BOUNDARY_REQUIRE_TERMS ?? ''),
      baseline: JSON.parse(readFileSync(join(root, baselinePath), 'utf8')),
      allow: JSON.parse(readFileSync(join(root, allowPath), 'utf8')),
      messages, update, increase: values['allow-increase'],
    });
    for (const notice of result.notices) console.log(notice);
    for (const failure of result.failures) console.error(failure);
    if (result.failures.length) return 1;
    if (update) writeFileSync(join(root, baselinePath), JSON.stringify(result.next, null, 2) + '\n');
    return 0;
  } catch {
    // Parser and subprocess errors may contain confidential input.
    console.error('Content boundary failed. Check arguments, git history and configuration files.');
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
