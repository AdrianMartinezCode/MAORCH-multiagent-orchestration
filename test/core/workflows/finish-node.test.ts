import { describe, expect, it } from "vitest";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import type { RunValues } from "../../../src/features/workflows/domain/model/run.ts";
import {
  advance,
  attempts,
  endStep,
  started,
  step,
  type World,
} from "./support/engine-run.ts";

const graph = {
  nodes: [
    step("a", {
      outcomes: ["done", "skip"],
      outputs: [{ name: "branch", type: "text" }],
    }),
    endStep("done"),
  ],
  edges: [
    { from: "a", to: "done", on: "done" },
    { from: "a", to: "done", on: "skip" },
  ],
};

/** A run whose node `a` has the task `task-1`. */
async function running() {
  const w = await started(graph);
  await advance(w);
  return w;
}

const finish = (
  w: World,
  outcome = "done",
  outputs: RunValues = { branch: "b1" },
  by = { agent: "builder", task: "task-1" },
) => w.finishNode.execute(new FinishNodeCommand(by, outcome, outputs));

const problemsOf = (answer: ReturnType<typeof finish>) => {
  if (answer.kind !== "refused") throw new Error("not refused");
  return answer.problems;
};

describe("finish-node", () => {
  it("stores the outcome and outputs, and the attempt stays running", async () => {
    const w = await running();
    expect(finish(w)).toEqual({ kind: "stored" });
    expect(attempts(w)[0]).toMatchObject({
      state: "running",
      outcome: "done",
      outputs: { branch: "b1" },
    });
  });

  it("keeps the last of two calls", async () => {
    const w = await running();
    finish(w);
    finish(w, "skip", { branch: "b2" });
    expect(attempts(w)[0]).toMatchObject({
      outcome: "skip",
      outputs: { branch: "b2" },
    });
  });

  it("refuses a task that no node has", async () => {
    const w = await running();
    const by = { agent: "builder", task: "task-9" };
    expect(problemsOf(finish(w, "done", { branch: "b" }, by))).not.toEqual([]);
  });

  it("refuses an agent that does not do the task", async () => {
    const w = await running();
    const by = { agent: "reviewer", task: "task-1" };
    expect(problemsOf(finish(w, "done", { branch: "b" }, by))).not.toEqual([]);
    expect(attempts(w)[0]?.outcome).toBeUndefined();
  });

  it("names every problem of the outcome and the outputs at once", async () => {
    const w = await running();
    const problems = problemsOf(finish(w, "nope", { other: "x" })).join("\n");
    expect(problems).toContain("nope");
    expect(problems).toContain("branch");
    expect(problems).toContain("other");
    expect(attempts(w)[0]?.outcome).toBeUndefined();
  });

  it("refuses an output of the wrong type", async () => {
    const w = await running();
    const problems = problemsOf(finish(w, "done", { branch: 7 }));
    expect(problems.join("\n")).toContain("branch");
  });

  it("refuses an attempt that ended", async () => {
    const w = await running();
    finish(w);
    w.nodeTasks.set("task-1", { state: "completed" });
    await advance(w);
    expect(problemsOf(finish(w))).not.toEqual([]);
  });

  it("refuses an attempt that is held", async () => {
    const w = await running();
    w.nodeTasks.set("task-1", { state: "canceled" });
    await advance(w);
    expect(attempts(w)[0]?.state).toBe("held");
    expect(problemsOf(finish(w))).not.toEqual([]);
  });

  it("refuses a run that is not open", async () => {
    const w = await running();
    await advance(w, true);
    expect(problemsOf(finish(w))).not.toEqual([]);
  });
});
