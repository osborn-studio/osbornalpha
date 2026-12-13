import { isValidElement, type ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import { CopilotClient } from './CopilotClient';
import CopilotPage from './page';

vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));

it('uses the first ticker, question, and method when query parameters repeat', async () => {
  const searchParams = Promise.resolve({
    ticker: ['A', 'B'], q: ['First question', 'Second question'], method: ['company-diligence', 'general-qa'],
  });
  const page = await CopilotPage({ searchParams });
  const client = (page.props.children as unknown[]).find((child): child is ReactElement =>
    isValidElement(child) && child.type === CopilotClient);
  expect(client?.props).toMatchObject({ initialTicker: 'A', initialQuestion: 'First question', methodId: 'company-diligence' });
});
