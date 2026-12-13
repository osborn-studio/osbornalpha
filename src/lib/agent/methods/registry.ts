import enMarket from '../../../../messages/en/market.json';
import zhMarket from '../../../../messages/zh/market.json';
import type { AgentMethod } from './john-cameron-5step';
import { JOHN_CAMERON_5STEP } from './john-cameron-5step';
import { HIPHON_PM_DEEPDIVE } from './hiphon-pm-deepdive';
import { BOTTLENECK_PICKER } from './bottleneck-picker';
import { INDUSTRY_CHAIN } from './industry-chain';
import { COMPANY_DILIGENCE } from './company-diligence';
import { GENERAL_QA } from './general-qa';

/** Executable AgentMethods keyed by id — resolved by the copilot route from methodId. */
export const AGENT_METHODS: Record<string, AgentMethod> = {
  [GENERAL_QA.id]: GENERAL_QA,
  [COMPANY_DILIGENCE.id]: COMPANY_DILIGENCE,
  [JOHN_CAMERON_5STEP.id]: JOHN_CAMERON_5STEP,
  [HIPHON_PM_DEEPDIVE.id]: HIPHON_PM_DEEPDIVE,
  [BOTTLENECK_PICKER.id]: BOTTLENECK_PICKER,
  [INDUSTRY_CHAIN.id]: INDUSTRY_CHAIN,
};

export const COPILOT_QUESTION_METHOD_IDS = [GENERAL_QA.id, COMPANY_DILIGENCE.id, JOHN_CAMERON_5STEP.id];
export const DCF_METHOD_ID = 'dcf-valuation';
export const DCF_TOOL_NAME = 'dcf';

const copyKeys = new Map([
  [GENERAL_QA.id, 'generalQa'],
  [COMPANY_DILIGENCE.id, 'companyDiligence'],
  [JOHN_CAMERON_5STEP.id, 'fiveStep'],
  [HIPHON_PM_DEEPDIVE.id, 'deepDive'],
  [BOTTLENECK_PICKER.id, 'bottleneckPicker'],
  [INDUSTRY_CHAIN.id, 'industryChain'],
  [DCF_METHOD_ID, 'dcf'],
] as const);

export function localizeMethod<T extends { id: string; name: string; description: string }>(method: T, locale: string): T {
  const key = copyKeys.get(method.id);
  if (!key) return method;
  return { ...method, ...(locale === 'en' ? enMarket : zhMarket).copilot[key] };
}

export interface SkillMethod {
  id: string;
  name: string;
  description: string;
  icon: string;
  href: string;
}

const presentation = new Map([
  [JOHN_CAMERON_5STEP.id, { icon: '🧭' }],
  [HIPHON_PM_DEEPDIVE.id, { icon: '🔬' }],
  [COMPANY_DILIGENCE.id, { icon: '🏢' }],
  [BOTTLENECK_PICKER.id, { icon: '🔭', href: '/intel' }],
  [INDUSTRY_CHAIN.id, { icon: '🕸', href: '/intel' }],
]);

export const METHODS: SkillMethod[] = [
  ...Object.values(AGENT_METHODS).map(({ id, name, description }) => ({
    id,
    name,
    description,
    icon: presentation.get(id)?.icon ?? '◇',
    href: presentation.get(id)?.href ?? `/copilot?method=${id}`,
  })),
  {
    id: DCF_METHOD_ID,
    ...zhMarket.copilot.dcf,
    icon: '🧮',
    href: '/tools/dcf',
  },
];

const legacyMethodPrefixes = new Map([
  [HIPHON_PM_DEEPDIVE.id, ['Hiphon PM 深度研究']],
  [JOHN_CAMERON_5STEP.id, ['John Cameron 五步分析法', 'John Cameron']],
]);

export function localizeArtifact(artifact: { skill_id: string; title: string }, locale: string) {
  const method = METHODS.find(({ id }) => id === artifact.skill_id);
  const methodName = method ? localizeMethod(method, locale).name : null;
  const prefix = legacyMethodPrefixes.get(artifact.skill_id)?.find((name) =>
    artifact.title.slice(0, name.length).toLowerCase() === name.toLowerCase()
    && !/^\w/.test(artifact.title.slice(name.length)),
  );
  const title = methodName && prefix ? methodName + artifact.title.slice(prefix.length) : artifact.title;
  return { title, methodName };
}

/** Hide a historical deep-dive verdict block without changing the archived report. */
export function displayMethodReport(methodId: string, content: string) {
  if (methodId !== HIPHON_PM_DEEPDIVE.id) return content;
  return content.replace(/(?:^|\r?\n)[ \t]*```([^\r\n]*)\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*(?=\r?$)/gim, (block, info: string, json: string) => {
    if (!/^(?:json)?$/i.test(info.trim())) return block;
    try {
      const value: unknown = JSON.parse(json);
      return value && typeof value === 'object' && 'rating' in value ? '' : block;
    } catch {
      return block;
    }
  });
}
