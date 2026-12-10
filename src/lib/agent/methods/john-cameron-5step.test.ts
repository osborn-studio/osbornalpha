import { describe, expect, it } from 'vitest';
import { PERSONAS } from '@/lib/data/personas';
import { TOOLS } from '../tools';
import { AGENT_METHODS, METHODS, localizeMethod } from './registry';

// Prompts are written in Chinese and use bare lowercase identifiers for tools.
// Ignore the known prose terms and output examples, not a fixed list of tools,
// so a new misspelling or removed tool name fails without changing this test.
const proseWords = new Set([
  'beneficiary', 'brief', 'chain', 'company', 'deep',
  'diligence', 'dive', 'due', 'executor', 'ic', 'industry', 'json', 'markdown',
  'memo', 'null', 'optionality', 'osborn', 'osbornalpha', 'play', 'pure',
  'research', 'thesis', 'ticker', 'vs', 'whole',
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

  it('contains no personae in the prompt or user-facing descriptions', () => {
    const banned = [
      'John', 'Cameron', 'Hiphon', 'Druckenmiller', '德鲁肯米勒', 'PM agent',
      ...PERSONAS.flatMap(({ name, prompt }) => [name, prompt.match(/^你是 ([A-Za-z ]+?) 的虚拟分身/)?.[1] ?? name]),
    ];
    for (const value of [method.systemPrompt, method.description, localizeMethod(catalogEntry, 'en').description]) {
      for (const name of banned) expect.soft(value.toLowerCase()).not.toContain(name.toLowerCase());
    }
  });
});
