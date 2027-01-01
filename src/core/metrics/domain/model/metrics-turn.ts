// The per-turn rows behind `GET /api/metrics/turns` (redesign step 12,
// ADR 0115 addendum).

import type { Facts } from "./metrics-facts.ts";

/** One turn, or one message that died; the fields a source did not report are absent. */
export type MetricsTurnRow = {
  message: string;
  agent: string;
  thread: string;
  at: string;
  failed: boolean;
  model?: string;
  attempts: number;
  fallbacks: number;
  tokens?: { in: number; cached: number; out: number };
  costUsd?: number;
  durationMs?: number;
  context?: { used: number; window?: number };
  rssBytes?: number;
  peakRssBytes?: number;
  cpuSeconds?: number;
  error?: string;
};

/** Turns and dead messages as rows, newest first, at most `limit`. */
export function metricsTurnRows(facts: Facts, limit: number): MetricsTurnRow[] {
  const rows: MetricsTurnRow[] = [
    ...facts.turns.map((t) => {
      const m = t.metrics;
      return {
        message: t.message,
        agent: t.agent,
        thread: t.thread,
        at: t.at,
        failed: false,
        ...(m?.model && { model: m.model }),
        attempts: t.attempts,
        fallbacks: t.fallbacks,
        ...(m && {
          tokens: {
            in: m.inputTokens,
            cached: m.cachedTokens,
            out: m.outputTokens,
          },
          durationMs: m.durationMs,
        }),
        ...(m?.costUsd !== undefined && { costUsd: m.costUsd }),
        ...(m?.contextTokens !== undefined && {
          context: {
            used: m.contextTokens,
            ...(m.contextWindow !== undefined && { window: m.contextWindow }),
          },
        }),
        ...(m?.rssBytes !== undefined && { rssBytes: m.rssBytes }),
        ...(m?.peakRssBytes !== undefined && { peakRssBytes: m.peakRssBytes }),
        ...(m?.cpuSeconds !== undefined && { cpuSeconds: m.cpuSeconds }),
        ...(t.error && { error: t.error }),
      };
    }),
    ...facts.fails.map((f) => ({
      message: f.message,
      agent: f.agent,
      thread: f.thread,
      at: f.at,
      failed: true,
      attempts: f.attempts,
      fallbacks: 0,
      ...(f.error && { error: f.error }),
    })),
  ];
  rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return rows.slice(0, limit);
}
