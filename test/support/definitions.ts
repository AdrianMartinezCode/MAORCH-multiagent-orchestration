// Readers of definitions and facts that only tests need.
import { loadAgentCode } from "../../src/adapters/out/definitions/agent-code.ts";
import {
  loadAgents,
  loadable,
} from "../../src/adapters/out/definitions/agents.ts";
import type { Fact } from "../../src/adapters/out/swipl/engine.ts";
import {
  contextFacts,
  specFactsOf,
} from "../../src/adapters/out/swipl/facts.ts";
import type { AgentTool } from "../../src/core/agent/domain/model/agent-code.ts";
import type { AgentSpec } from "../../src/core/agent/domain/model/agent-spec.ts";
import type { GateInput } from "../../src/core/gate/domain/model/gate-input.ts";

/** Every agent spec of `root` that loads; a broken agent.md is left out. */
export function loadSpecs(root: string, memoryRoot?: string): AgentSpec[] {
  return loadable(loadAgents(root, memoryRoot));
}

/** The code tools of the agent in `dir`, by name; empty without `agent.ts`. */
export async function loadAgentTools(
  dir: string,
): Promise<Map<string, AgentTool>> {
  return (await loadAgentCode(dir)).tools;
}

/** Every fact of one decision, as the gate asserts them. */
export function decisionFacts(input: GateInput, specs: AgentSpec[]): Fact[] {
  return [...specFactsOf(input, specs), ...contextFacts(input)];
}
