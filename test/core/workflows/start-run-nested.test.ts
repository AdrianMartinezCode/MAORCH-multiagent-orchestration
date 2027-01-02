// The start of the outermost run asks for every level, and what was approved
// there is not asked again below.
import { describe, expect, it } from "vitest";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { edge, endStep, step, type World } from "./support/engine-run.ts";
import { defined, outer, runs, tick } from "./support/nested.ts";
import { content } from "./support/shape-use-cases.ts";

/** Two levels below the outer run; the lowest step lists two agents. */
function twoLevels(w: World) {
  const bottom = defined(w, "bottom-flow", {
    nodes: [step("a", { agent: ["reviewer", "writer"] }), endStep("done")],
    edges: [edge("a", "done")],
  });
  return defined(w, "middle-flow", outer(bottom));
}

const start = (w: World, shape: string, budget?: number, approved?: boolean) =>
  w.start.execute(
    new StartRunCommand(
      { agent: "builder", task: "t1", project: "p1" },
      { kind: "drawn", content: content(outer(shape)) },
      {},
      budget,
      {},
      approved,
    ),
  );

function world() {
  const w = runWorld();
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  return { w, middle: twoLevels(w) };
}

describe("start-run for a tree", () => {
  it("asks the gate for the agent that a nested step will have", async () => {
    const { w, middle } = world();
    expect(await start(w, middle)).toMatchObject({ kind: "started" });
    expect(w.nodeTasks.asked.map((a) => a.to)).toEqual(["reviewer"]);
    await tick(w, 4);
    expect(w.nodeTasks.asked.map((a) => a.to)).toEqual([
      "reviewer",
      "reviewer",
    ]);
    expect(w.nodeTasks.created).toHaveLength(1);
    expect(w.nodeTasks.state("task-1")?.agent).toBe("reviewer");
  });

  it("refuses for what the gate never allows two levels below", async () => {
    const { w, middle } = world();
    w.nodeTasks.answers.set("reviewer", {
      decision: "never",
      rule: "r1",
      reason: "no reviewer here",
    });
    const answer = await start(w, middle);
    expect(answer).toMatchObject({ kind: "refused" });
    expect(JSON.stringify(answer)).toContain("no reviewer here");
    expect(runs(w)).toEqual([]);
  });

  it("does not ask the nested runs for the approval again", async () => {
    const { w, middle } = world();
    w.ownerTasks.put({ leftUsd: 100 });
    expect(await start(w, middle, 12)).toMatchObject({ kind: "approval" });
    expect(await start(w, middle, 12, true)).toMatchObject({ kind: "started" });
    await tick(w, 4);
    expect(runs(w).map((r) => r.status)).toEqual(["open", "open", "open"]);
    expect(w.nodeTasks.created).toHaveLength(1);
    const held = runs(w)
      .flatMap((r) => w.runs.attempts(r.id))
      .filter((a) => a.state === "held");
    expect(held).toEqual([]);
  });
});
