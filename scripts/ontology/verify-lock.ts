import { readFileSync } from 'node:fs';
import { verifyLock } from '../../src/lib/ontology/lock';

const lock = JSON.parse(readFileSync('src/lib/ontology/core.lock.json', 'utf8'));
const issues = verifyLock('src/lib/ontology/core', lock);
for (const issue of issues) console.error(issue);
if (issues.length) process.exitCode = 1;
