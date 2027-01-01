import { expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import { ListTurnToolsQuery } from "../../../src/core/engine/list-turn-tools/list-turn-tools.query.ts";
import { ListTurnToolsUseCase } from "../../../src/core/engine/list-turn-tools/list-turn-tools.use-case.ts";

/** An agent with one code tool: all the list needs with no feature installed. */
const spec = {
  id: "writer",
  tools: [{ name: "word_count", description: "Counts", parameters: {} }],
} as unknown as AgentSpec;

it("lists only what the turn's agent and thread are offered", () => {
  const asked: unknown[] = [];
  const list = new ListTurnToolsUseCase({
    isOffered: (tool, turn) => {
      asked.push(turn);
      return tool !== "send_message";
    },
  });

  const names = list
    .execute(new ListTurnToolsQuery(spec, "t1"))
    .map((t) => t.name);

  expect(names).toContain("word_count");
  expect(names).not.toContain("send_message");
  expect(asked[0]).toEqual({ agent: "writer", thread: "t1" });
});
