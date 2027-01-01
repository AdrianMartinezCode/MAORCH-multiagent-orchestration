// What each agent instance (agent, thread) used over all its turns (ADR 0057).

import type { ThreadTurnMetrics } from "../../../message/domain/model/thread.ts";
import type { TurnMetrics } from "./turn-metrics.ts";

export type InstanceMetrics = {
  readonly agent: string;
  /** Committed turns of the agent in the thread. */
  readonly turns: number;
  /** Turns that stored metrics (older turns have none). */
  readonly measured: number;
  readonly inputTokens: number;
  readonly cachedTokens: number;
  readonly outputTokens: number;
  /** Sum over turns that reported a cost. */
  readonly costUsd?: number;
  readonly durationMs: number;
  /** Sum of the `claude` process CPU time over turns (Claude agents). */
  readonly cpuSeconds?: number;
  /** Highest memory any turn's `claude` process reached (Claude agents). */
  readonly peakRssBytes?: number;
  /** The latest measured turn: its context is where the instance stands now. */
  readonly last?: TurnMetrics;
  readonly lastAt?: string;
};

const add = (a: number | undefined, b: number | undefined) =>
  b === undefined ? a : (a ?? 0) + b;

/** `total` with one more turn of its agent. */
function withTurn(
  total: InstanceMetrics,
  { at, metrics: m }: ThreadTurnMetrics,
): InstanceMetrics {
  const seen = { ...total, turns: total.turns + 1, lastAt: at };
  if (!m) return seen;
  const cost = add(total.costUsd, m.costUsd);
  const cpu = add(total.cpuSeconds, m.cpuSeconds);
  return {
    ...seen,
    measured: total.measured + 1,
    inputTokens: total.inputTokens + m.inputTokens,
    cachedTokens: total.cachedTokens + m.cachedTokens,
    outputTokens: total.outputTokens + m.outputTokens,
    durationMs: total.durationMs + m.durationMs,
    ...(cost !== undefined && { costUsd: cost }),
    ...(cpu !== undefined && { cpuSeconds: cpu }),
    ...(m.peakRssBytes !== undefined && {
      peakRssBytes: Math.max(total.peakRssBytes ?? 0, m.peakRssBytes),
    }),
    last: m,
  };
}

/** Totals per agent, in the order agents first took a turn. */
export function instanceMetrics(turns: ThreadTurnMetrics[]): InstanceMetrics[] {
  const byAgent = new Map<string, InstanceMetrics>();
  for (const t of turns) {
    const total = byAgent.get(t.agent) ?? {
      agent: t.agent,
      turns: 0,
      measured: 0,
      inputTokens: 0,
      cachedTokens: 0,
      outputTokens: 0,
      durationMs: 0,
    };
    byAgent.set(t.agent, withTurn(total, t));
  }
  return [...byAgent.values()];
}
