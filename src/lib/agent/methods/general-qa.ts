import zhMarket from '../../../../messages/zh/market.json';
import type { AgentMethod } from './john-cameron-5step';

export const GENERAL_QA: AgentMethod = {
  id: 'general-qa',
  ...zhMarket.copilot.generalQa,
  steps: [],
  archive: true,
  systemPrompt: [
    '直接回答用户的研究问题，不强制使用固定分析框架或给出交易评级。',
    '涉及具体行情或财务数据时，先用可用的只读工具核实。区分事实与判断，缺数据时说明缺口，不编造数字。',
    '不得写入决策记录；回答由系统存档，不自行调用存档工具。',
  ].join('\n'),
};
