import { isUuid } from '../../src/lib/portfolio/validate.ts';
import { createFeishuChatResponder, createFeishuLlmExtractor, feishuPriorityModel } from './feishu-llm.mjs';
import {createFormalReader} from './feishu-formal-read.mjs';
import {makeReportSender, readReportDelivery} from './feishu-report-delivery.mjs';
import { createFormalSync } from './feishu-formal-api.mjs';
import { openFeishuRuntime, readFeishuBindings } from './feishu-runtime.mjs';
import { validateAnalystAliases } from './feishu-pairing.mjs';
import {approvedPromptPath,createPublishedPromptReader,feishuDataDirectory} from './feishu-prompt.mjs';
import {startFeishuModelWarmth} from './feishu-model-warmth.mjs';
import {createFeishuNavigation} from './feishu-navigation.mjs';
import {createSiteLinks, withSiteLinks} from './feishu-shared-link.mjs';
import {createXlsxReporter} from './feishu-xlsx-report.mjs';

export function createFormalFeishuWorkflow({sendMessage,wake,env = process.env,extractWithModel,respondToChat,searchSecurity} = {}) {
  const directory = feishuDataDirectory(env);
  const config = readFeishuBindings(directory);
  const syncFormal = createFormalSync(env);
  const modelOptions = {readPrompt:createPublishedPromptReader(approvedPromptPath(directory),env),allowCloudFallback:true,
    onFallback:({component,success,reason,source,status}) => console.info(source!=='priority' ? '飞书模型备用调用' :
      reason==='MODEL_SLOW' ? '飞书优先模型较慢，已采用本地模型' : '飞书优先模型不可用，已改用本地模型',
      component,reason,...(status ? [status] : []),success ? '成功' : '失败')};
  try {
    const priority = feishuPriorityModel(env);
    if (priority) console.info('飞书优先模型已启用',priority.model,priority.effort);
  } catch { console.error('飞书优先模型配置无效，继续使用本地模型。'); }
  const extractor = extractWithModel ?? createFeishuLlmExtractor(env,{...modelOptions,formalTrades:true});
  const chat = respondToChat ?? createFeishuChatResponder(env,modelOptions);
  if (!syncFormal || !extractor || !config.chatId || config.simulationAccount?.confirmed !== true ||
      !isUuid(config.simulationAccount.id) || !Array.isArray(config.approverIds) || !config.approverIds.length ||
      !Object.keys(config.analystBySender ?? {}).length) {
    throw Error('请完成正式连接器的模型、接入地址、模拟账户、分析师和审批人绑定。');
  }
  validateAnalystAliases(config);
  let reportConfig;
  try { reportConfig=readReportDelivery(directory); } catch {
    console.error('正式查询的群播报配置无效，请重新配置后重启连接器。');
  }
  const queryFormal=reportConfig?.chatId===config.chatId ? createFormalReader(env) : undefined;
  // Site links in every reply open as the simulation account once FEISHU_SHARED_LOGIN_URL is set.
  const send = withSiteLinks(makeReportSender(sendMessage,reportConfig),createSiteLinks(env));
  // The group's report is the Excel/多维表格 workbook, posted by the group's custom bot. 「@助手 导出报表」
  // and 「@助手 生成报告」 start it before any model reply; other wordings the workflow reads as a group
  // report request it through requestWorkbook.
  const xlsx = env.FEISHU_XLSX_REPORT_ENABLED === 'true' ? createXlsxReporter({directory,env}) : null;
  const requestWorkbook = xlsx ? event => xlsx.request(event,readFeishuBindings(directory)) : undefined;
  const workflow = openFeishuRuntime(directory,{assistantEnv:env,wake,navigation:createFeishuNavigation(env),sendMessage:send,
    queryFormal,syncFormal,extractWithModel:extractor,respondToChat:chat,
    ...(searchSecurity && {searchSecurity}),...(requestWorkbook && {requestWorkbook})});
  const stopWarmth = startFeishuModelWarmth(env);
  const close = () => { stopWarmth(); return workflow.close(); };
  const receive = event => xlsx?.handle(event,readFeishuBindings(directory)) ? {accepted:true} : workflow.receive(event);
  if (wake) return {...workflow,receive,close,drainBackground:workflow.tickRecaps};
  if (env.OSBORN_FEISHU_LOCAL_ASSISTANT === 'true') {
    return {...workflow,receive,close,async drainBackground() {
      await Promise.all([workflow.drainChat(),workflow.drainDemo(),workflow.drainMembership(),workflow.tickRecaps()]);
    }};
  }
  return {...workflow,receive,close,...(chat && {drainBackground:workflow.drainChat})};
}
