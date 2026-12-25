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

const history=[
  {role:'user',content:'ou_example 群里有哪些分析师，我的邮箱 fixture@example.invalid'},
  {role:'assistant',content:'1. 示例甲\n2. 示例乙\n见 https://site-fixture.invalid/list?token=fixture-link'},
  {role:'user',content:'密码：fixture-private-password'},
];
const groupContext=[{member:'示例丙',said:'联系我 13800000000',assistant:'请补充上市市场'}];
const proposalContext={ticker:'NVDA',action:'buy',status:'awaiting_approval',execution:{direction:'buy',quantity:200,price:150,currency:'USD'}};
const readContext={source:'formal_report',scope:'named',analyst:'示例甲',sections:['scores']};

test('the preferred model answers first and sees the recent conversation without identifiers or credentials',async()=>{
  const mock=stub({hosted:({input})=>completion(input.receivedAt ? proposal : {reply:'第二个是示例乙。'})});
  const kinds=[],sent=[];
  assert.equal(await createFeishuChatResponder(env,mock.options)({text:'第二个是谁',isApprover:true,history,groupContext,proposalContext,readContext,
    onSentHistory:turns=>sent.push(turns)},kind=>kinds.push(kind)),'第二个是示例乙。');
  assert.deepEqual(await createFeishuLlmExtractor(env,mock.options)({text:proposalText,receivedAt,isSupplement:true,
    priorFields:{reference_price:987.65},conversation:history.slice(0,2)},kind=>kinds.push(kind)),proposal);
  assert.deepEqual(mock.urls(),[hostedUrl,hostedUrl]);
  assert.deepEqual(kinds,['priority','priority']);
  assert.deepEqual(mock.events,[]);
  const turns=[{role:'user',content:'[飞书标识] 群里有哪些分析师，我的邮箱 [联系方式]'},
    {role:'assistant',content:'1. 示例甲\n2. 示例乙\n见 [链接]'}];
  const [chat,extraction]=mock.calls.map(call=>call.input);
  assert.deepEqual(chat,{text:'第二个是谁',isAnalyst:false,isApprover:true,history:turns,proposalContext,
    recentPublicGroupExchanges:[{member:'示例丙',said:'联系我 [联系方式]',assistant:'请补充上市市场'}],readContext});
  assert.deepEqual(sent,[turns]);
  assert.deepEqual(extraction.conversation,turns);
  assert.deepEqual(extraction.knownFields,['reference_price']);
  for (const {options,body} of mock.calls) {
    assert.equal(options.headers.Authorization,'Bearer fixture-hosted-key');
    assert.equal(options.redirect,'error');
    assert.equal(body.model,'hosted-fixture');
    assert.equal(body.reasoning_effort,'medium');
    assert.deepEqual(body.response_format,{type:'json_object'});
    assert.ok(body.max_completion_tokens>4000,'hidden reasoning needs room in the output limit');
    for (const key of ['temperature','max_tokens','enable_thinking']) assert.equal(key in body,false,key);
    assert.doesNotMatch(body.messages[0].content,/本轮只带当前消息/);
    assert.doesNotMatch(options.body,/ou_example|fixture@example|fixture-private|fixture-link|987\.65|fixture-hosted-key|fixture-local-key/);
  }
});

test('the backup model still receives only the current message',async()=>{
  const mock=stub({hosted:status(503),local:status(503),backup:({input})=>completion(input.receivedAt ? proposal : {reply:'你指哪份名单？'})});
  assert.equal(await createFeishuChatResponder({...backupEnv},mock.options)({text:'第二个是谁',isApprover:true,history,groupContext,proposalContext,readContext}),'你指哪份名单？');
  await createFeishuLlmExtractor({...backupEnv},mock.options)({text:proposalText,receivedAt,conversation:history.slice(0,2)});
  const sent=mock.calls.filter(call=>call.url===backupUrl);
  assert.equal(sent.length,2);
  assert.deepEqual(sent[0].input,{text:'第二个是谁',isAnalyst:false,isApprover:true,history:[],proposalContext:null,
    readContext:{source:'formal_report',scope:'named',sections:['scores']}});
  for (const {input} of sent) assert.doesNotMatch(JSON.stringify(input),/示例|NVDA|13800000000/);
});

test('the preferred model needs its switch, a complete configuration and explicit consent to plain HTTP',async()=>{
  const plain={FEISHU_LLM_PRIORITY_BASE_URL:'http://relay-fixture.invalid/v1'};
  for (const change of [plain,{...plain,FEISHU_LLM_PRIORITY_ALLOW_INSECURE:'1'},{FEISHU_LLM_PRIORITY_API_KEY:''},
    {FEISHU_LLM_PRIORITY_MODEL:''},{FEISHU_LLM_PRIORITY_MODEL:'model a'},{FEISHU_LLM_PRIORITY_REASONING_EFFORT:'none'},
    {FEISHU_LLM_PRIORITY_TIMEOUT_MS:'0'},{FEISHU_LLM_PRIORITY_LOCAL_AFTER_MS:'-1'},{FEISHU_LLM_PRIORITY_BASE_URL:''},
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

test('a message holding a credential stays with the local model',async()=>{
  const mock=stub({});
  const chat=createFeishuChatResponder(env,mock.options);
  for (const text of ['帮我看下 sk_fixture0123456789','key 是 sk-fixture0123456789','fixture-hosted-key 能用吗']) await chat({text});
  assert.deepEqual(new Set(mock.urls()),new Set([localUrl]));
});

const waits=ms=>async({options})=>{await delay(ms,null,{signal:options.signal});};
test('a slow preferred model competes with the local model and the first answer is used',async()=>{
  const settings={...env,FEISHU_LLM_PRIORITY_LOCAL_AFTER_MS:'40'};
  const late=(ms,answer)=>async call=>{await waits(ms)(call);return completion(answer);};
  const localFirst=stub({hosted:late(3000,{reply:'迟到的答复。'})});
  assert.equal(await createFeishuChatResponder({...settings},localFirst.options)({text:'在吗？'}),'本地答复');
  assert.deepEqual(localFirst.events,[{component:'chat',success:true,reason:'MODEL_SLOW',source:'priority'}]);
  assert.ok(localFirst.calls[0].options.signal.aborted);

  const hostedFirst=stub({hosted:late(120,{reply:'赶上了。'}),local:late(3000,'本地答复'),backup:()=>completion({reply:'备用答复。'})});
  assert.equal(await createFeishuChatResponder({...backupEnv,...settings},hostedFirst.options)({text:'在吗？'}),'赶上了。');
  await delay(20);
  assert.deepEqual(hostedFirst.urls(),[hostedUrl,localUrl],'the cancelled local request must not reach the backup');
  assert.ok(hostedFirst.calls[1].options.signal.aborted);
  assert.deepEqual(hostedFirst.events,[]);

  const localDown=stub({hosted:late(150,{reply:'还是我来。'}),local:status(503)});
  assert.equal(await createFeishuChatResponder({...settings},localDown.options)({text:'在吗？'}),'还是我来。');
  const bothDown=stub({hosted:async call=>{await waits(80)(call);return status(503)();},local:status(503)});
  await assert.rejects(createFeishuChatResponder({...settings},bothDown.options)({text:'在吗？'}),{code:'MODEL_HTTP'});
  assert.deepEqual(bothDown.urls(),[hostedUrl,localUrl]);
  assert.deepEqual(bothDown.events,[{component:'chat',success:false,reason:'MODEL_HTTP',status:503,source:'priority'}]);
});

test('only repeated slowness pauses the preferred model',async()=>{
  const settings={...env,FEISHU_LLM_PRIORITY_LOCAL_AFTER_MS:'20'};
  let slow=true;
  const mock=stub({hosted:async call=>{if (slow) await waits(3000)(call);return completion({reply:'我在。'});}});
  const chat=createFeishuChatResponder(settings,mock.options);
  const ask=()=>chat({text:'在吗？'});
  await ask();await ask();
  slow=false;
  assert.equal(await ask(),'我在。');
  slow=true;
  await ask();await ask();await ask();
  slow=false;
  assert.equal(await ask(),'本地答复');
  assert.equal(mock.calls.filter(call=>call.url===hostedUrl).length,6);
});

test('general explanations pass, while records the preferred model never saw are withheld',async()=>{
  let reply;
  const chat=createFeishuChatResponder(env,stub({hosted:()=>completion({reply})}).options);
  const ask=(text,context)=>chat({text:'我这边情况如何？',...context,...(text && {text})});
  for (reply of ['你手头有 2 条待确认的提案','手上还压着两笔需要点头的单子','待办：3 条','你有新的待确认提案','你目前没有待办','暂无模拟成交','他的持仓为零',
    '程舒的命中率是 62.5%','命中率为八成','平均分 78 分','他持有 200 股腾讯','成交价 38.5 港元','你的建议都已登记','报表显示表现不错']) {
    assert.match(await ask(),/^你要核对本群待办/,reply);
  }
  for (reply of ['命中率一般是命中结果数÷已结算样本数。样本少时波动会很大，别只看单一百分比。','模拟成交要补两项：股数和每股价。','没有股数就不能登记模拟成交。',
    '你可以直接发一条带标的和动作的建议。','提案要等 PM 回复「同意」才会登记。','评分会看 5、20、60 个交易日的收益率。','假设 10 条里命中 6 条，命中率就是 60%。',
    '你没有审批权限，需要已绑定的确认人来同意。','如果有一条建议写错了，回复撤回就行。']) {
    assert.equal(await ask(),reply);
  }
  reply='占比 85% 偏高，风险比较集中。';
  assert.equal(await ask('仓位占比85%算高吗'),reply);
  reply='程舒的命中率更高，是 62.5%。';
  assert.equal(await ask('谁更高',{history:[{role:'user',content:'查评分'},{role:'assistant',content:'程舒：命中率 62.5%\n李四：命中率 40%'}]}),reply);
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
  assert.match(notices[1],/优先使用外部云端模型.*近期相关对话.*去除飞书标识、联系方式和链接.*持仓和评分/);
});
