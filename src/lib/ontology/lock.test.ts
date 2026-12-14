import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeLock, verifyLock, type OntologyLock } from './lock';

describe('ontology snapshot lock', () => {
  let root: string;
  let lock: OntologyLock;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'ontology-'));
    mkdirSync(join(root, 'docs'));
    writeFileSync(join(root, 'docs/common.md'), 'abc');
    writeFileSync(join(root, 'VERSION.json'), JSON.stringify({
      model_version: '0.1.0', git_commit: 'abc123', fibo_release: 'master_2026Q3',
    }));
    lock = computeLock(root);
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('accepts an unchanged snapshot', () => {
    expect(lock).toMatchObject({
      format: 1, model_version: '0.1.0', source_commit: 'abc123', fibo_release: 'master_2026Q3',
      files: [
        { path: 'VERSION.json' },
        { path: 'docs/common.md', sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' },
      ],
    });
    expect(verifyLock(root, lock)).toEqual([]);
  });

  it('reports a hash mismatch for a one-byte change', () => {
    writeFileSync(join(root, 'docs/common.md'), 'abd');
    expect(verifyLock(root, lock)).toEqual(['sha256 mismatch: docs/common.md']);
  });

  it('reports an unregistered file', () => {
    writeFileSync(join(root, 'extra.txt'), '');
    expect(verifyLock(root, lock)).toEqual(['unexpected file: extra.txt']);
  });

  it('reports a missing registered file', () => {
    rmSync(join(root, 'docs/common.md'));
    expect(verifyLock(root, lock)).toEqual(['missing file: docs/common.md']);
  });
});

it('matches the vendored snapshot against core.lock.json', () => {
  const lock = JSON.parse(readFileSync(join(__dirname, 'core.lock.json'), 'utf8'));
  expect(verifyLock(join(__dirname, 'core'), lock)).toEqual([]);
});
