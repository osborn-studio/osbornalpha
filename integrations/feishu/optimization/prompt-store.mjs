import {createHash,randomUUID} from 'node:crypto';
import {chmodSync,mkdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {publishedPromptPath,readPromptBaseline,approvedPromptPath,validatePromptCandidate} from '../feishu-prompt.mjs';

export const promptHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function currentPrompt(dataDir) {
  try {
    return validatePromptCandidate(JSON.parse(readFileSync(approvedPromptPath(dataDir),'utf8')));
  } catch (error) {
    if (error.code==='ENOENT') return readPromptBaseline(publishedPromptPath());
    throw error;
  }
}

export function writePrompt(path,value) {
  const temp=path+'.'+randomUUID()+'.tmp';
  try {
    writeFileSync(temp,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
    renameSync(temp,path);
  } finally { rmSync(temp,{force:true}); }
}

// Writers share a lock that SQLite releases on process exit.
export function withPromptLock(dataDir,run) {
  const dir=dirname(approvedPromptPath(dataDir));
  mkdirSync(dir,{recursive:true,mode:0o700});
  chmodSync(dir,0o700);
  const path=join(dir,'lock.sqlite');
  const lock=new DatabaseSync(path);
  try {
    chmodSync(path,0o600);
    try { lock.exec('BEGIN EXCLUSIVE'); }
    catch (error) {
      if (error.errcode===5 || error.errcode===6) throw Error('其他发布进程持有锁，请稍后重试。');
      throw error;
    }
    return run(dir);
  } finally { lock.close(); }
}
