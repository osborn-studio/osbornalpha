import { afterEach, expect, it, vi } from 'vitest';
import { entityMasterReadMode } from './read-mode';

afterEach(() => { vi.unstubAllEnvs(); });
it.each([undefined, '', 'legacy', 'Ontology', 'other', 'ontology'])('read mode %s', value => {
  vi.stubEnv('ENTITY_MASTER_READ', value);
  expect(entityMasterReadMode()).toBe(value === 'ontology' ? 'ontology' : 'legacy');
});
