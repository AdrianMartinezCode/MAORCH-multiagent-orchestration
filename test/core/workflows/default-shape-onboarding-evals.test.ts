// The defaults `onboard-repo`, `eval-review` and `eval-investigate`.
import { describe, expect, it } from "vitest";
import { FsDefaultShapeReader } from "../../../src/features/workflows/adapters/out/fs/fs-default-shape.reader.ts";

const files = new FsDefaultShapeReader().all();

const graphOf = (name: string) =>
  files.flatMap((f) => (f.name === name && "draft" in f ? [f.draft] : []))[0]
    ?.graph;

const humans = (name: string) =>
  graphOf(name)
    ?.nodes.flatMap((n) => (n.kind === "human" ? [n.id] : []))
    .sort();

describe("the default eval-investigate", () => {
  it("is a system shape", () => {
    expect(files.find((f) => f.name === "eval-investigate")).toMatchObject({
      system: true,
    });
  });

  it("takes report, target and tasks", () => {
    const parameters = graphOf("eval-investigate")?.parameters ?? [];

    expect(parameters.map((p) => p.name).sort()).toEqual([
      "report",
      "target",
      "tasks",
    ]);
  });

  it("has four outcomes of measure", () => {
    const measure = graphOf("eval-investigate")?.nodes.find(
      (n) => n.id === "measure",
    );
    const outcomes = measure && measure.kind !== "end" ? measure.outcomes : [];

    expect([...outcomes].sort()).toEqual([
      "confirmed",
      "not_an_agent_problem",
      "not_reproduced",
      "one_off",
    ]);
  });

  it("acts only on confirmed and not_an_agent_problem", () => {
    const edges = graphOf("eval-investigate")?.edges ?? [];

    expect(
      edges
        .filter((e) => e.from === "measure" && e.to === "act")
        .map((e) => e.on)
        .sort(),
    ).toEqual(["confirmed", "not_an_agent_problem"]);
  });
});

describe("the owner in onboard-repo and the evals", () => {
  it("is asked by onboard-repo at approval and check_files", () => {
    expect(humans("onboard-repo")).toEqual(["approval", "check_files"]);
  });

  it.each(["eval-review", "eval-investigate"])("is not asked by %s", (name) => {
    expect(humans(name)).toEqual([]);
  });
});

describe("the budgets of onboard-repo and the evals", () => {
  it.each([
    ["onboard-repo", 25],
    ["eval-review", 10],
    ["eval-investigate", 3],
  ])("gives %s %d USD", (name, budget) => {
    expect(graphOf(name)?.limits?.budgetUsd).toBe(budget);
  });
});
