import { expect, it } from "vitest";
import { noteResponse } from "../../../src/features/memory/adapters/in/mcp/note.response.ts";

it("noteResponse gives the snake_case keys in their order", () => {
  const response = noteResponse({
    pendingChange: "c1",
    readOnly: true,
    topicModified: "m",
    created: "d",
    originTask: "t_1",
    text: "x",
    topic: "t",
    project: null,
    scope: "role",
    agent: "coder",
    id: "n_1",
  });
  expect(Object.entries(response)).toEqual([
    ["id", "n_1"],
    ["agent", "coder"],
    ["scope", "role"],
    ["project", null],
    ["topic", "t"],
    ["text", "x"],
    ["origin_task", "t_1"],
    ["created", "d"],
    ["topic_modified", "m"],
    ["read_only", true],
    ["pending_change", "c1"],
  ]);
});
