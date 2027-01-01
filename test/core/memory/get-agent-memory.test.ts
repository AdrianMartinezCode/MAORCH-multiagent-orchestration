import { expect, it } from "vitest";
import { GetAgentMemoryQuery } from "../../../src/features/memory/queries/get-agent-memory/get-agent-memory.query.ts";
import { GetAgentMemoryUseCase } from "../../../src/features/memory/queries/get-agent-memory/get-agent-memory.use-case.ts";
import { FakeTopics, ROLE, topic } from "./fakes.ts";

it("shows the agent's role topics and legacy notes", () => {
  const topics = new FakeTopics();
  topics.put(ROLE, topic("style", ["be short"]));
  topics.legacy.set("/agents/a1", topic("legacy", ["old line"]));
  const view = new GetAgentMemoryUseCase(topics).execute(
    new GetAgentMemoryQuery("/mem", "a1", "/agents/a1"),
  );
  expect(JSON.stringify(view)).toContain("be short");
  expect(JSON.stringify(view)).toContain("old line");
});
