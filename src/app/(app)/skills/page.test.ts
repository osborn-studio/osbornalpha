import { expect, it, vi } from 'vitest';
import { redirect } from 'next/navigation';
import SkillsPage from './page';

vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  getLocale: async () => 'en',
}));

it('redirects the old skills page to the assistant methods list', async () => {
  await SkillsPage();
  expect(redirect).toHaveBeenCalledExactlyOnceWith('/copilot#methods');
});
