// The time series behind `GET /api/metrics?bucket=` (redesign step 12,
// ADR 0115 addendum). It reads the same facts as the roll-up.

import { TooManyBucketsError } from "../errors/too-many-buckets.error.ts";
import type { Facts } from "./metrics-facts.ts";

export type MetricsBucket = "30m" | "1h" | "1d";

/** One bucket, `at` being its start (UTC, ISO). Turns include the failed ones. */
export type SeriesPoint = {
  at: string;
  /** What the turns in it cost (turn cost only, never task cost). */
  costUsd: number;
  turns: number;
  failed: number;
};

const SIZES: Record<MetricsBucket, number> = {
  "30m": 30 * 60_000,
  "1h": 60 * 60_000,
  "1d": 24 * 60 * 60_000,
};

export const METRICS_BUCKETS = Object.keys(SIZES) as MetricsBucket[];

/** More buckets than a chart can show; ask for a larger bucket or a shorter range. */
export const MAX_BUCKETS = 2000;

/**
 * Cost, turns and failed turns per bucket, every bucket of the range present.
 * The range runs from `since` (or the first fact) to now (or the last fact when
 * there is no `since`); a fact on a bucket's start belongs to that bucket.
 * Empty with no facts.
 */
export function metricsSeries(
  facts: Facts,
  bucket: MetricsBucket,
  since: string | undefined,
  now: number,
): SeriesPoint[] {
  if (facts.turns.length + facts.fails.length === 0) return [];
  const size = SIZES[bucket];
  const floor = (ms: number) => Math.floor(ms / size) * size;
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const f of [...facts.turns, ...facts.fails]) {
    const t = Date.parse(f.at);
    low = Math.min(low, t);
    high = Math.max(high, t);
  }
  const from = floor(since !== undefined ? Date.parse(since) : low);
  const to = floor(since !== undefined ? Math.max(now, high) : high);
  const count = Math.floor((to - from) / size) + 1;
  if (count > MAX_BUCKETS) throw new TooManyBucketsError(count, bucket);
  const points: SeriesPoint[] = Array.from({ length: count }, (_, i) => ({
    at: new Date(from + i * size).toISOString(),
    costUsd: 0,
    turns: 0,
    failed: 0,
  }));
  const pointOf = (at: string) =>
    points[(floor(Date.parse(at)) - from) / size] as SeriesPoint;
  for (const t of facts.turns) {
    const p = pointOf(t.at);
    p.turns += 1;
    p.costUsd += t.metrics?.costUsd ?? 0;
  }
  for (const f of facts.fails) {
    const p = pointOf(f.at);
    p.turns += 1;
    p.failed += 1;
  }
  return points;
}
