#!/usr/bin/env node
// Feishu connector driver (integrations/feishu). Drives the REAL connector workflow the way a Feishu group does:
// normalised group messages go in through createFormalFeishuWorkflow().receive(); what the group would see comes
// out through sendMessage and the custom-bot webhook. The outside world is replaced at its edges only:
//   - formal site  -> a loopback HTTP server (export, scores/refresh, report upload, kline, search, simulation)
//   - Feishu       -> sendMessage capture + a fetch guard that records the custom-bot webhook POST and refuses every
//                     other non-loopback request (nothing is ever sent to a real Feishu group)
//   - LLM          -> canned extractWithModel/respondToChat (a real model cannot be driven offline: blocked, see SKILL.md)
//   - security master -> canned searchSecurity for the #351 code scenarios
// The Excel workbook itself is produced by the real Python generator (xlsx-report/run.py) in a venv.
//
// Usage: node --import tsx feishu-drive.mjs          (cwd = the checkout to verify, with node_modules; Node 22)
// Env:   OSB_FEISHU_ROOT   checkout to verify (default cwd)
//        OSB_FEISHU_PY     python with openpyxl + formulas (feishu.sh sets this up)
//        OSB_EVIDENCE_DIR  where results.json / the workbook copies go
// Exit code: 0 only if no check failed. Asserts the connector on main since #361 (e92367b3): an older head fails the #351 checks.
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const ROOT = resolve(process.env.OSB_FEISHU_ROOT ?? process.cwd());
const PY = process.env.OSB_FEISHU_PY;
const EVIDENCE = process.env.OSB_EVIDENCE_DIR ?? mkdtempSync(join(tmpdir(), 'osb-feishu-evidence-'));
mkdirSync(EVIDENCE, {recursive: true});
if (!PY || !existsSync(PY)) { console.error('feishu-drive: OSB_FEISHU_PY missing (run scripts/feishu.sh)'); process.exit(2); }
const feishu = file => join(ROOT, 'integrations/feishu', file);
const load = file => import(pathToFileURL(feishu(file)).href);
const {createFormalFeishuWorkflow} = await load('feishu-formal.mjs');

const OWNER = '11111111-2222-4333-8444-555555555555';
const CHAT = 'oc_verify_fixture', BOT = 'ou_verify_bot', PM = 'ou_verify_pm', ANALYST_A = 'ou_verify_analyst_a',
  ANALYST_B = 'ou_verify_analyst_b', VISITOR = 'ou_verify_visitor';
const TOKEN = 'loopback-verify-token-not-a-credential';
const HOOK = 'https://open.feishu.cn/open-apis/bot/v2/hook/verify-fixture-hook';
const REC_A = 'a0000002-0000-4000-8000-00000000000b';

const results = [];
function check(name, pass, detail = '') {
  results.push({name, status: pass ? 'pass' : 'fail', detail});
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${!pass && detail ? '\n      ' + detail : ''}`);
}
const text = value => typeof value === 'string' ? value : JSON.stringify(value);

// ---------- loopback formal site ----------
const exportFixture = () => ({ownerId: OWNER,
  analysts: [{key: 'analyst-a', analystId: 'x', displayName: 'analyst-a'}, {key: 'analyst-b', analystId: 'y', displayName: 'analyst-b'}],
  recommendations: [
    {id: REC_A, analystKey: 'analyst-a', ticker: '00991.HK', market: 'HK', action: 'buy', recommendedAt: '2026-11-26T02:00:00Z',
     createdAt: '2026-11-26T02:10:00Z', withdrawnAt: null, referencePrice: null, targetPrice: null, stopLoss: null, confidence: 70,
     horizon: null, rationale: null, adopted: true, decidedAt: '2026-11-26T02:10:00Z', score: null},
    {id: 'a0000003-0000-4000-8000-00000000000c', analystKey: 'analyst-a', ticker: '01810.HK', market: 'HK', action: 'buy',
     recommendedAt: '2026-11-24T01:00:00Z', createdAt: '2026-11-24T01:05:00Z', withdrawnAt: null, referencePrice: null,
     targetPrice: 30, stopLoss: null, confidence: 70, horizon: 'mid', rationale: '', adopted: false, decidedAt: null,
     score: {hit: true, score: 12.5, forward5dPct: 4.5, forward20dPct: null, forward60dPct: null}},
    {id: 'a0000003-0000-4000-8000-00000000000d', analystKey: 'analyst-b', ticker: 'NVDA', market: 'US', action: 'sell',
     recommendedAt: '2026-11-25T14:00:00Z', createdAt: '2026-11-25T14:01:00Z', withdrawnAt: '2026-11-25T15:00:00Z',
     referencePrice: 180, targetPrice: null, stopLoss: null, confidence: null, horizon: 'short', rationale: '到价',
     adopted: true, decidedAt: '2026-11-25T14:30:00Z', score: null}],
  trades: [{id: 'b0000001-0000-4000-8000-00000000000e', recommendationId: REC_A, analystKey: 'analyst-a', ticker: '00991.HK',
    direction: 'buy', price: 25.2, quantity: 100, fee: 5, currency: 'HKD', executedAt: '2026-11-26T02:10:00Z'}],
  positions: [{ticker: '00991.HK', shares: 100, avgCost: 25.25, realizedPnl: 0, currency: 'HKD', attributedOnly: true}]});

function bars() {  // one flat bar per calendar day for 400 days, so any report date has a close
  const out = [], end = Math.floor(Date.now() / 86400000) * 86400;
  for (let i = 400; i >= 0; i--) out.push({time: end - i * 86400 + 4 * 3600, close: 100});
  return out;
}

function startSite() {
  const site = {log: [], uploads: [], simulations: [], refreshFails: false, rejectUpload: false};
  const authed = req => req.headers.authorization === 'Bearer ' + TOKEN;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    site.log.push({method: req.method, path: url.pathname, query: url.search, authed: authed(req)});
    const json = (status, value) => { res.writeHead(status, {'content-type': 'application/json'}); res.end(JSON.stringify(value)); };
    const p = url.pathname;
    if (p.startsWith('/api/kline/')) return json(200, {bars: bars()});
    if (p === '/api/search') return json(200, {results: [{t: '00991.HK', n: '样本制造'}]});
    if (!authed(req)) return json(401, {error: 'unauthorized'});
    if (req.method === 'GET' && p === '/api/integrations/feishu/export') {
      return url.searchParams.get('owner') === OWNER ? json(200, exportFixture()) : json(403, {error: 'owner_mismatch'});
    }
    if (req.method === 'POST' && p === '/api/integrations/feishu/scores/refresh') {
      return site.refreshFails ? json(500, {error: 'refresh_failed'}) : json(200, {scored: 1, nextTicker: null});
    }
    if (req.method === 'PUT' && p.startsWith('/api/integrations/feishu/reports/')) {
      if (site.rejectUpload) return json(500, {error: 'storage_unavailable'});
      const name = decodeURIComponent(p.split('/').pop());
      site.uploads.push({name, body, type: req.headers['content-type']});
      return json(200, {path: '/analyst/report/files/' + name});
    }
    if (req.method === 'POST' && p === '/api/integrations/feishu/simulation') {
      const payload = JSON.parse(body.toString('utf8'));
      site.simulations.push(payload);
      const n = site.simulations.length;
      return json(200, {recommendationId: `91000000-0000-4000-8000-0000000000${10 + n}`,
        decisionId: `91000000-0000-4000-8000-0000000000${20 + n}`, tradeId: `91000000-0000-4000-8000-0000000000${30 + n}`});
    }
    return json(404, {error: 'not_found'});
  });
  server.listen(0, '127.0.0.1');
  return once(server, 'listening').then(() => {
    site.origin = 'http://127.0.0.1:' + server.address().port;
    site.close = () => new Promise(done => server.close(done));
    return site;
  });
}

// ---------- fetch guard: loopback passes, the fixture webhook is captured, everything else is refused ----------
const realFetch = globalThis.fetch;
const webhook = {posts: [], refused: []};
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input?.url ?? input));
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  if (url.href === HOOK) { webhook.posts.push(JSON.parse(init.body)); return Response.json({code: 0}); }
  webhook.refused.push(url.origin);
  throw Error('verify: refusing non-loopback request to ' + url.origin);
};

// ---------- scenario helpers ----------
function setup(site, {delivery = true, enabled = true, bindings = {}} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'osb-feishu-run-'));
  writeFileSync(join(dir, 'feishu-bindings.json'), JSON.stringify({chatId: CHAT, approverIds: [PM],
    analystBySender: {[ANALYST_A]: 'analyst-a', [ANALYST_B]: 'analyst-b'},
    analystNamesByRole: {'analyst-a': 'analyst-a', 'analyst-b': 'analyst-b'},
    analystAliasesByRole: {'analyst-a': ['示例分析师甲'], 'analyst-b': ['示例分析师乙']},
    simulationAccount: {id: OWNER, confirmed: true}, ...bindings}), {mode: 0o600});
  if (delivery) writeFileSync(join(dir, 'feishu-report-delivery.json'), JSON.stringify({mode: 'webhook', chatId: CHAT, url: HOOK}), {mode: 0o600});
  const env = {PATH: process.env.PATH, FEISHU_DATA_DIR: dir, FEISHU_RUNTIME_DIR: dir, FEISHU_SIMULATION_ORIGIN: site.origin,
    FEISHU_PUBLIC_SITE_URL: 'https://daoplatform.ai', FEISHU_MARKET_ORIGIN: site.origin,
    FEISHU_SIMULATION_INGEST_TOKEN: TOKEN, FEISHU_REPORT_PYTHON: PY, FEISHU_REPORT_OUT_DIR: join(dir, 'out'),
    FEISHU_REPORT_FX: 'HKD=0.85,USD=6.66', ...(enabled && {FEISHU_XLSX_REPORT_ENABLED: 'true'})};
  const messages = [];
  return {dir, env, messages, site,
    sendMessage: async message => { messages.push(message); return {messageId: 'om_sent_' + messages.length}; }};
}
let seq = 0;
const event = (senderId, content, extra = {}) => { seq += 1; return {eventId: 'event_v' + seq, messageId: 'om_v' + seq, chatId: CHAT,
  senderId, createdAt: new Date().toISOString(), text: content, directedToBot: true, ...extra}; };
const waitFor = async (predicate, ms = 150000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await predicate()) return true; await new Promise(r => setTimeout(r, 250)); }
  return false;
};
const open = (s, extra = {}) => createFormalFeishuWorkflow({env: s.env, sendMessage: s.sendMessage,
  extractWithModel: async () => { throw Error('unexpected model extraction'); },
  respondToChat: async () => { throw Error('unexpected chat model call'); },
  searchSecurity: async () => { throw Error('unexpected security search'); }, ...extra});
const sheetNames = file => JSON.parse(execFileSync(PY, ['-c',
  'import sys,json,openpyxl;print(json.dumps(openpyxl.load_workbook(sys.argv[1]).sheetnames,ensure_ascii=False))', file], {encoding: 'utf8'}));
const noteCells = file => execFileSync(PY, ['-c',
  'import sys,openpyxl;ws=openpyxl.load_workbook(sys.argv[1])["说明"];print("\\n".join(" ".join(str(c) for c in r if c) for r in ws.iter_rows(values_only=True)))', file], {encoding: 'utf8'});
const cards = () => webhook.posts.filter(p => p.msg_type === 'interactive');
const buttonLabels = card => card.card.body.elements.filter(e => e.tag === 'button').map(e => e.text.content);
const reset = site => { site.log.length = 0; site.uploads.length = 0; site.simulations.length = 0; webhook.posts.length = 0; };

// One report run: send `content` as `sender`, wait for the custom-bot card, return what happened.
async function reportRun(site, content, {sender = PM, ...options} = {}) {
  reset(site);
  const s = setup(site, options);
  const flow = open(s);
  const e = event(sender, content);
  const accepted = flow.receive(e);
  await flow.drain();
  const arrived = await waitFor(() => webhook.posts.length > 0 && (options.expectNoCard ? true : cards().length > 0));
  const run = {s, flow, e, accepted, arrived, uploadsAtCard: site.uploads.length};
  return run;
}
const finish = async run => { await run.flow.close(); rmSync(run.s.dir, {recursive: true, force: true}); };

async function drive() {
  const site = await startSite();
  try {
    // ---- 1. 「导出报表」: workbook generated, stored on the formal site, card posted, workflow stays silent ----
    {
      const run = await reportRun(site, '导出报表');
      const card = cards()[0];
      const upload = site.uploads[0];
      check('export command → one workbook uploaded with the ingest token and xlsx content type',
        run.arrived && site.uploads.length === 1 && upload?.type?.includes('spreadsheetml') && upload.body.subarray(0, 2).toString() === 'PK' &&
        site.log.filter(l => l.method === 'PUT').every(l => l.authed), JSON.stringify(site.log.map(l => l.method + ' ' + l.path)));
      const names = upload ? (() => { const f = join(EVIDENCE, 'feishu-export.xlsx'); writeFileSync(f, upload.body); return sheetNames(f); })() : [];
      check('workbook has summary, Trade, 建议台账 and 说明 sheets', ['summary', 'Trade', '建议台账', '说明'].every(n => names.includes(n)), JSON.stringify(names));
      const destinations = card?.card.body.elements.filter(e => e.tag === 'button').map(e => e.behaviors[0].default_url);
      check('card to the custom bot: title, 下载 Excel + 打开正式站 buttons on the public site',
        card && card.card.header.title.content.startsWith('飞书模拟组合报告') && buttonLabels(card).join() === '下载 Excel,打开正式站' &&
        destinations[0] === 'https://daoplatform.ai/analyst/report/files/' + upload?.name &&
        destinations[1] === 'https://daoplatform.ai/analyst',
        card ? JSON.stringify(buttonLabels(card)) : 'no card');
      const market = site.log.filter(l => l.path.startsWith('/api/kline/') || l.path === '/api/search');
      check('daily bars and security names stay on the local fixture and carry no connector token',
        market.some(l => l.path.startsWith('/api/kline/')) && market.some(l => l.path === '/api/search') &&
        market.every(l => !l.authed));
      const order = site.log.filter(l => /scores\/refresh|feishu\/export/.test(l.path)).map(l => l.path.split('/').pop());
      check('scores are refreshed before the formal export is read (#348)', order[0] === 'refresh' && order.includes('export'), order.join(','));
      check('the request is answered by the workbook only: no workflow reply, no proposal, nothing refused by the guard',
        run.s.messages.length === 0 && run.flow.view().proposals.length === 0 && webhook.refused.length === 0 && run.accepted?.accepted === true,
        JSON.stringify({messages: run.s.messages.map(m => m.text), refused: webhook.refused}));
      // redelivery of the same Feishu event must not start a second run
      const before = site.uploads.length;
      run.flow.receive(run.e);
      await new Promise(r => setTimeout(r, 1500));
      check('redelivered event does not generate a second workbook', site.uploads.length === before, `uploads ${before} → ${site.uploads.length}`);
      await finish(run);
    }

    // ---- 2. score refresh failure: card still goes out and the 说明 sheet says the saved scores were used ----
    {
      site.refreshFails = true;
      const run = await reportRun(site, '导出报表');
      site.refreshFails = false;
      const f = join(EVIDENCE, 'feishu-refresh-failed.xlsx');
      if (site.uploads[0]) writeFileSync(f, site.uploads[0].body);
      check('score refresh failure still sends the workbook, with the 说明 note about saved scores',
        run.arrived && cards().length === 1 && site.uploads[0] && /评分沿用正式站上次保存的结果/.test(noteCells(f)), `cards ${cards().length}`);
      await finish(run);
    }

    // ---- 3. formal site refuses the workbook: no card with a dead download link ----
    {
      site.rejectUpload = true;
      const run = await reportRun(site, '导出报表', {expectNoCard: true});
      await new Promise(r => setTimeout(r, 3000));
      site.rejectUpload = false;
      check('a failed upload posts no 下载 Excel card', cards().length === 0, `cards ${cards().length}`);
      await finish(run);
    }

    // ---- 4. #350: report requests of any wording get the workbook ----
    const wordings = [
      ['analyst', ANALYST_A, '生成一份报告'],                 // regex fast path
      ['PM', PM, '帮我出一份全组分析报告'],                    // regex fast path, longer wording
      ['PM', PM, '看看全组的分析报告'],                        // not matched by the fast path: reaches the workflow
    ];
    for (const [who, sender, content] of wordings) {
      const name = `「${content}」from a bound ${who} → the Excel workbook card`;
      const run = await reportRun(site, content, {sender});
      check(name, run.arrived && cards().length === 1 && site.uploads.length === 1 && run.s.messages.length === 0 &&
        !site.log.some(l => l.path.endsWith('/overview')), `cards ${cards().length} uploads ${site.uploads.length} messages ${JSON.stringify(run.s.messages.map(m => m.text))}`);
      await finish(run);
    }
    {
      const name = 'text group report is retired: a report request never reads /overview or posts a text report';
      const run = await reportRun(site, '生成一份报告', {sender: PM});
      check(name, !site.log.some(l => l.path.endsWith('/overview')) && webhook.posts.every(p => p.msg_type === 'interactive'), JSON.stringify(webhook.posts.map(p => p.msg_type)));
      await finish(run);
    }
    {
      const name = 'a group member who is not a bound analyst or PM gets a refusal and no workbook';
      reset(site);
      const s = setup(site), flow = open(s);
      flow.receive(event(VISITOR, '看看全组的分析报告'));
      await flow.drain();
      await new Promise(r => setTimeout(r, 1500));
      check(name, site.uploads.length === 0 && webhook.posts.length === 0 && s.messages.at(-1)?.text === '群报表仅限本群已绑定的分析师和 PM 导出。', JSON.stringify(s.messages.map(m => m.text)));
      await finish({flow, s});
    }
    {
      const name = 'report requests with the workbook switched off answer 群报表暂未开启。 and read nothing';
      reset(site);
      const s = setup(site, {enabled: false}), flow = open(s);
      flow.receive(event(PM, '看看全组的分析报告'));
      await flow.drain();
      check(name, s.messages.at(-1)?.text === '群报表暂未开启。' && site.log.length === 0 && webhook.posts.length === 0, JSON.stringify(s.messages.map(m => m.text)));
      await finish({flow, s});
    }

    // ---- 5. #351: PM approvals the group already gave (canned model; real model blocked) ----
    const order = (name, code, tickerName) => `建议｜分析师：${name}｜${code}｜加仓｜100股｜模拟成交价：40港元`;
    const quote = (value, evidence = String(value)) => ({value, evidence});
    const canned = new Map([
      [order('示例分析师甲', '01810.HK'), {intent: 'proposal', fields: {ticker: quote('01810.HK'), action: quote('add', '加仓'),
        analyst: quote('analyst-a', '分析师：示例分析师甲'), quantity: quote(100, '100股'), price: quote(40, '模拟成交价：40港元')}}],
      [order('示例分析师甲', '00700.HK'), {intent: 'proposal', fields: {ticker: quote('00700.HK'), action: quote('add', '加仓'),
        analyst: quote('analyst-a', '分析师：示例分析师甲'), quantity: quote(100, '100股'), price: quote(40, '模拟成交价：40港元')}}],
    ]);
    const extractWithModel = async ({text: t}) => canned.get(t) ?? {intent: 'other', fields: {}};
    const submit = (flow, code, id) => flow.receive(event(ANALYST_A, order('示例分析师甲', code)));
    const approvalFlow = async () => { reset(site); const s = setup(site, {delivery: false, enabled: false});
      return {s, flow: open(s, {extractWithModel, respondToChat: async () => '我在。', searchSecurity: async () => [], wake: () => {}})}; };
    const names = {
      single: 'a bare PM 同意 approves the only pending summary and names it (#351)',
      list: 'with two pending summaries a bare 同意 lists them and registers nothing (#351)',
      number: '同意 2 as a reply to that list approves only the second summary (#351)',
      reject: 'PM 不同意 closes the summary with the reason; a later 同意 cannot register it (#351)',
    };
    {
      const {s, flow} = await approvalFlow();
      submit(flow, '01810.HK'); await flow.drain();
      const summaries = s.messages.length;
      flow.receive(event(PM, '同意')); await flow.drain();
      check(names.single, summaries === 1 && site.simulations.length === 1 && s.messages.some(m => /已收到你的确认（.*01810\.HK/.test(m.text)),
        JSON.stringify({sims: site.simulations.length, messages: s.messages.map(m => m.text.slice(0, 80))}));
      await finish({flow, s});
    }
    {
      const {s, flow} = await approvalFlow();
      submit(flow, '01810.HK'); submit(flow, '00700.HK'); await flow.drain();
      flow.receive(event(PM, '同意')); await flow.drain();
      const list = s.messages.at(-1);
      check(names.list, /本群待确认 2 条/.test(list.text) && /同意 序号/.test(list.text) && site.simulations.length === 0, list.text.slice(0, 160));
      const listId = 'om_sent_' + s.messages.length;
      flow.receive(event(PM, '同意 2', {parentId: listId, directedToBot: false})); await flow.drain();
      const sim = site.simulations[0];
      check(names.number, site.simulations.length === 1 && /00700/.test(text(sim)) && !/01810/.test(text(sim)), JSON.stringify(site.simulations.map(x => text(x).slice(0, 120))));
      await finish({flow, s});
    }
    {
      const {s, flow} = await approvalFlow();
      submit(flow, '01810.HK'); await flow.drain();
      flow.receive(event(PM, '不同意，价格太高', {parentId: 'om_sent_1', directedToBot: false})); await flow.drain();
      const closed = s.messages.at(-1).text;
      flow.receive(event(PM, '同意', {parentId: 'om_sent_1', directedToBot: false})); await flow.drain();
      check(names.reject, /PM 未同意这条建议/.test(closed) && /PM 意见：价格太高/.test(closed) && site.simulations.length === 0 &&
        /已被驳回/.test(s.messages.at(-1).text), JSON.stringify(s.messages.map(m => m.text.slice(0, 60))));
      await finish({flow, s});
    }
    // ---- 6. #351: codes the group already gave are not asked for again (canned model + canned security master) ----
    const first = '请为我买入zedwave 32股，参考价格12.25';
    const demoModel = new Map([
      [first, {intent: 'proposal', fields: {action: quote('buy', '买入'), securityName: quote('zedwave'), quantity: quote(32, '32股'),
        reference_price: quote(12.25, '参考价格12.25')}}],
      ['zed', {intent: 'other', fields: {}}],                 // the model reads the bare code as chat
      ['就是这个', {intent: 'other', fields: {}}],
    ]);
    const demoListing = {ticker: 'ZED', market: 'US', name: 'Zedwave Demo Class A Common Stock', suggestionOnly: true};
    const codeFlow = async searchSecurity => { reset(site); const s = setup(site, {delivery: false, enabled: false});
      return {s, flow: open(s, {extractWithModel: async ({text: t}) => demoModel.get(t) ?? {intent: 'other', fields: {}},
        respondToChat: async () => '我在。', searchSecurity})}; };
    for (const reply of ['zed', '就是这个']) {
      const {s, flow} = await codeFlow(async query => query === 'zedwave' ? [demoListing] : []);
      flow.receive(event(ANALYST_A, first)); await flow.drain();
      const asked = s.messages.at(-1)?.text ?? '';
      flow.receive(event(ANALYST_A, reply, {parentId: 'om_sent_' + s.messages.length})); await flow.drain();
      const summary = s.messages.at(-1)?.text ?? '';
      check(`「${reply}」 under the bot's candidate list completes the draft at the reference price, no second question (#351)`,
        /你指哪一只/.test(asked) && /ZED（Zedwave Demo Class A Common Stock） · US · 买入/.test(summary) &&
        /32 股 × 12\.25 USD（按参考价）/.test(summary) && flow.view().proposals.length === 1,
        JSON.stringify(s.messages.map(m => m.text.slice(0, 120))));
      await finish({flow, s});
    }
    {
      let calls = 0;
      const {s, flow} = await codeFlow(async () => { calls += 1; throw Error('verify: security master offline'); });
      const quiet = console.error; console.error = () => {};
      demoModel.set('ZED 持有', {intent: 'proposal', fields: {action: quote('hold', '持有'), securityName: quote('ZED')}});
      try { flow.receive(event(ANALYST_A, 'ZED 持有')); await flow.drain(); } finally { console.error = quiet; }
      const answer = s.messages.at(-1)?.text ?? '';
      check('a security lookup that fails twice is retried once, then reported instead of asking for the market (#351)',
        calls === 2 && /证券主表这次没有响应/.test(answer) && !/补充上市市场/.test(answer), JSON.stringify({calls, answer: answer.slice(0, 160)}));
      await finish({flow, s});
    }
    check('nothing left the machine: the guard refused no non-loopback request', webhook.refused.length === 0, JSON.stringify(webhook.refused));
  } finally {
    await site.close();
    globalThis.fetch = realFetch;
  }
}

try { await drive(); } catch (error) {
  check('driver ran to completion', false, String(error?.stack ?? error).slice(0, 600));
}
const sha = (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], {cwd: ROOT, encoding: 'utf8'}).trim(); } catch { return null; } })();
writeFileSync(join(EVIDENCE, 'feishu-results.json'), JSON.stringify({checkout: ROOT, sha, results}, null, 1));
const count = status => results.filter(r => r.status === status).length;
console.log(`\nfeishu: ${count('pass')} passed, ${count('fail')} failed, checkout ${sha?.slice(0, 12)}; evidence ${EVIDENCE}`);
process.exit(count('fail') ? 1 : 0);
