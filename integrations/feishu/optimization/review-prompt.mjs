import {createHash} from 'node:crypto';
import {appendFileSync,closeSync,fchmodSync,openSync,readFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {validatePromptCandidate} from '../feishu-prompt.mjs';
import {currentPrompt,promptHash,withPromptLock,writePrompt} from './prompt-store.mjs';

function show(current,{createdAt,summary,sha256,candidate}) {
  console.log(createdAt,summary);
  console.log('SHA-256',sha256);
  for (const key of ['extraction','chat']) {
    if (current[key]===candidate[key]) continue;
    console.log('@@ '+key+' @@');
    for (const line of current[key].split('\n')) console.log('- '+line);
    for (const line of candidate[key].split('\n')) console.log('+ '+line);
  }
}

function main() {
  const {values,positionals}=parseArgs({options:{'data-dir':{type:'string'}},allowPositionals:true});
  const [action,prefix]=positionals;
  if (!['show','approve','reject','revert'].includes(action) || positionals.length>(action==='approve'?2:1)) {
    throw Error('用法：review-prompt.mjs show | approve <SHA-256 前缀> | reject | revert [--data-dir 目录]');
  }
  const dataDir=values['data-dir'];
  withPromptLock(dataDir,dir=>{
    const approved=join(dir,'approved.json'),pending=join(dir,'pending.json');
    const history=join(dir,'history.jsonl');
    const path=action==='revert'?approved:pending;
    const bytes=readFileSync(path);
    let candidate,sha256;
    if (action==='revert') {
      try { sha256=promptHash(validatePromptCandidate(JSON.parse(bytes))); }
      catch { sha256=createHash('sha256').update(bytes).digest('hex'); }
    } else {
      const record=JSON.parse(bytes);
      candidate=validatePromptCandidate(record.candidate);
      sha256=promptHash(candidate);
      if (sha256!==record.sha256) throw Error('候选内容与 SHA-256 不符。');
      if (action==='show') return show(currentPrompt(dataDir),record);
      if (action==='approve' && (!/^[a-f0-9]{8,64}$/iu.test(prefix??'') || !sha256.startsWith(prefix.toLowerCase()))) {
        throw Error('请核对候选 SHA-256，至少输入前 8 位十六进制字符。');
      }
    }
    const fd=openSync(history,'a',0o600);
    try {
      fchmodSync(fd,0o600);
      if (action==='approve') writePrompt(approved,candidate);
      unlinkSync(path);
      appendFileSync(fd,JSON.stringify({time:new Date().toISOString(),action,sha256})+'\n');
    } finally { closeSync(fd); }
    console.log(action,sha256);
  });
}

try { main(); }
catch (error) { console.error(error.message); process.exitCode=1; }
