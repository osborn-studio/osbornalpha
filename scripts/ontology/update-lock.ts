import { writeFileSync } from 'node:fs';
import { computeLock } from '../../src/lib/ontology/lock';

const lock = computeLock('src/lib/ontology/core');
writeFileSync('src/lib/ontology/core.lock.json', `${JSON.stringify(lock, null, 2)}\n`);
