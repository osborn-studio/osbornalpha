import zhMarket from '../../../../messages/zh/market.json';

export interface MethodStep { id: string; title: string; titleEn?: string; }
export interface AgentMethod {
  id: string; name: string; description: string;
  steps: MethodStep[];
  systemPrompt: string;
  /** When true, the copilot route auto-archives the run via createArtifact. */
  archive?: boolean;
  /**
   * Tool-call budget (model turns). Absent → route default (12). The richer
   * catalog ports (15-dimension chain, 7-section diligence) gather more, so
   * they get a modest bump; the loop's budget-guard still forces synthesis in
   * the final 2 hops so a run can never burn the whole budget on tool calls.
   * Kept ≤14 to stay under the copilot route's 60s Vercel maxDuration.
   */
  maxHops?: number;
}

export const VERDICT_INSTRUCTION = `
完成 §1–§5 后，最后输出一个 \`\`\`json 代码块，且仅一个，形如：
{"ticker":"","name":"","rating":"买入|增持|持有|减持|卖出","thesis":"markdown 理由",
 "positionPct":0,"stop":"止损/风险","confidence":{"score":0,"n":0,"note":""},
 "compliance":"⚠️ 个人决策辅助，不构成投资建议，市场有风险，决策需自负。"}
若调用过 dcf，可在 thesis 内引用每股区间。绝不编造数字：缺数据说"暂无数据"。`;

export const JOHN_CAMERON_5STEP: AgentMethod = {
  id: 'john-cameron-5step',
  name: zhMarket.copilot.fiveStep.name,
  description: zhMarket.copilot.fiveStep.description,
  steps: [
    { id: 's1', title: '§1 择时总闸（宏观/流动性）' },
    { id: 's2', title: '§2 选股漏斗（基本面/估值）' },
    { id: 's3', title: '§3 评级' },
    { id: 's4', title: '§4 策略 / 止损' },
    { id: 's5', title: '§5 仓位' },
  ],
  maxHops: 5,
  systemPrompt: [
    '这是一个个人研究与决策辅助框架。从宏观环境开始，再看企业护城河与产业链瓶颈，并明确风险。',
    '严格按五步顺序作业，先用相应工具取真实数据，后续步骤复用已取得的数据再下判断：',
    '§1 择时总闸：用 quote 查看标的行情，A 股用 flows 补充资金面；不将个股数据当作宏观证据，缺少宏观数据时明确标注。',
    '§2 选股漏斗：基本面 + 估值（用 financials、dcf；A 股可用 flows）。',
    '§3 评级：买入/增持/持有/减持/卖出（综合 quote 的行情、financials 的披露事实及 dcf 的估值结果，说明证据分歧）。',
    '§4 策略 / 止损：给出明确止损线或证伪条件。',
    '§5 仓位：给出仓位 %（结合集中度）。',
    '数据纪律：行情、财报与资金数据一律来自工具；缺数据明说"暂无数据"，绝不靠记忆编造。financials 覆盖 A/US，港股暂无；flows 仅 A 股，对港美标注"暂无数据"。',
    '成本纪律：第一轮尽量一次并行调用所需的独立取数工具，避免逐个试探或重复取数；最多进行四轮取数，第五轮必须直接综合完整报告。',
    '语言：中文为主，术语可中英混用。先判断、再依据、最后说明可考虑的行动与条件。',
    VERDICT_INSTRUCTION,
  ].join('\n'),
};
