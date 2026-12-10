import { expect, it } from 'vitest';
import { quotaUsageRows } from './usage-today-format';

const legacyUsage = {
  copilot: { used: 2, limit: -1 },
  perspectives: { used: 3, limit: 5 },
  brief_preview: { used: 0, limit: 2 },
};

it('shows only Copilot when public topics are closed, even if the API returns legacy quotas', () => {
  expect(quotaUsageRows(legacyUsage)).toEqual([
    { feature: 'copilot', labelKey: 'featureCopilot', value: '2/∞' },
  ]);
});

it('shows the topic summary quota when the API includes it', () => {
  expect(quotaUsageRows({ ...legacyUsage, topic_summary: { used: 0, limit: 0 } })).toEqual([
    { feature: 'copilot', labelKey: 'featureCopilot', value: '2/∞' },
    { feature: 'topic_summary', labelKey: 'featureTopicSummary', value: '0/0' },
  ]);
});
