import { expect, it } from 'vitest';
import { quotaUsageRows } from './usage-today-format';

const legacyUsage = {
  copilot: { used: 2, limit: -1 },
  perspectives: { used: 3, limit: 5 },
  brief_preview: { used: 0, limit: 2 },
};

it('shows the assistant and macro explanations, but not the frozen brief quota', () => {
  expect(quotaUsageRows(legacyUsage)).toEqual([
    { feature: 'copilot', labelKey: 'featureCopilot', value: '2/∞' },
    { feature: 'perspectives', labelKey: 'featureMacroExplanations', value: '3/5' },
  ]);
});

it('shows the topic summary quota when the API includes it', () => {
  expect(quotaUsageRows({ ...legacyUsage, topic_summary: { used: 0, limit: 0 } })).toEqual([
    { feature: 'copilot', labelKey: 'featureCopilot', value: '2/∞' },
    { feature: 'perspectives', labelKey: 'featureMacroExplanations', value: '3/5' },
    { feature: 'topic_summary', labelKey: 'featureTopicSummary', value: '0/0' },
  ]);
});
