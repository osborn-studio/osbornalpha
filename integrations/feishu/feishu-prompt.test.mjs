import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {activePrompt,createPublishedPromptReader} from './feishu-prompt.mjs';
import {createFeishuLlmExtractor,createFeishuChatResponder} from './feishu-llm.mjs';

test('both running formal model adapters pick up the next published supplement and tolerate a partial file',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'feishu-hot-reload-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const path=join(directory,'active.json');
  const readPrompt=createPublishedPromptReader(path);
  const env={FEISHU_LLM_BASE_URL:'http://127.0.0.1:11434/v1',FEISHU_LLM_MODEL:'fixture'};
  const instructions=[];
  const fetchImpl=async(_url,request)=>{
    const payload=JSON.parse(request.body);
    instructions.push(payload.messages[0].content);
    const content=payload.response_format?JSON.stringify({intent:'other',fields:{}}):'在。';
    return Response.json({choices:[{finish_reason:'stop',message:{content}}]});
  };
  const extract=createFeishuLlmExtractor(env,{formalTrades:true,fetchImpl,readPrompt});
  const respond=createFeishuChatResponder(env,{fetchImpl,readPrompt});
  async function verify(version){
    await extract({text:'招呼一声',receivedAt:'2026-11-01T00:00:00Z'});
    await respond({text:'在吗'});
    const extraction=instructions.at(-2);
    assert.deepEqual(extraction.match(/提取[甲乙]/gu),['提取'+version]);
    assert.ok(extraction.indexOf('提取'+version)<extraction.indexOf('正式连接器的新建'));
    assert.ok(instructions.at(-1).endsWith('群聊'+version));
  }
  for(const version of ['甲','乙']){
    writeFileSync(path+'.new',JSON.stringify({extraction:'提取'+version,chat:'群聊'+version}));
    renameSync(path+'.new',path);
    await verify(version);
  }
  writeFileSync(path,'{"extraction":');
  await verify('乙');
});

test('approved prompts override the baseline until removed, including across invalid updates',t=>{
  const directory=mkdtempSync(join(tmpdir(),'feishu-approved-'));
  const previous=process.env.FEISHU_DATA_DIR;
  t.after(()=>{
    if(previous===undefined)delete process.env.FEISHU_DATA_DIR;
    else process.env.FEISHU_DATA_DIR=previous;
    rmSync(directory,{recursive:true,force:true});
  });
  process.env.FEISHU_DATA_DIR=directory;
  const read=createPublishedPromptReader();
  const path=join(directory,'prompt','approved.json');
  mkdirSync(join(directory,'prompt'));
  writeFileSync(path,'{}');
  assert.deepEqual(read(),activePrompt);
  const version={chat:'新版',extraction:'提取'};
  writeFileSync(path,JSON.stringify(version));
  assert.deepEqual(read(),version);
  writeFileSync(path,'{"chat":1}');
  assert.deepEqual(read(),version);
  rmSync(path);
  assert.deepEqual(read(),activePrompt);
  writeFileSync(path,JSON.stringify(version));
  assert.deepEqual(read(),version);
});

test('a configured external file can appear after startup and missing or broken files use safe defaults', t=>{
  const dir=mkdtempSync(join(tmpdir(),'feishu-external-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'active.json');
  const original=process.env.FEISHU_ACTIVE_PROMPT_PATH;
  t.after(()=>{
    if(original===undefined) delete process.env.FEISHU_ACTIVE_PROMPT_PATH;
    else process.env.FEISHU_ACTIVE_PROMPT_PATH=original;
  });
  process.env.FEISHU_ACTIVE_PROMPT_PATH=path;
  const read=createPublishedPromptReader();
  const fallback=read();
  writeFileSync(path,'{');
  assert.deepEqual(createPublishedPromptReader()(),fallback);
  const example={extraction:'测试提取',chat:'测试聊天'};
  writeFileSync(path,JSON.stringify(example));
  assert.equal(read().chat===example.chat,true,'read the configured file');
  rmSync(path);
  assert.deepEqual(read(),example);
  assert.deepEqual(createPublishedPromptReader()(),fallback);
});

test('approval overrides a private baseline and revert picks up its latest version without loading pending edits',t=>{
  const dir=mkdtempSync(join(tmpdir(),'feishu-layered-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const baseline=join(dir,'baseline.json'),approved=join(dir,'approved.json');
  const read=createPublishedPromptReader(approved,{FEISHU_ACTIVE_PROMPT_PATH:baseline});
  const save=(path,chat)=>writeFileSync(path,JSON.stringify({extraction:'测试',chat}));
  save(baseline,'原版');
  save(join(dir,'pending.json'),'待审');
  assert.equal(read().chat,'原版');
  save(approved,'已批准');
  save(baseline,'更新基线');
  assert.equal(read().chat,'已批准');
  rmSync(approved);
  assert.equal(read().chat,'更新基线');
});
