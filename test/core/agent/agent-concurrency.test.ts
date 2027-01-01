import { expect, it } from "vitest";
import {
  instantiatedAgents,
  taskLimitsOf,
} from "../../../src/core/agent/domain/model/agent-concurrency.ts";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";

const agent = (id: string, more: Partial<AgentSpec> = {}): AgentSpec => ({
  id,
  name: id,
  route: "provider",
  runner: "native",
  canMessage: [],
  bash: [],
  web: false,
  systemPrompt: "P.",
  featureContext: "",
  dir: `/agents/${id}`,
  ...more,
});

it("lists the ids of the instantiated agents, in order", () => {
  const specs = [
    agent("zed", { kind: "instantiated" }),
    agent("static", { kind: "static" }),
    agent("unset"),
    agent("amy", { kind: "instantiated" }),
  ];

  expect(instantiatedAgents(specs)).toEqual(["zed", "amy"]);
});

it("maps each agent to its task limit, leaving out those with none or 0", () => {
  const specs = [
    agent("one", { maxConcurrentTasks: 1 }),
    agent("unset"),
    agent("zero", { maxConcurrentTasks: 0 }),
    agent("three", { maxConcurrentTasks: 3 }),
  ];

  expect(taskLimitsOf(specs)).toStrictEqual({ one: 1, three: 3 });
});
