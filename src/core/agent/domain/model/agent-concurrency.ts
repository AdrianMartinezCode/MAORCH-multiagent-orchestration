import type { AgentId } from "./agent-id.ts";
import type { AgentSpec } from "./agent-spec.ts";

/** The agents that take one turn per thread, threads in parallel (ADR 0049). */
export const instantiatedAgents = (specs: readonly AgentSpec[]): AgentId[] =>
  specs.flatMap((s) => (s.kind === "instantiated" ? [s.id] : []));

/** Agent → `max_concurrent_tasks`, for those that set one (ADR 0067). */
export const taskLimitsOf = (
  specs: readonly AgentSpec[],
): Record<AgentId, number> =>
  Object.fromEntries(
    specs.flatMap((s) =>
      s.maxConcurrentTasks ? [[s.id, s.maxConcurrentTasks]] : [],
    ),
  );
