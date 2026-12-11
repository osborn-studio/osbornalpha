import { beforeEach, expect, it, vi } from 'vitest';
import ForeignResearchListPage from './page';

const { readForeignPublicEnabled, notFound } = vi.hoisted(() => ({
  readForeignPublicEnabled: vi.fn<() => Promise<boolean>>(),
  notFound: vi.fn(() => { throw new Error('not found'); }),
}));
vi.mock('@/lib/broker-research/public-flag', () => ({ readForeignPublicEnabled }));
vi.mock('next/navigation', () => ({ notFound }));
vi.mock('./components/ListClient', () => ({ ListClient: () => null }));

beforeEach(() => vi.clearAllMocks());

it('returns not-found when foreign research is closed', async () => {
  readForeignPublicEnabled.mockResolvedValue(false);
  await expect(Promise.resolve().then(ForeignResearchListPage)).rejects.toThrow('not found');
  expect(notFound).toHaveBeenCalledOnce();
});

it('renders the list when foreign research is open', async () => {
  readForeignPublicEnabled.mockResolvedValue(true);
  expect(await ForeignResearchListPage()).toBeTruthy();
  expect(notFound).not.toHaveBeenCalled();
});
