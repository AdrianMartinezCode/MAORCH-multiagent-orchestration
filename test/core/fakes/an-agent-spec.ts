import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";

export function anAgentSpec(over: Partial<AgentSpec> = {}): AgentSpec {
  return {
    id: "worker",
    name: "Worker",
    route: "claude-code",
    runner: "claude-cli",
    canMessage: [],
    bash: [],
    web: false,
    systemPrompt: "",
    featureContext: "",
    dir: "/r/agents/worker",
    ...over,
  };
}
