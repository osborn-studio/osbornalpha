import { test, expect } from '@playwright/test';

test('the frozen research setup wizard has no live entry point', async ({ request }) => {
  for (const path of ['/research', '/research/setup']) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(404);
  }
});
