import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {activePrompt,createPublishedPromptReader} from '../feishu-prompt.mjs';

const cli=fileURLToPath(new URL('./review-prompt.mjs',import.meta.url));
const candidate={chat:'新版\n逐条回复',extraction:'提取'};
const sha256=createHash('sha256').update(JSON.stringify(candidate)).digest('hex');

function setup(t){
  const root=mkdtempSync(join(tmpdir(),'feishu-review-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir=join(root,'prompt');
  mkdirSync(dir);
  const pending=join(dir,'pending.json'),approved=join(dir,'approved.json'),history=join(dir,'history.jsonl');
  const propose=(value=candidate)=>writeFileSync(pending,JSON.stringify({
    createdAt:'2026-01-01T00:00:00Z',summary:'聊天均分提升',sha256,candidate:value,
  }));
  propose();
  const run=(...args)=>spawnSync(process.execPath,[cli,...args,'--data-dir',root],{encoding:'utf8'});
  const success=(...args)=>{
    const result=run(...args);
    assert.equal(result.status,0,result.stderr);
    return result.stdout;
  };
  return {pending,approved,history,propose,run,success};
}

test('show compares with the approved text and prints the candidate identity',t=>{
  const h=setup(t);
  writeFileSync(h.approved,JSON.stringify({...candidate,chat:'旧版'}));
  const output=h.success('show');
  for(const part of [sha256,'2026-01-01','聊天均分提升','- 旧版','+ 新版','+ 逐条回复'])assert.ok(output.includes(part));
  assert.ok(!output.includes('提取'));
  assert.ok(existsSync(h.pending));
});

test('approval requires a matching hex prefix and verifies the content again',t=>{
  const h=setup(t);
  for(const args of [[],[sha256.slice(0,7)],['00000000'],['not-a-hash']]){
    const result=h.run('approve',...args);
    assert.equal(result.status,1);
    assert.match(result.stderr,/SHA-256/u);
  }
  h.propose({...candidate,chat:'内容变了'});
  assert.match(h.run('approve',sha256).stderr,/SHA-256/u);
  assert.ok(existsSync(h.pending));
  assert.ok(!existsSync(h.approved)&&!existsSync(h.history));
});

test('approve installs only the reviewed prompt and records a private history entry',t=>{
  const h=setup(t);
  h.success('approve',sha256.slice(0,8));
  assert.deepEqual(JSON.parse(readFileSync(h.approved,'utf8')),candidate);
  assert.ok(!existsSync(h.pending));
  const entry=JSON.parse(readFileSync(h.history,'utf8'));
  assert.equal(entry.action,'approve');
  assert.equal(entry.sha256,sha256);
  assert.ok(Date.parse(entry.time));
  for(const path of [h.approved,h.history])assert.equal(statSync(path).mode & 0o777,0o600);
});

test('reject preserves approval and revert restores the baseline without discarding pending work',t=>{
  const h=setup(t);
  const read=createPublishedPromptReader(h.approved);
  h.success('approve',sha256);
  assert.deepEqual(read(),candidate);
  h.propose();
  h.success('reject');
  assert.ok(!existsSync(h.pending));
  assert.deepEqual(read(),candidate);
  h.propose();
  h.success('revert');
  assert.deepEqual(read(),activePrompt);
  assert.ok(existsSync(h.pending));
  const entries=readFileSync(h.history,'utf8').trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(entries.map(e=>e.action),['approve','reject','revert']);
  assert.ok(entries.every(e=>e.sha256===sha256));
});

test('an unavailable history file blocks approval before changing either prompt',t=>{
  const h=setup(t);
  mkdirSync(h.history);
  assert.equal(h.run('approve',sha256).status,1);
  assert.ok(existsSync(h.pending));
  assert.ok(!existsSync(h.approved));
});

test('revert can remove a damaged approval and records the digest of its bytes',t=>{
  const h=setup(t);
  writeFileSync(h.approved,'{');
  h.success('revert');
  assert.ok(!existsSync(h.approved));
  assert.equal(JSON.parse(readFileSync(h.history,'utf8')).sha256,createHash('sha256').update('{').digest('hex'));
});
