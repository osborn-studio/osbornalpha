export function createReport(categories: readonly string[]) {
  const counts: Record<string, number> = {};
  const samples: Record<string, unknown[]> = {};
  for (const category of categories) {
    counts[category] = 0;
    samples[category] = [];
  }
  return { counts, samples };
}

export function record(report: ReturnType<typeof createReport>, category: string, sample: unknown) {
  report.counts[category]++;
  if (report.samples[category].length < 20) report.samples[category].push(sample);
}

export const reportJson = (report: ReturnType<typeof createReport>) => JSON.stringify(report, null, 2);

export type ApplyOptions = { apply?: boolean; limit?: number; onProgress?: (processed: number) => void };

export function* candidateEntries<T>(items: T[], opts: ApplyOptions) {
  for (const entry of items.entries()) {
    yield entry;
    const processed = entry[0] + 1;
    if (opts.apply && processed % 200 === 0) opts.onProgress?.(processed);
  }
}

export function backfillTimer(now = () => performance.now(), log: (line: string) => void = console.error) {
  const start = now();
  const elapsed = () => Math.round(now() - start);
  let load_ms = 0;
  return {
    loaded() { load_ms = elapsed(); },
    onProgress(processed: number) { log(`processed=${processed} elapsed_ms=${elapsed()}`); },
    summary() { return { load_ms, elapsed_ms: elapsed() }; },
  };
}
