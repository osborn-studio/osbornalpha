import { test, expect } from '@playwright/test';
import zh from '../messages/zh/trackRecord.json';
import en from '../messages/en/trackRecord.json';

// Run with the same TRACK_RECORD_ENABLED value as the Next server.
test.use({ locale: 'zh-CN' });
for (const [path, copy] of [['/track-record', zh], ['/en/track-record', en]] as const) {
  test(`${path} respects the public record switch without a session`, async ({ page }) => {
    const response = await page.goto(path);
    if (process.env.TRACK_RECORD_ENABLED !== '1') {
      expect(response?.status()).toBe(404);
      return;
    }
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: copy.name, exact: true })).toBeVisible();
    await expect(page.locator('header a[href$="/pricing"]')).toHaveCount(0);
    for (const sentence of Object.values(copy.disc)) await expect(page.getByText(sentence, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: copy.sum_h, exact: true })).toBeVisible();
    if (await page.getByRole('button', { name: copy.expand }).count() === 0) {
      await expect(page.getByText(copy.s_empty_t)).toBeVisible();
    }
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
}
