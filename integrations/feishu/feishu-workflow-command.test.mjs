import test from 'node:test';
import assert from 'node:assert/strict';
import { candidatePick, evaluateProposal, proposalSecurityQuery, summary } from './feishu-workflow-command.mjs';
import { parseRegistration } from '../../demos/analyst-replay/registrations.mjs';

const sentAt = '2025-06-16T08:30:00.000Z';
const parse = (text, draft) => evaluateProposal('A','分析师 A',text,sentAt,[],draft);
const interpret = (text, fields, draft) => evaluateProposal('A','分析师 A',text,sentAt,[],draft,{intent:'proposal',fields});
const quote = (value,evidence) => ({value,evidence});

test('a sized order cannot become an advice-only summary when the extractor omits or mislabels its disposition', () => {
  for (const [text,action,verb,amount,total] of [
    ['我要购买01810.HK  100万港币用来建仓','buy','购买','100万港币',1000000],
    ['我要卖出[01810.HK](http://01810.hk/)  50万港币','sell','卖出','50万港币',500000],
    ['拿八千港元买01810.HK','buy','买','八千港元',8000],
  ]) {
    const fields = {ticker:quote('01810.HK','01810.HK'),action:quote(action,verb),
      price:quote(total,amount),quantity:quote(total,amount)};
    for (const executionMode of [undefined,quote('advice_only',verb)]) {
      const pending = interpret(text,{...fields,...(executionMode && {executionMode})});
      assert.equal(pending.body,null);
      assert.deepEqual(pending.missing,['模拟成交价','模拟成交股数']);
      assert.equal(pending.fields.price,undefined);
      assert.equal(pending.fields.quantity,undefined);
      const ask = interpret('这次100股，模拟成交价38港元',{
        quantity:quote(100,'100股'),price:quote(38,'模拟成交价38港元')},pending.fields);
      assert.equal(ask.body?.simulation?.quantity,100);
      assert.equal(ask.body.simulation.price,38);
      assert.equal(ask.body.simulation.direction,action);
    }
  }
});

test('funds in a standalone background statement, labelled prices and an explicit advice-only choice preserve the recommendation', () => {
  const fields = {ticker:quote('01810.HK','01810.HK'),action:quote('buy','买入')};
  for (const text of ['建议买入01810.HK。整个账户的预算为100万港币。','我建议买入01810.HK，参考价38港元。',
    '我建议买入01810.HK，参考价38港元，目标价45港元。','我建议买入01810.HK，该公司市值100亿港元。']) {
    assert.equal(interpret(text,fields).body?.simulation,null,text);
  }
  const text = '我要买入01810.HK 100万港币，但只登记建议。';
  assert.equal(interpret(text,{...fields,executionMode:quote('advice_only','只登记建议')}).body?.simulation,null);
});

test('explicit simulated intent asks for parameters and natural advice-only intent drops them', () => {
  const text = '我想模拟买入英伟达';
  const result = interpret(text,{securityName:quote('英伟达','英伟达'),action:quote('buy','买入'),
    executionMode:quote('simulate','模拟买入')});
  assert.deepEqual(result.missing,['模拟成交价','模拟成交股数']);
  const clear = '算了，取消成交，只登记建议';
  const body = interpret(clear,{executionMode:quote('advice_only','只登记建议')},result.fields).body;
  assert.equal(body.recommendation.ticker,'NVDA');
  assert.equal(body.simulation,null);
});

test('a quoted amount can be grounded by its adjacent execution label in the same sentence', () => {
  const fields = {securityName:quote('英伟达','英伟达'),action:quote('buy','买入'),quantity:quote(200,'200股'),
    price:quote(150,'150美元'),executionMode:quote('simulate','模拟买入')};
  const spoken = '我想模拟买入英伟达200股，成交价150美元';
  assert.equal(interpret(spoken,fields).body.simulation.price,150);
  assert.deepEqual(interpret(spoken.replace('成交价','参考价'),fields).missing,['模拟成交价']);
});

test('reversing a draft direction requires fresh simulation parameters', () => {
  const draft = {ticker:'NVDA',market:'US',action:'buy',quantity:200};
  assert.throws(() => interpret('改为卖出，模拟成交价150美元',{
    action:quote('sell','卖出'),price:quote(150,'模拟成交价150美元'),
  },draft),/重新说明本次成交的股数/);
  const body = interpret('改为卖出150股，模拟成交价150美元',{
    action:quote('sell','卖出'),quantity:quote(150,'150股'),price:quote(150,'模拟成交价150美元'),
  },draft).body;
  assert.deepEqual(body.simulation,{direction:'sell',quantity:150,price:150,fee:0});
});

test('ticker and name evidence preserves distinct issuers and comes from a complete mention', () => {
  const cases = [
    ['英伟达','NVDA','买英伟达供应商'],
    ['英伟达','NVDA','买英伟达相关ETF'],
    ['英伟达','NVDA','买英伟达股票基金'],
    ['NVIDIA','NVDA','买NVIDIA供应商'],
    ['NVIDIA','NVDA','买美股NVIDIA供应商'],
    ['腾讯','00700.HK','买腾讯音乐股票'],
  ];
  for (const [name,ticker,text] of cases) {
    const result = evaluateProposal('A','分析师 A',text,sentAt,[],{},{
      intent:'proposal',fields:{
        action:quote('buy','买'),
        ticker:{value:ticker,evidence:name},
        securityName:{value:name,evidence:name},
      },
    });
    assert.equal(result.body,null,text);
    assert.deepEqual(result.missing,['标的代码'],text);
  }
});

test('an LLM packet alone chooses fields even when a missing field is obvious in an old format', () => {
  const text = '建议｜标的：英伟达｜动作：买入｜200股｜模拟成交价150美元';
  const name = quote('英伟达','英伟达');
  const action = quote('buy','买入');
  assert.deepEqual(interpret(text,{securityName:name}).missing,['建议动作']);
  assert.deepEqual(interpret(text,{action}).missing,['标的代码']);
  const accepted = interpret(text,{action,securityName:name});
  assert.equal(accepted.body.recommendation.ticker,'NVDA');
  assert.equal(accepted.body.simulation,null);
  const conversational = interpret('把这家英伟达手头的头寸挪出去一半', {
    securityName:quote('英伟达','英伟达'),action:quote('trim','挪出去一半'),
  });
  assert.equal(conversational.fields.action,'trim');
});

test('grounded model contract accepts prices, quantity, date, optional details and role signature', () => {
  const text = '署名分析师 A，英伟达买200股，模拟成交价每股150美元，手续费2美元，参考价152美元，信心80%，期限10日，建议时间2025 年 6 月 15 日 16:30，理由增长，关联研究季度报告';
  const input = {
    analyst:quote('分析师 A','署名分析师 A'),
    securityName:quote('英伟达','英伟达'),action:quote('buy','买'),
    quantity:quote(200,'200股'),price:quote(150,'模拟成交价每股150美元'),fee:quote(2,'手续费2美元'),
    reference_price:quote(152,'参考价152美元'),confidence:quote(80,'信心80%'),
    horizon:quote('10d','期限10日'),recommended_at:quote('2025-06-15T08:30:00Z','建议时间2025 年 6 月 15 日 16:30'),
    rationale:quote('增长','理由增长'),thesis_ref:quote('季度报告','关联研究季度报告'),
  };
  const {body,missing} = interpret(text,input);
  assert.deepEqual(missing,[]);
  assert.equal(body.recommendation.ticker,'NVDA');
  assert.equal(body.recommendation.recommended_at,'2025-06-15T08:30:00.000Z');
  assert.equal(body.recommendation.horizon,'10d');
  assert.equal(body.recommendation.reference_price,152);
  assert.equal(body.recommendation.confidence,80);
  assert.equal(body.recommendation.rationale,'增长');
  assert.equal(body.recommendation.thesis_ref,'季度报告');
  assert.deepEqual(body.simulation,{direction:'buy',quantity:200,price:150,fee:2});
  assert.throws(()=>interpret(text,{...input,recommended_at:quote('2025-06-14T08:30:00Z','建议时间2025 年 6 月 15 日 16:30')}),/日期/);
});

test('a budget for a US listing denominated in CNY cannot supply a share count or any per-share price', () => {
  const text = '买20万人民币的英伟达股票';
  const budget = quote(20,'20万人民币');
  const {body,fields,missing} = interpret(text,{securityName:quote('英伟达','英伟达'),action:quote('buy','买'),
    quantity:quote(200000,'20万人民币'),price:budget,reference_price:budget,currency:quote('CNY','人民币')});
  assert.equal(fields.ticker,'NVDA');
  assert.equal(fields.reference_price,undefined);
  assert.equal(fields.currency,undefined);
  assert.deepEqual(missing,['模拟成交价','模拟成交股数']);
  assert.equal(body,null);
});

test('grounded follow-ups may fill exactly one missing trade field with a model candidate', () => {
  const draft = {ticker:'NVDA',market:'US',action:'buy',quantity:200};
  assert.deepEqual(interpret('150美元',{},draft).missing,['模拟成交价']);
  const {body} = interpret('150美元',{price:quote(150,'150美元')},draft);
  assert.deepEqual(body.simulation,{direction:'buy',price:150,quantity:200,fee:0});
  const otherDraft = {ticker:'NVDA',market:'US',action:'buy',price:150};
  assert.deepEqual(interpret('200',{quantity:quote(200,'200')},otherDraft).body.simulation,body.simulation);
  assert.equal(interpret('仅登记建议',{},otherDraft).body.simulation,null);
});

test('an acknowledged per-share fill can be quoted before the amount, while a ceiling does not confirm a price', () => {
  const draft = {ticker:'NVDA',market:'US',action:'buy',quantity:200};
  const reply = '更正为每股135美元成交，200股还按原来。';
  for (const evidence of ['每股135美元成交','每股135美元']) {
    assert.equal(interpret(reply,{price:quote(135,evidence)},draft).body.simulation.price,135);
  }
  const bound = '最多每股170美元，不代表按这个价格成交。';
  const fields = {price:quote(170,'每股170美元'),reference_price:quote(170,'最多每股170美元')};
  const result = interpret(bound,fields,draft);
  assert.deepEqual(result.missing,['模拟成交价']);
  assert.equal(result.fields.reference_price,undefined);
});

test('model quotes cannot clip a range, a negative quantity or a conflicting currency', () => {
  const recommendation = {securityName:quote('英伟达','英伟达'),action:quote('buy','买')};
  assert.deepEqual(interpret('买英伟达 -200股，模拟成交价150美元',{
    ...recommendation,quantity:quote(200,'200股'),price:quote(150,'模拟成交价150美元'),
  }).missing,['模拟成交股数']);
  assert.deepEqual(interpret('买英伟达 200股，模拟成交价150 至 155美元',{
    ...recommendation,quantity:quote(200,'200股'),price:quote(150,'模拟成交价150'),
  }).missing,['模拟成交价']);
  assert.throws(()=>interpret('买英伟达 200股，模拟成交价150人民币',{
    ...recommendation,quantity:quote(200,'200股'),price:quote(150,'模拟成交价150'),
  }),/币种/);
  assert.equal(interpret('买英伟达，目前每股150美元',{...recommendation,reference_price:quote(150,'每股150美元')})
    .body.recommendation.reference_price,150);
});

test('model market evidence disambiguates a previously extracted cross-listed issuer', () => {
  const first = interpret('买入中国平安',{securityName:quote('中国平安','中国平安'),action:quote('buy','买入')});
  assert.deepEqual(first.missing,['交易市场或标的代码']);
  const result = interpret('港股',{market:quote('HK','港股')},first.fields);
  assert.equal(result.body.recommendation.ticker,'02318.HK');
  assert.throws(()=>interpret('买入英伟达NVDA和小米01810.HK',{
    ticker:quote('NVDA','NVDA'),securityName:quote('小米','小米'),action:quote('buy','买入'),
  }),/不同的标的/);
});

test('a complete issuer can be quoted independently of a locally known listing', () => {
  for (const [text,name] of [
    ['我要登记中芯国际的那条交易建议','中芯国际'],
    ['帮我建一份中国平安的投资提案','中国平安'],
    ['关于中芯国际，请登记一条建议','中芯国际'],
  ]) {
    const model = {intent:'proposal',intentEvidence:text,fields:{securityName:quote(name,name)}};
    assert.equal(proposalSecurityQuery(text,model),name);
    const result = evaluateProposal('A','分析师 A',text,sentAt,[],{},model,[]);
    assert.equal(result.fields.securityName,name);
    assert.deepEqual(result.missing,['交易市场或标的代码','建议动作']);
    const update = evaluateProposal('A','分析师 A','沪市',sentAt,[],result.fields,
      {intent:'proposal',fields:{market:quote('A','沪市')}},[]);
    assert.equal(update.fields.ticker,undefined,'no verified match for the requested market');
  }
  const name = quote('中芯国际','中芯国际');
  const choices = [{ticker:'688981.SH',market:'A'},{ticker:'00981.HK',market:'HK'}];
  const mismatch = {intent:'proposal',fields:{securityName:name,ticker:quote('NVDA','NVDA')}};
  assert.throws(()=>evaluateProposal('A','分析师 A','登记中芯国际 NVDA',sentAt,[],{},mismatch,choices),/不同的标的/);
  const sameMarket = [choices[1],{ticker:'80981.HK',market:'HK'}];
  const market = {intent:'proposal',fields:{market:quote('HK','港股')}};
  const unresolved = evaluateProposal('A','分析师 A','港股',sentAt,[],{securityName:'中芯国际'},market,sameMarket);
  assert.equal(unresolved.fields.ticker,undefined,'ask for the exact counter when the market alone is ambiguous');
  const clipped = {intent:'proposal',fields:{securityName:quote('中芯国际','中芯国际')}};
  assert.equal(proposalSecurityQuery('我想登记中芯国际的供应商的分析建议',clipped),null);
});

test('a plain suggestion has the same registration payload as the minimal web form', () => {
  const {body,missing} = parse('我想加仓腾讯控股');
  assert.deepEqual(missing,[]);
  const web = parseRegistration('A',{ticker:'00700.HK',market:'HK',action:'add',confidence:70,recommended_at:sentAt});
  const {analyst_id,role,source_type,...payload} = web;
  assert.deepEqual(body.recommendation,payload);
  assert.equal(body.simulation,null);
  const id = '12345678-abcd-4321-bfed-12345678abcd';
  const preview = summary(body,id,'分析师 A',null);
  assert.match(preview,/待确认提案 #12345678\n/);
  assert.ok(!preview.includes(id));
  assert.match(summary({...body,defaultConfidence:false},id,'分析师 A',null),/信心 70%/);
  assert.doesNotMatch(preview,/信心|表单默认/);
  assert.match(preview,/16:30（北京时间）/);
  assert.doesNotMatch(preview,/undefined|null|目标价|止损价|参考价|建议理由|关联研究/);
});

test('missing security prompts only for the ticker, preserving optional terms across replies', () => {
  const initial = parse('我想加仓，参考价40港元，信心80%');
  assert.deepEqual(initial.missing,['标的代码']);
  assert.throws(() => parse('股票代码 NVDA',initial.fields),/币种/);
  const {body} = parse('01810.HK',initial.fields);
  assert.equal(body.recommendation.reference_price,40);
  assert.equal(body.recommendation.confidence,80);
  assert.equal(body.recommendation.recommended_at,sentAt);
});

test('a missing execution price can be supplied as a short reply or omitted for advice only', () => {
  const {missing,fields} = parse('腾讯控股加仓200股');
  assert.deepEqual(missing,['模拟成交价']);
  const {body} = parse('446港元',fields);
  assert.deepEqual(body.simulation,{direction:'buy',price:446,quantity:200,fee:0});
  assert.equal(body.priceFromReference,undefined);
  assert.equal(parse('仅登记建议',fields).body.simulation,null);
});

test('a sized order that gives only a reference price fills at it, and the summary says so', () => {
  const {missing,body} = parse('腾讯控股加仓200股，参考价447.4');
  assert.deepEqual(missing,[]);
  assert.equal(body.recommendation.reference_price,447.4);
  assert.deepEqual(body.simulation,{direction:'buy',price:447.4,quantity:200,fee:0});
  assert.equal(body.priceFromReference,true);
  assert.match(summary(body,'12345678-0000','分析师 A',null),/200 股 × 447.4 HKD（按参考价）/);
  // An explicit fill price supplied later replaces the reference fill and its label.
  const draft = parse('腾讯控股加仓，参考价447.4').fields;
  assert.equal(draft.price,undefined);
  const advice = parse('腾讯控股持有，参考价447.4');
  assert.equal(advice.body.simulation,null);
  assert.equal(parse('仅登记建议',{...parse('腾讯控股加仓200股，参考价447.4').fields}).body.simulation,null);
});

test('the candidate the bot listed can be chosen in any case, inside a longer reply, or by a plain confirmation', () => {
  const choices = [{ticker:'ANT',market:'US',name:'Anthropic PBC Class A Common Stock',suggestionOnly:true}];
  for (const text of ['ant','ANT','标的代码ant','ANT，模拟成交价110.76','就是这个','对，就是这个','是的','ok'])
    assert.equal(candidatePick(text,choices)?.ticker,'ANT',text);
  for (const text of ['anthropic','不是这个','MSFT','我再想想','就是这个吗？'])
    assert.equal(candidatePick(text,choices),null,text);
  assert.equal(candidatePick('ANT',choices,'MSFT'),null);
  const two = [{ticker:'000333.SZ',market:'A',name:'美的集团'},{ticker:'00300.HK',market:'HK',name:'美的集团'}];
  assert.equal(candidatePick('就是这个',two),null);
  assert.equal(candidatePick('000333',two)?.ticker,'000333.SZ');
  assert.equal(candidatePick('00300.hk',two)?.ticker,'00300.HK');
});

test('today\'s Anthropic messages reach a PM summary without asking for the code again', () => {
  const choices = [{ticker:'ANT',market:'US',name:'Anthropic PBC Class A Common Stock',suggestionOnly:true}];
  const first = '我要买入anthropic 美股 100股，参考价格110.76';
  const fields = {action:quote('buy','买入'),securityName:quote('anthropic','anthropic'),market:quote('US','美股'),
    quantity:quote(100,'100股'),reference_price:quote(110.76,'参考价格110.76'),executionMode:quote('simulate','我要买入')};
  const direct = evaluateProposal('A','分析师 A',first,sentAt,[],{},{intent:'proposal',fields},choices);
  assert.deepEqual(direct.missing,[]);
  assert.equal(direct.body.recommendation.ticker,'ANT');
  assert.match(summary(direct.body,'12345678-0000','分析师 A',null),/ANT（Anthropic PBC Class A Common Stock） · US · 买入/);
  assert.match(summary(direct.body,'12345678-0000','分析师 A',null),/100 股 × 110.76 USD（按参考价）/);
  // Without a stated market the single prefix match is offered, then any of today's replies picks it.
  const {market,...unmarked} = fields;
  const draft = evaluateProposal('A','分析师 A','我要买入anthropic 100股，参考价格110.76',sentAt,[],{},{intent:'proposal',fields:unmarked},choices);
  assert.deepEqual(draft.missing,['交易市场或标的代码']);
  for (const [reply,replyFields] of [
    ['ant',{}],
    ['ANT，模拟成交价110.76',{price:quote(110.76,'模拟成交价110.76')}],
    ['标的代码ant',{ticker:quote('ant','标的代码ant')}],
    ['就是这个',{}],
  ]) {
    const result = evaluateProposal('A','分析师 A',reply,sentAt,[],draft.fields,{intent:'proposal',fields:replyFields},choices);
    assert.deepEqual(result.missing,[],reply);
    assert.equal(result.body.recommendation.ticker,'ANT',reply);
  }
  // A Latin query must match whole words of the listing name.
  const partial = evaluateProposal('A','分析师 A','买入anthrop 美股 100股，参考价格110.76',sentAt,[],{},
    {intent:'proposal',fields:{...fields,securityName:quote('anthrop','anthrop')}},choices);
  assert.ok(partial.missing.length);
});

test('the market alone can resolve a named cross-listed stock without repeating the suggestion', () => {
  const {fields,missing} = parse('我想买入中国平安');
  assert.deepEqual(missing,['交易市场或标的代码']);
  const {body} = parse('港股',fields);
  assert.equal(body.recommendation.ticker,'02318.HK');
  assert.equal(body.recommendation.action,'buy');
  assert.ok(!Object.hasOwn(body.recommendation,'securityName'));
});

test('a converted ticker must match the draft issuer and cannot substitute another listing when unverified', () => {
  const text = '我说美股 COST';
  const draft = {securityName:'中芯国际',action:'buy'};
  const model = {intent:'proposal',fields:{ticker:{value:'COST',evidence:'美股 COST',requiresListing:true}}};
  assert.equal(proposalSecurityQuery(text,model,draft),'中芯国际');
  const result = evaluateProposal('A','测试',text,sentAt,[],draft,model,[{ticker:'00981.HK',market:'HK'}]);
  assert.equal(result.fields.ticker,undefined);
  assert.throws(()=>evaluateProposal('A','测试',text,sentAt,[],{ticker:'NVDA',action:'buy',market:'US'},model,[]),/未能.*核实新代码/);
});

test('an explicitly labeled acronym needs an exact US listing before reaching a proposal', () => {
  for (const ticker of ['A','AI','ADC']) {
    const text = `正式建议买入美股股票代码 ${ticker}`;
    const model = {intent:'proposal',fields:{ticker:{value:ticker,evidence:ticker,requiresListing:true},
      action:quote('buy','买入')}};
    const run = listings => evaluateProposal('A','测试',text,sentAt,[],{},model,listings);
    assert.equal(run([{ticker,market:'US'}]).body.recommendation.ticker,ticker);
    assert.equal(run([]).body,null);
    assert.equal(run([{ticker:'AAPL',market:'US'}]).body,null);
  }
});

test('draft prices support postposed roles and a complete compound currency', () => {
  const draft = {ticker:'600900.SH',market:'A',action:'buy',executionMode:'simulate',quantity:200};
  const text = '46.2是参考价，模拟成交用每股45.8元人民币。';
  const fields = {reference_price:quote(46.2,'46.2是参考价'),price:quote(45.8,'每股45.8元人民币'),
    currency:quote('CNY','45.8元人民币')};
  for (const reference of [fields.reference_price,quote(46.2,'46.2')]) {
    const result = interpret(text,{...fields,reference_price:reference},draft);
    assert.deepEqual(result.missing,[]);
    assert.equal(result.body.recommendation.reference_price,46.2);
    assert.deepEqual(result.body.simulation,{quantity:200,price:45.8,fee:0,direction:'buy'});
    assert.equal(result.fields.currency,'CNY');
  }
  assert.equal(interpret(text,{price:quote(45.8,'模拟成交用每股45.8元人民币')},draft).body.simulation.price,45.8);
  const swapped = interpret(text,{reference_price:fields.price,price:fields.reference_price},draft);
  assert.equal(swapped.fields.reference_price,undefined);
  assert.deepEqual(swapped.missing,['模拟成交价']);
  assert.throws(()=>interpret('模拟成交用每股45.8元人民币',{price:quote(45.8,'每股45.8元')},
    {...draft,ticker:'00700.HK',market:'HK'}),/币种/);
});

test('postposed price evidence must be current, exact, and unqualified', () => {
  const draft = {ticker:'600900.SH',market:'A',action:'buy',executionMode:'simulate',quantity:200};
  for (const [text,key,amount,evidence] of [
    ['46.2是参考价上限','reference_price',46.2,'46.2是参考价'],
    ['146.2是参考价','reference_price',46.2,'46.2是参考价'],
    ['-46.2是参考价','reference_price',46.2,'46.2是参考价'],
    ['昨天46.2是参考价','reference_price',46.2,'46.2是参考价'],
    ['41至46.2是参考价','reference_price',46.2,'46.2是参考价'],
    ['46.2是参考价吗？','reference_price',46.2,'46.2是参考价'],
    ['上次模拟成交用每股45.8元人民币','price',45.8,'每股45.8元人民币'],
    ['模拟成交用每股45.8元人民币以内','price',45.8,'每股45.8元人民币'],
    ['模拟成交用每股45.8元人民币','price',45.81,'每股45.8元人民币'],
  ]) {
    const result = interpret(text,{[key]:quote(amount,evidence)},draft);
    assert.equal(result.fields[key],undefined,text);
    assert.equal(result.body,null,text);
  }
});

test('issuer shorthand and listing suggestions require an unambiguous selection consistent with the draft', () => {
  const group = [
    {ticker:'000333.SZ',market:'A',name:'美的集团'},
    {ticker:'00300.HK',market:'HK',name:'美的集团'},
  ];
  const realEstate = {ticker:'03990.HK',market:'HK',name:'美的置业'};
  const other = {ticker:'600519.SH',market:'A',name:'贵州茅台'};
  const suggestions = [...group,realEstate].map(row => ({...row,suggestionOnly:true}));
  const draft = {securityName:'美的',action:'buy',quantity:100};
  const name = value => ({securityName:quote(value,value)});
  const code = value => ({ticker:quote(value,value)});
  const clarify = (text,fields,catalogue,priorCatalogue) => evaluateProposal(
    'A','analystA',text,sentAt,[],draft,{intent:'proposal',fields},catalogue,priorCatalogue);

  const onlySuggestion = clarify('美的',name('美的'),[suggestions[0]]);
  const bothMarkets = clarify('美的集团',name('美的集团'),group,suggestions);
  for (const result of [onlySuggestion,bothMarkets]) {
    assert.equal(result.fields.ticker,undefined);
    assert.equal(result.body,null);
  }
  for (const wrong of [realEstate,other]) {
    assert.throws(() => clarify('美的集团 '+wrong.ticker,{...name('美的集团'),...code(wrong.ticker)},group,suggestions),
      /不同的标的/);
  }
  assert.throws(() => clarify('贵州茅台 600519.SH',{...name('贵州茅台'),...code(other.ticker)},[other],suggestions),
    /前面提到的是「美的」/);
  const confirmed = clarify('000333.SZ',code('000333.SZ'),suggestions);
  assert.equal(confirmed.fields.ticker,group[0].ticker);
  assert.equal(confirmed.fields.quantity,100);
  assert.deepEqual(confirmed.missing,['模拟成交价']);
});

test('a first order with both an issuer and a code needs matching security master evidence', () => {
  const text = '买入美的集团 03990.HK 100股，模拟成交价3港元';
  const fields = {securityName:quote('美的集团','美的集团'),ticker:quote('03990.HK','03990.HK'),
    action:quote('buy','买入'),quantity:quote(100,'100股'),price:quote(3,'模拟成交价3港元')};
  const order = listings => evaluateProposal('A','analystA',text,sentAt,[],{},{intent:'proposal',fields},listings);
  assert.throws(() => order([]),/无法从证券主表核实/);
  assert.throws(() => order([
    {name:'美的集团',ticker:'00300.HK',market:'HK'},
    {name:'美的置业',ticker:'03990.HK',market:'HK',suggestionOnly:true},
  ]),/不同的标的/);
});
