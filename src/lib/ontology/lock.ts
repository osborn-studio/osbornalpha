import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

export type OntologyLock = {
  format: 1;
  model_version: string;
  source_commit: string;
  fibo_release: string;
  files: { path: string; sha256: string }[];
};

function snapshotFiles(root: string) {
  const paths: string[] = [];
  function visit(dir: string) {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) paths.push(path.split(sep).join('/'));
      else throw new Error(`unsupported snapshot entry: ${path}`);
    }
  }
  visit('');
  return paths.sort().map(path => ({
    path,
    sha256: createHash('sha256').update(readFileSync(join(root, path))).digest('hex'),
  }));
}

function metadata(root: string): Omit<OntologyLock, 'files'> {
  const version = JSON.parse(readFileSync(join(root, 'VERSION.json'), 'utf8'));
  for (const key of ['model_version', 'git_commit', 'fibo_release']) {
    if (typeof version?.[key] !== 'string' || !version[key]) {
      throw new Error(`invalid VERSION.json field: ${key}`);
    }
  }
  return {
    format: 1,
    model_version: version.model_version,
    source_commit: version.git_commit,
    fibo_release: version.fibo_release,
  };
}

export function computeLock(root: string): OntologyLock {
  const files = snapshotFiles(root);
  return { ...metadata(root), files };
}

export function verifyLock(root: string, lock: OntologyLock): string[] {
  const issues: string[] = [];
  try {
    const remaining = new Map(snapshotFiles(root).map(file => [file.path, file.sha256]));
    for (const { path, sha256 } of lock.files) {
      if (!remaining.has(path)) issues.push(`missing file: ${path}`);
      else if (remaining.get(path) !== sha256) issues.push(`sha256 mismatch: ${path}`);
      remaining.delete(path);
    }
    for (const path of remaining.keys()) issues.push(`unexpected file: ${path}`);

    if (issues.length === 0) {
      const actual = metadata(root);
      for (const key of ['format', 'model_version', 'source_commit', 'fibo_release'] as const) {
        if (actual[key] !== lock[key]) issues.push(`metadata mismatch: ${key}`);
      }
    }
  } catch (error) {
    issues.push(error instanceof Error ? error.message : String(error));
  }
  return issues;
}
