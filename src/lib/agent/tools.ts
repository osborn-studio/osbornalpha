import {livePack} from './packs/live';
import {industryPack} from './packs/industry';
import {SIC_METRICS} from '@/lib/industry/read';
import {secEnabled} from '@/lib/securities/us-scopes';
import {SOURCE_CATALOG} from '@/lib/sources/catalog';
import type {ViewerLevel} from '@/lib/sources/audience';
import {macroPack} from './packs/macro';
import type {HandleRegistry} from '@/lib/copilot/evidence-pack';
import {factsPack} from './packs/facts';
import type {DataDomain,SourceId} from '@/lib/sources/catalog';
import { callApi } from './data-client';
import { createDecision, getPortfolio, listDecisions } from '@/lib/portfolio/store';
import { parseDecisionInput } from '@/lib/portfolio/validate';
import { classifyMarket } from '@/lib/utils';
import { createArtifact } from '@/lib/portfolio/artifacts-store';
import { reviewEarningsQuality } from '@/lib/research/earnings-quality';

// TOPICS ↓
import { topicsEnabled } from '@/lib/topics/flags';
import { topicDossierTool } from '@/lib/topics/copilot';
// TOPICS ↑

export interface ToolCtx { handles?:HandleRegistry; viewer?:ViewerLevel; asOf?:string; origin: string; cookie?: string | null; }
export interface AgentTool {
  name: string;
  sources: readonly {source:SourceId;domain?:DataDomain}[];
  description: string;
  category: '行情' | '研究' | '估值' | '资金';
  inputSchema: Record<string, unknown>;
  aShareOnly?: boolean;
  handler: (args: any, ctx: ToolCtx) => Promise<unknown>;
}

const tickerSchema = {
  type: 'object',
  properties: { ticker: { type: 'string', description: '如 00700.HK / 600519.SH / NVDA' } },
  required: ['ticker'],
} as const;

const using = (domain: DataDomain | undefined, ...sources: SourceId[]) => sources.map(source => ({source,domain}));
const enc = encodeURIComponent;

export const TOOLS: AgentTool[] = [
  { name: 'review_earnings_quality', sources: [], category: '研究',
    description: '财报质量候选：读取有来源的两期全年事实JSON，确定性计算现金转化、净利率、变动和前置数值Thesis条件。与OsbornModel同一固定内核。不是ticker取数、PDF抽取、完整研报或投资建议；缺事实不得编造；返回来源与不可比原因。不联网、不保存、不交易。',
    inputSchema: {type:'object',additionalProperties:false,properties:{input_json:{type:'string',maxLength:131072,description:'完整QualityInput JSON：schemaVersion="1",entity,asOf,periods{current/prior:{start,end}},sources[{id,title,url,filedAt}],facts[{id,metric(revenue|net_income|operating_cash_flow|capex),role(actual|estimate),value,entity,period,currency,unit(ones|thousands|millions),basis,sourceId,locator}],thesis[{id,text,createdAt,rule?:{metric(cash_conversion|net_margin),operator(gte|lte),threshold}}]。不自动补缺值。'}},required:['input_json']},
    handler: async (a)=>reviewEarningsQuality(a.input_json) },
  { name: 'search', sources: secEnabled() ? using('security_master','sec','tushare','eastmoney','twse','tpex') : using('security_master','tushare','nasdaq','sp-global','eastmoney','twse','tpex'), category: '行情',
    description: '按名称或代码解析股票 → ticker。当 ticker 不确定时先调用。',
    inputSchema: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] },
    handler: async (a, c) => livePack('search',await callApi(c, `/api/search?q=${enc(a.q)}`),c.handles) },
  { name: 'quote', sources: using('quote','eastmoney','sina','tencent','twse','datagateway','eodhd'), category: '行情',
    description: '实时行情：价格、涨跌幅、PE/PB。A/HK/US。',
    inputSchema: tickerSchema,
    handler: async (a, c) => livePack('quote',await callApi(c, `/api/quote/${enc(a.ticker)}`),c.handles) },
  { name: 'industry_metrics', category: '研究', sources: using('industry_classification','sec'),
    description: '读取当前生效的美股 SIC 行业聚合指标。',
    inputSchema: {type:'object',properties:{scheme:{type:'string',enum:['sic']},code:{type:'string'},metric:{type:'string',enum:SIC_METRICS}},required:['scheme','code','metric']},
    handler: (a,c)=>industryPack(a,c) },
  { name: 'macro_series', category: '研究',
    sources: using('macro_series',...SOURCE_CATALOG.filter(s=>s.capabilities.some(c=>c.domain==='macro_series')).map(s=>s.id)),
    description: '按序列编号读取最近的宏观观测，默认 8 期，最多 24 期。',
    inputSchema: {type:'object',properties:{series_id:{type:'string'},periods:{type:'integer',minimum:1,maximum:24}},required:['series_id']},
    handler: (a,c)=>macroPack(a,c) },
  { name: 'financials', sources: using('financial_facts','sec','tushare'), category: '研究',
    description: '最近 5 个财年三张报表 + 最近 4 个披露期，仅提供可引用的原始事实；A/US；港股暂无；被裁期数见 clipped。',
    inputSchema: tickerSchema,
    handler: async (a, c) => factsPack('financials',await callApi(c, `/api/companies/${enc(a.ticker)}/packet`),c.handles) },
  { name: 'flows', sources: using(undefined,'tushare'), category: '资金', aShareOnly: true,
    description: '资金流：北向持股、涨跌停。仅 A 股。',
    inputSchema: tickerSchema,
    handler: async (a, c) => livePack('flows',await callApi(c, `/api/flows/${enc(a.ticker)}`),c.handles) },
  { name: 'holders', sources: using(undefined,'tushare'), category: '研究', aShareOnly: true,
    description: '股东 / 机构持仓变动。仅 A 股。',
    inputSchema: tickerSchema,
    handler: async (a, c) => livePack('holders',await callApi(c, `/api/holders/${enc(a.ticker)}`),c.handles) },
  { name: 'calendar', sources: using('filing_calendar','tushare'), category: '研究', aShareOnly: true,
    description: '事件日历：财报日、分红、解禁等。仅 A 股。',
    inputSchema: tickerSchema,
    handler: async (a, c) => livePack('calendar',await callApi(c, `/api/calendar/${enc(a.ticker)}`),c.handles) },
  { name: 'kline', sources: using('kline_daily','eastmoney','sina','tencent','twse','tpex','datagateway'), category: '行情',
    description: '最近一根 K 线的开高低收。A/HK/US。',
    inputSchema: tickerSchema,
    handler: async (a, c) => livePack('kline',await callApi(c, `/api/kline/${enc(a.ticker)}`),c.handles) },
  { name: 'dcf', sources: using('financial_facts','sec','tushare'), category: '估值',
    description: 'DCF 估值的原始披露事实输入，不提供估值结果。',
    inputSchema: {
      type: 'object',
      properties: { ticker: { type: 'string' }, overrides: { type: 'object', description: '可选假设覆盖：wacc/terminalG/forecastYears…' } },
      required: ['ticker'],
    },
    handler: async (a, c) => factsPack('dcf',await callApi(c, `/api/dcf/${enc(a.ticker)}`, {
      method: 'POST', body: JSON.stringify({ overrides: a.overrides ?? {} }) }),c.handles) },
  { name: 'record_decision', sources: [], category: '研究',
    description: '把一次买卖判断写入决策记录，用于归因复盘。须先向用户口头确认再调用——不要在用户未明确同意前记录。',
    inputSchema: {
      type: 'object',
      properties: {
        ticker: { type: 'string', description: '如 00700.HK / 600519.SH / NVDA' },
        action: { type: 'string', enum: ['buy', 'sell', 'trim', 'add', 'hold', 'pass'] },
        thesis: { type: 'string', description: '决策理由' },
        confidence: { type: 'number', description: '置信度 0-100' },
        target_price: { type: 'number' },
        stop_loss: { type: 'number' },
      },
      required: ['ticker', 'action', 'thesis'],
    },
    handler: async (a) => {
      const parsed = parseDecisionInput({
        ticker: a.ticker,
        market: classifyMarket(a.ticker),
        action: a.action,
        thesis: a.thesis,
        confidence: a.confidence,
        target_price: a.target_price,
        stop_loss: a.stop_loss,
        source_type: 'copilot',
      });
      if (!parsed.ok) return { error: parsed.error };
      const decision = await createDecision(parsed.value);
      return { ok: true, decision_id: decision.id, summary: `${decision.ticker} ${decision.action} 已记录` };
    } },
  { name: 'get_portfolio', sources: [], category: '研究',
    description: '查看当前持仓与未平仓决策，用于判断集中度/是否已持仓。',
    inputSchema: { type: 'object', properties: {} },
    handler: async () => {
      const [{ positions, totals }, openDecisions] = await Promise.all([
        getPortfolio(),
        listDecisions({ status: 'open' }),
      ]);
      return {
        positions: positions.map((p) => ({ ticker: p.ticker, shares: p.shares, avg_cost: p.avg_cost, realized_pnl: p.realized_pnl })),
        open_decisions: openDecisions.map((d) => ({ ticker: d.ticker, action: d.action, target_price: d.target_price, stop_loss: d.stop_loss, confidence: d.confidence })),
        totals,
      };
    } },
  { name: 'save_artifact', sources: [], category: '研究',
    description: '把一份完成的长报告（如深度研究）存档，供后续在「我的研究档案」查阅。长报告完成后调用存档。',
    inputSchema: {
      type: 'object',
      properties: {
        skill_id: { type: 'string', description: '产出该报告的方法/技能 id' },
        title: { type: 'string' },
        content_md: { type: 'string', description: '报告正文（markdown）' },
        ticker: { type: 'string' },
      },
      required: ['skill_id', 'title', 'content_md'],
    },
    handler: async (a) => {
      const artifact = await createArtifact({
        skill_id: a.skill_id, title: a.title, content_md: a.content_md, ticker: a.ticker ?? null,
      });
      return { ok: true, artifact_id: artifact.id };
    } },
  // TOPICS ↓
  ...(topicsEnabled() ? [topicDossierTool] : []),
  // TOPICS ↑
];

export const TOOLS_BY_NAME: Record<string, AgentTool> = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

/** Anthropic tool-use schema array. */
export const TOOL_DEFS = TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));

/** OpenAI function-calling schema array (for the openai-compat toolChat path). */
export const OPENAI_TOOL_DEFS = TOOLS.map((t) => ({ name: t.name, description: t.description, parameters: t.inputSchema }));
