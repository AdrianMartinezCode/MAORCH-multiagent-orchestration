// What features add to an agent's context (ADR 0132): each feature's section,
// in registry order, built at load and again for each turn.

import type { AgentSpec } from "../core/agent/domain/model/agent-spec.ts";
import type { TaskRepository } from "../core/task/ports/out/task.repository.ts";
import { registry } from "./registry.ts";
import type { TurnBlocks, TurnContext } from "./types.ts";

/** Whether a feature marks the agent `toolless`: no tools, no feature context. */
export const isToolless = (spec: AgentSpec): boolean =>
  registry.features.some((f) => f.toolless?.(spec) === true);

/** Whether a feature says the agent keeps no memory. */
export const isMemoryless = (spec: AgentSpec): boolean =>
  registry.features.some((f) => f.memoryless?.(spec) === true);

/** The features' non-empty context sections, joined by a blank line. */
export function featureContext(spec: AgentSpec, turn: TurnContext): string {
  // Each section tells the agent how to use a tool it would not have.
  if (isToolless(spec)) return "";
  const memoryless = isMemoryless(spec);
  return registry.features
    .filter((f) => !(memoryless && f.memorySection))
    .map((f) => f.context?.(spec, turn) ?? "")
    .filter((s) => s !== "")
    .join("\n\n");
}

const joined = (...parts: string[]): string =>
  parts.filter((p) => p !== "").join("\n\n");

/** `spec` and the turn's context, with the blocks of this turn. */
export function withTurnBlocks(
  spec: AgentSpec,
  context: string,
  blocks: TurnBlocks | undefined,
  thread: string,
  memoryRoot: string,
): { spec: AgentSpec; context: string } {
  if (!blocks || isToolless(spec)) return { spec, context };
  const { standing, now } = blocks({ spec, thread, memoryRoot });
  return {
    spec: standing
      ? { ...spec, featureContext: joined(spec.featureContext, standing) }
      : spec,
    context: joined(context, now),
  };
}

/** `spec` with the features' context for this turn. */
export function withTurnContext(
  spec: AgentSpec,
  tasks: Pick<TaskRepository, "ofThread">,
  thread: string,
  memoryRoot: string,
  pluginAgentsOf: TurnContext["pluginAgentsOf"] = () => null,
): AgentSpec {
  return {
    ...spec,
    featureContext: featureContext(spec, {
      memoryRoot,
      tasks,
      thread,
      pluginAgentsOf,
    }),
  };
}
