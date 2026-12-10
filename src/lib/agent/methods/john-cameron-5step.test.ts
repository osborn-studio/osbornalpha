import { describe, expect, it } from 'vitest';
import { PERSONAS } from '@/lib/data/personas';
import { TOOLS } from '../tools';
import { AGENT_METHODS, METHODS, localizeMethod } from './registry';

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

describe('single-stock deep dive', () => {
  const id = 'hiphon-pm-deepdive';
  const method = AGENT_METHODS[id];

  it.each([['zh', '个股深度研究'], ['en', 'Single-stock deep dive']])('uses the localized name in %s', (locale, name) => {
    expect(localizeMethod(method, locale).name).toBe(name);
  });

  it('keeps the six sections and verdict format under the historical id', () => {
    expect(method.id).toBe(id);
    expect(method.steps.map(({ id }) => id)).toEqual(['d1', 'd2', 'd3', 'd4', 'd5', 'd6']);
    expect(method.steps[5]).toMatchObject({ title: '§6 综合结论', titleEn: '§6 Conclusion' });
    expect(method.systemPrompt).toContain('§6 综合结论：');
    expect(method.systemPrompt).toContain('{"ticker":"","name":"","rating":"buy|hold|sell","position_pct":0,"entry_low":0,"entry_high":0,"stop_loss":0,"confidence":0,"summary":"一句话核心结论"}');
  });
});
