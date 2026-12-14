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
