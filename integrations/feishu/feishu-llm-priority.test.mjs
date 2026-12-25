import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {createFormalFeishuWorkflow} from './feishu-formal.mjs';
import {createFeishuChatResponder, createFeishuLlmExtractor, feishuPriorityModel} from './feishu-llm.mjs';

const localUrl='http://127.0.0.1:11434/v1/chat/completions';
const hostedUrl='https://relay-fixture.invalid/v1/chat/completions';
const backupUrl='https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions';
const env={
  FEISHU_LLM_BASE_URL:'http://127.0.0.1:11434/v1', FEISHU_LLM_MODEL:'local-fixture', FEISHU_LLM_API_KEY:'fixture-local-key',
  FEISHU_LLM_PRIORITY_ENABLED:'true', FEISHU_LLM_PRIORITY_BASE_URL:'https://relay-fixture.invalid/v1',
  FEISHU_LLM_PRIORITY_MODEL:'hosted-fixture', FEISHU_LLM_PRIORITY_API_KEY:'fixture-hosted-key',
};
const backupEnv={...env, FEISHU_LLM_FALLBACK_ENABLED:'true', FEISHU_LLM_FALLBACK_MODEL:'backup-fixture',
  FEISHU_LLM_FALLBACK_BASE_URL:'https://dashscope.aliyuncs.com/compatible-mode/v1', FEISHU_LLM_FALLBACK_API_KEY:'fixture-backup-key'};
const receivedAt='2026-06-16T08:30:00.000Z';
const proposalText='仅登记建议，我想买入00700.HK';
const proposal={intent:'proposal',fields:{
  action:{value:'buy',evidence:'买入'},ticker:{value:'00700.HK',evidence:'00700.HK'},
  executionMode:{value:'advice_only',evidence:'仅登记建议'},
}};
const status=code=>()=>new Response('must not reach chat or logs',{status:code});
const completion=content=>Response.json({choices:[{finish_reason:'stop',
  message:{content:typeof content==='string' ? content : JSON.stringify(content)}}]});

function stub({hosted,local=()=>completion('本地答复'),backup=status(503)}) {
  const calls=[],events=[];
  const fetchImpl=async(url,options)=>{
    const body=JSON.parse(options.body);
    const call={url:String(url),options,body,input:JSON.parse(body.messages[1].content)};
    calls.push(call);
    const handler={[hostedUrl]:hosted,[localUrl]:local,[backupUrl]:backup}[call.url];
    if (!handler) throw Error('Unexpected fixture destination');
    return handler(call);
  };
  return {calls,events,urls:()=>calls.map(call=>call.url),
    options:{fetchImpl,allowCloudFallback:true,formalTrades:true,onFallback:event=>events.push(event)}};
}

test('the preferred model answers chat and extraction first, without local-only context',async()=>{
  const mock=stub({hosted:({input})=>completion(input.receivedAt ? proposal : {reply:'在，听到了。'})});
  const kinds=[];
  assert.equal(await createFeishuChatResponder(env,mock.options)({
    text:'ou_example fixture@example.invalid 能听到吗？',isApprover:true,
    history:[{role:'assistant',content:'fixture-private-report-rows'}],
    groupContext:[{member:'群成员',said:'fixture-private-group-message',assistant:'请补充上市市场'}],
  },kind=>kinds.push(kind)),'在，听到了。');
  assert.deepEqual(await createFeishuLlmExtractor(env,mock.options)({text:proposalText,receivedAt,
    conversation:[{role:'user',content:'fixture-private-turn'}]},kind=>kinds.push(kind)),proposal);
  assert.deepEqual(mock.urls(),[hostedUrl,hostedUrl]);
  assert.deepEqual(kinds,['priority','priority']);
  assert.deepEqual(mock.events,[]);
  for (const {options,body} of mock.calls) {
    assert.equal(options.headers.Authorization,'Bearer fixture-hosted-key');
    assert.equal(options.redirect,'error');
    assert.equal(body.model,'hosted-fixture');
    assert.equal(body.reasoning_effort,'medium');
    assert.deepEqual(body.response_format,{type:'json_object'});
    assert.ok(body.max_completion_tokens>4000,'hidden reasoning needs room in the output limit');
    for (const key of ['temperature','max_tokens','enable_thinking']) assert.equal(key in body,false,key);
    assert.doesNotMatch(options.body,/ou_example|fixture@example|fixture-private|fixture-hosted-key|fixture-local-key/);
  }
});

test('the preferred model needs its switch, a complete configuration and explicit consent to plain HTTP',async()=>{
  const plain={FEISHU_LLM_PRIORITY_BASE_URL:'http://relay-fixture.invalid/v1'};
  for (const change of [plain,{...plain,FEISHU_LLM_PRIORITY_ALLOW_INSECURE:'1'},{FEISHU_LLM_PRIORITY_API_KEY:''},
    {FEISHU_LLM_PRIORITY_MODEL:''},{FEISHU_LLM_PRIORITY_MODEL:'model a'},{FEISHU_LLM_PRIORITY_REASONING_EFFORT:'none'},
    {FEISHU_LLM_PRIORITY_TIMEOUT_MS:'0'},{FEISHU_LLM_PRIORITY_BASE_URL:''},
    ...['https://user@relay-fixture.invalid/v1','https://relay-fixture.invalid/v1?a=1','https://relay-fixture.invalid/','ftp://relay-fixture.invalid/v1']
      .map(FEISHU_LLM_PRIORITY_BASE_URL=>({FEISHU_LLM_PRIORITY_BASE_URL}))]) {
    const settings={...env,...change};
    assert.throws(()=>feishuPriorityModel(settings),/配置无效/,JSON.stringify(change));
    const mock=stub({});
    assert.equal(await createFeishuChatResponder(settings,mock.options)({text:'在吗？'}),'本地答复');
    assert.deepEqual(mock.urls(),[localUrl]);
  }
  for (const value of [undefined,'false','1','TRUE']) assert.equal(feishuPriorityModel({...env,FEISHU_LLM_PRIORITY_ENABLED:value}),null);
  const offline=stub({});
  assert.equal(await createFeishuChatResponder(env,{...offline.options,allowCloudFallback:false})({text:'在吗？'}),'本地答复');
  assert.deepEqual(offline.urls(),[localUrl]);
  const allowed=feishuPriorityModel({...env,...plain,FEISHU_LLM_PRIORITY_ALLOW_INSECURE:'true',FEISHU_LLM_PRIORITY_REASONING_EFFORT:'high'});
  assert.equal(allowed.url.href,'http://relay-fixture.invalid/v1/chat/completions');
  assert.equal(allowed.effort,'high');
});

test('an unavailable preferred model hands over to the local model and is skipped for a minute',async t=>{
  let time=Date.parse(receivedAt);
  t.mock.method(Date,'now',()=>time);
  for (const [hosted,event] of [
    [status(401),{reason:'MODEL_HTTP',status:401}],[status(400),{reason:'MODEL_HTTP',status:400}],
    [status(503),{reason:'MODEL_HTTP',status:503}],[()=>{throw Error('offline');},{reason:'MODEL_TRANSPORT'}],
  ]) {
    const settings={...env};
    let healthy=false;
    const mock=stub({hosted:call=>healthy ? completion({reply:'恢复了。'}) : hosted(call),
      local:({input})=>completion(input.receivedAt ? proposal : '本地答复')});
    const chat=createFeishuChatResponder(settings,mock.options);
    assert.equal(await chat({text:'在吗？'}),'本地答复');
    assert.deepEqual(mock.events,[{component:'chat',success:true,source:'priority',...event}]);
    assert.deepEqual(await createFeishuLlmExtractor(settings,mock.options)({text:proposalText,receivedAt}),proposal);
    assert.deepEqual(mock.urls(),[hostedUrl,localUrl,localUrl],'chat and extraction share the pause');
    healthy=true;
    time+=60_001;
    assert.equal(await chat({text:'在吗？'}),'恢复了。');
  }
});

test('a slow preferred model leaves time for the local model and its backup within the total limit',async()=>{
  const settings={...backupEnv,FEISHU_LLM_TIMEOUT_MS:'900',FEISHU_LLM_PRIORITY_TIMEOUT_MS:'200',FEISHU_LLM_FALLBACK_AFTER_MS:'100'};
  const stall=async({options})=>{await delay(3000,null,{signal:options.signal});};
  const mock=stub({hosted:stall,local:stall,backup:()=>completion({reply:'备用答复。'})});
  const before=performance.now();
  assert.equal(await createFeishuChatResponder(settings,mock.options)({text:'在吗？'}),'备用答复。');
  assert.ok(performance.now()-before<900);
  assert.deepEqual(mock.urls(),[hostedUrl,localUrl,backupUrl]);
  assert.deepEqual(mock.events.map(({source,success})=>[source,success]),[[undefined,true],['priority',true]]);
  assert.ok(mock.calls[0].options.signal.aborted);
});

test('an unusable answer from the preferred model is not retried elsewhere',async()=>{
  const refusal=()=>Response.json({choices:[{finish_reason:'content_filter',message:{content:''}}]});
  for (const hosted of [()=>completion('not json'),()=>completion({read:'approve'}),refusal]) {
    const mock=stub({hosted});
    await assert.rejects(createFeishuChatResponder({...env},mock.options)({text:'在吗？'}));
    assert.deepEqual(mock.urls(),[hostedUrl]);
  }
});

test('questions about one summary and messages holding credentials start with the local model',async()=>{
  const mock=stub({});
  const chat=createFeishuChatResponder(env,mock.options);
  assert.equal(await chat({text:'这个是每股成交价吗？',proposalContext:{ticker:'NVDA',action:'buy',status:'awaiting_approval'}}),'本地答复');
  for (const text of ['帮我看下 sk_fixture0123456789','key 是 sk-fixture0123456789','fixture-hosted-key 能用吗']) await chat({text});
  assert.deepEqual(new Set(mock.urls()),new Set([localUrl]));
});

test('each group hears once that its messages now go to the preferred model',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'feishu-priority-notice-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const notices=[],replies=[];
  let hostedUp=false,seq=0;
  const mock=stub({hosted:()=>hostedUp ? completion({reply:'听到了。'}) : status(503)(),local:status(503),
    backup:()=>completion({reply:'听到了。'})});
  t.mock.method(globalThis,'fetch',mock.options.fetchImpl);
  t.mock.method(console,'info',()=>{});
  writeFileSync(join(directory,'feishu-bindings.json'),JSON.stringify({chatId:'oc_group',approverIds:['ou_pm'],
    analystBySender:{ou_author:'A'},analystNamesByRole:{A:'示例分析师'},
    simulationAccount:{id:'91000000-0000-4000-8000-00000000000a',confirmed:true}}));
  async function ask(settings) {
    const flow=createFormalFeishuWorkflow({
      env:{...settings,FEISHU_DATA_DIR:directory,FEISHU_SIMULATION_ORIGIN:'https://formal-fixture.invalid',
        FEISHU_SIMULATION_INGEST_TOKEN:'fixture-ingest-key'},
      sendMessage:async message=>{
        (message.replyTo ? replies : notices).push(message.text);
        return {messageId:'om_sent_'+(++seq)};
      },
    });
    try {
      flow.receive({eventId:'ev_'+(++seq),messageId:'om_'+seq,chatId:'oc_group',senderId:'ou_pm',
        createdAt:receivedAt,directedToBot:true,text:'能听到我这句话吗？'});
      await flow.drain();
      assert.equal(replies.pop(),'听到了。');
    } finally { await flow.close(); }
  }
  const backupOnly={...backupEnv,FEISHU_LLM_PRIORITY_ENABLED:'false'};
  await ask(backupOnly);
  hostedUp=true;
  await ask(backupEnv);
  await ask(backupEnv);
  await ask(backupOnly);
  assert.equal(notices.length,2);
  assert.match(notices[0],/本地模型响应较慢时/);
  assert.match(notices[1],/优先使用外部云端模型.*去除飞书标识和联系方式/);
});
