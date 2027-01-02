import { describe, it } from "vitest";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import {
  added,
  changed,
  edge,
  end,
  expectOne,
  expectValid,
  line,
  looped,
} from "./support/check.ts";

const when = { op: "eq", ref: { parameter: "p" }, value: "x" } as const;

const withP: Graph = {
  ...line,
  parameters: [{ name: "p", type: "text", description: "", required: true }],
};

/** `withP` with a second edge on b's outcome, to another end. */
function second(extra: Parameters<typeof edge>[3]): Graph {
  return added(withP, [end("other")], [edge("b", "other", "done", extra)]);
}

describe("checkGraph of outcomes and their edges", () => {
  it("reports an outcome without an edge", () => {
    expectOne(changed(line, "b", { outcomes: ["done", "other"] }), "node b");
  });

  it("reports a node without outcomes", () => {
    const g = changed(line, "b", { outcomes: [] });
    const edges = [edge("a", "b"), edge("b", "done", "error")];
    expectOne({ ...g, edges }, "node b");
  });

  it("reports an outcome whose edges all have when and none else", () => {
    const edges = [edge("a", "b"), edge("b", "done", "done", { when })];
    expectOne({ ...withP, edges }, "node b", /else/i);
  });

  it("finds nothing where an else edge stands beside a when edge", () => {
    const g = added(
      withP,
      [end("other")],
      [edge("b", "other", "done", { else: true })],
    );
    const edges = g.edges.map((e) => (e.to === "done" ? { ...e, when } : e));
    expectValid({ ...g, edges });
  });

  it("reports an else edge beside an edge without when", () => {
    expectOne(second({ else: true }), "b -done-> other", /never taken/);
  });

  it("reports an edge with else together with when", () => {
    expectOne(second({ when, else: true }), "b -done-> other");
  });

  it("reports a when that names an unknown parameter", () => {
    const unknown = { op: "empty", ref: { parameter: "nope" } } as const;
    expectOne(second({ when: unknown }), "b -done-> other");
  });
});

describe("checkGraph of loop, exhausted and unchanged edges", () => {
  it("finds nothing in a loop with an exhausted edge", () => {
    expectValid(looped);
  });

  it("reports a loop edge without an exhausted edge", () => {
    const edges = looped.edges.filter((e) => e.on !== "exhausted");
    expectOne({ ...looped, edges }, "node b", /exhausted/i);
  });

  it("reports an exhausted edge where no loop edge leaves", () => {
    const g = added(line, [], [edge("b", "done", "exhausted")]);
    expectOne(g, "b -exhausted-> done");
  });

  it("reports an exhausted edge with maxTimes", () => {
    const g = added(looped, [], [edge("b", "a", "exhausted", { maxTimes: 1 })]);
    expectOne(g, "b -exhausted-> a");
  });

  it("finds nothing in an unchanged edge that names a list output", () => {
    const extra = { output: "found" };
    expectValid(added(looped, [], [edge("b", "done", "unchanged", extra)]));
  });

  it("reports an unchanged edge with maxTimes", () => {
    const extra = { output: "found", maxTimes: 1 };
    const g = added(looped, [], [edge("b", "a", "unchanged", extra)]);
    expectOne(g, "b -unchanged-> a");
  });

  it("reports an unchanged edge without an output", () => {
    const g = added(looped, [], [edge("b", "done", "unchanged")]);
    expectOne(g, "b -unchanged-> done");
  });

  it("reports an unchanged edge that names an output that is no list", () => {
    const extra = { output: "note" };
    const g = added(looped, [], [edge("b", "done", "unchanged", extra)]);
    expectOne(g, "b -unchanged-> done");
  });
});
