// The arithmetic of scripts/infra-baseline.ts.

export type Summary = { n: number; median: number; p99: number; max: number };

/** Nearest rank: the smallest sample with at least p% of the samples at or below it. */
export function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.max(1, rank) - 1] ?? Number.NaN;
}

export function summarize(values: number[]): Summary | null {
  if (values.length === 0) return null;
  return {
    n: values.length,
    median: percentile(values, 50),
    p99: percentile(values, 99),
    max: percentile(values, 100),
  };
}
