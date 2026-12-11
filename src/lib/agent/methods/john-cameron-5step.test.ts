import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERSONAS } from '@/lib/data/personas';
import { TOOLS } from '../tools';
import { AGENT_METHODS, METHODS, localizeArtifact, localizeMethod } from './registry';

// Prompts are written in Chinese and use bare lowercase identifiers for tools.
// Ignore the known prose terms and output examples, not a fixed list of tools,
// so a new misspelling or removed tool name fails without changing this test.
const proseWords = new Set([
  'beneficiary', 'brief', 'chain', 'company', 'deep',
  'diligence', 'due', 'executor', 'industry', 'json', 'markdown',
  'null', 'optionality', 'play', 'pure', 'thesis', 'ticker', 'vs', 'whole',
]);
const toolNames = new Set(TOOLS.map(({ name }) => name));

describe.each(Object.values(AGENT_METHODS))('$id prompt', ({ systemPrompt }) => {
  it('references only registered tools', () => {
    const instructions = systemPrompt.replace(/^\{[\s\S]*?\}(?=\n|$)/gm, '');
    const identifiers = new Set(instructions.match(/\b[a-z][a-z0-9_]*\b/g));
    const unknown = [...identifiers].filter((word) => !proseWords.has(word) && !toolNames.has(word));
    expect(unknown).toEqual([]);
  });

  it('does not mention frozen tools', () => {
    expect(systemPrompt.match(/\b(?:radar|signals|perspectives)\b/gi)).toBeNull();
  });
});

const methodId = 'john-cameron-5step';
const method = AGENT_METHODS[methodId];
const catalogEntry = METHODS.find((entry) => entry.id === methodId)!;

describe('five-step decision framework', () => {
  it('preserves the historical method id and five-step structure', () => {
    expect(method.id).toBe(methodId);
    expect(catalogEntry.id).toBe(methodId);
    expect(method.steps.map((step) => step.id)).toEqual(['s1', 's2', 's3', 's4', 's5']);
  });

  it.each([['zh', '五步决策框架'], ['en', 'Five-step decision framework']])('uses the localized method name in %s', (locale, name) => {
    expect(method.name).toBe('五步决策框架');
    expect(localizeMethod(catalogEntry, locale).name).toBe(name);
  });
});

const banned = [
  'John', 'Cameron', 'Hiphon', 'Druckenmiller', '德鲁肯米勒', 'PM agent', 'osborn', '委员会',
  ...PERSONAS.flatMap(({ id, name, prompt }) => [
    id.replaceAll('_', ' '),
    name,
    prompt.match(/^你是 ([A-Za-z ]+?) 的虚拟分身/)?.[1] ?? name,
  ]),
];

describe.each([...Object.values(AGENT_METHODS), ...METHODS])('$id method copy', (entry) => {
  it('contains no persona names in either locale', () => {
    const localized = ['zh', 'en'].map((locale) => localizeMethod(entry, locale));
    const values = localized.flatMap(({ name, description }) => [name, description]);
    if ('systemPrompt' in entry) values.push(entry.systemPrompt, ...entry.steps.map(({ title }) => title));
    const matches = banned.filter((name) => values.some((value) => value.toLowerCase().includes(name.toLowerCase())));
    expect(matches).toEqual([]);
  });
});

function personaValues(value: unknown, path: string): string[] {
  if (typeof value === 'string') return /\b(?:John|Cameron|Hiphon)\b/i.test(value) ? [`${path}: ${value}`] : [];
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]) => personaValues(item, `${path}.${key}`));
}

it('keeps persona names out of every Chinese and English message value', () => {
  const hits = ['zh', 'en'].flatMap((locale) => {
    const dir = join(process.cwd(), 'messages', locale);
    return readdirSync(dir).filter((file) => file.endsWith('.json')).flatMap((file) =>
      personaValues(JSON.parse(readFileSync(join(dir, file), 'utf8')), `${locale}/${file}`));
  });
  expect(hits).toEqual([]);
});

it('pins the five-step trade verdict format', () => {
  expect(method.systemPrompt).toContain(`{"ticker":"","name":"","rating":"买入|增持|持有|减持|卖出","thesis":"markdown 理由",
 "positionPct":0,"stop":"止损/风险","confidence":{"score":0,"n":0,"note":""},`);
});

describe('single-stock deep dive', () => {
  const id = 'hiphon-pm-deepdive';
  const method = AGENT_METHODS[id];

  it.each([['zh', '个股深度研究'], ['en', 'Single-stock deep dive']])('uses the localized name in %s', (locale, name) => {
    expect(localizeMethod(method, locale).name).toBe(name);
  });

  it('keeps six sections under the historical id and concludes by weighing evidence', () => {
    expect(method.id).toBe(id);
    expect(method.steps.map(({ id }) => id)).toEqual(['d1', 'd2', 'd3', 'd4', 'd5', 'd6']);
    expect(method.steps[5]).toMatchObject({ title: '§6 综合结论', titleEn: '§6 Conclusion' });
    expect(method.systemPrompt).toContain('§6 综合结论：');
    expect(method.systemPrompt).toContain('最强的反方论据');
  });

  it('does not request a trade verdict, position, or price levels', () => {
    expect(method.systemPrompt).not.toMatch(/rating|position_pct|entry_low|entry_high|stop_loss|buy\|hold\|sell|最终判断|给出评级|建议仓位|入场区间|给出止损价/i);
  });
});

it.each([
  ['hiphon-pm-deepdive', 'zh', 'Hiphon PM 深度研究 · TEST', '个股深度研究 · TEST', '个股深度研究'],
  ['john-cameron-5step', 'en', 'John Cameron 五步分析法 — TEST', 'Five-step decision framework — TEST', 'Five-step decision framework'],
  ['john-cameron-5step', 'zh', 'Notes on John Cameron', 'Notes on John Cameron', '五步决策框架'],
  ['john-cameron-5step', 'en', 'John Cameron · TEST', 'Five-step decision framework · TEST', 'Five-step decision framework'],
  ['historical-other', 'en', 'Custom title', 'Custom title', null],
] as const)('localizes only a legacy method prefix in %s (%s)', (skill_id, locale, title, displayTitle, methodName) => {
  const artifact = { skill_id, title };
  expect(localizeArtifact(artifact, locale)).toEqual({ title: displayTitle, methodName });
  expect(artifact.title).toBe(title);
});
