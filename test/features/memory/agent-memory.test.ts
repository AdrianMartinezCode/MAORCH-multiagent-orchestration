import { describe, expect, it } from "vitest";
import { agentMemory } from "../../../src/features/memory/domain/model/agent-memory.ts";
import type { Topic } from "../../../src/features/memory/domain/model/topic.ts";

const topic = (name: string, notes: string[]): Topic => ({
  name,
  description: `about ${name}`,
  always: false,
  modified: null,
  notes,
});
const view = (name: string, notes: string[], readOnly = false) => ({
  name,
  description: `about ${name}`,
  always: false,
  modified: null,
  readOnly,
  notes,
});

describe("agent-memory", () => {
  it("agentMemory lists legacy first, without msg tags, with a boolean readOnly", () => {
    expect(
      agentMemory({
        dir: "/m/coder",
        legacy: { ...topic("legacy", ["old"]), readOnly: true },
        role: [topic("alpha", ["a <!-- msg:m1 -->"])],
        projects: [
          { key: "app", path: "/r/app", topics: [topic("p", ["x"])] },
        ],
      }),
    ).toEqual({
      dir: "/m/coder",
      role: [view("legacy", ["old"], true), view("alpha", ["a"])],
      projects: [{ key: "app", path: "/r/app", topics: [view("p", ["x"])] }],
    });
  });

  it("agentMemory leaves out projects without topics", () => {
    expect(
      agentMemory({
        dir: "/m/coder",
        legacy: null,
        role: [],
        projects: [{ key: "empty", path: null, topics: [] }],
      }),
    ).toEqual({ dir: "/m/coder", role: [], projects: [] });
  });
});
