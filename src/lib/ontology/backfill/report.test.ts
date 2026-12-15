import { expect, it, vi } from 'vitest';
import { backfillTimer } from './report';

it('includes loading, planning and applying in total time and progress', () => {
  let now = 100;
  const log = vi.fn();
  const timer = backfillTimer(() => now, log);
  now += 1500;
  timer.loaded();
  now += 32;
  timer.onProgress(200);
  expect(log).toHaveBeenCalledWith('processed=200 elapsed_ms=1532');
  now += 18;
  expect(timer.summary()).toEqual({ load_ms: 1500, elapsed_ms: 1550 });
});
