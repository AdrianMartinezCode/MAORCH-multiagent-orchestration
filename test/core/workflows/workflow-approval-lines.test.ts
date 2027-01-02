// The wording of a `human` step in the lines of a graph that an approval shows.
import { describe, expect, it } from "vitest";
import { drawn } from "../../../src/features/workflows/adapters/in/turn/actor.args.ts";

const graph = (asks?: string) => ({
  start: "h",
  nodes: [
    { id: "h", kind: "human", outcomes: ["yes"], ...(asks && { asks }) },
    { id: "done", kind: "end", name: "done", result: "success" },
  ],
  edges: [{ from: "h", to: "done", on: "yes" }],
});

describe("a human step in an approval", () => {
  it("may be answered by the caller or the human", () => {
    expect(drawn(graph())).toContain("[asks the caller or the human]");
  });

  it("asks only the human when the graph says so", () => {
    expect(drawn(graph("human"))).toContain("asks the human, never the caller");
  });
});
