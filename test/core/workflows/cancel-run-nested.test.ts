// The end from above, with two levels of nested runs below the outer one.
import { describe, expect, it } from "vitest";
import { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { CancelRunCommand } from "../../../src/features/workflows/commands/cancel-run/cancel-run.command.ts";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { runWorld } from "./support/engine-fakes.ts";
import {
  edge,
  endStep,
  startIn,
  step,
  type World,
} from "./support/engine-run.ts";
import {
  attemptOf,
  childOf,
  defined,
  finish,
  runs,
  simple,
  sub,
  taskIn,
  tick,
} from "./support/nested.ts";

const ask = {
  id: "h",
  kind: "human",
  instructions: "Go on?",
  outcomes: ["done"],
};

/**
 * Three runs: the outer one has a step `x` of its own beside the nested run,
 * the middle one a question, and the bottom one a task.
 */
async function threeLevels() {
  const w = runWorld();
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  const bottom = defined(w, "bottom-flow", simple());
  const middle = defined(w, "middle-flow", {
    start: "s",
    nodes: [step("s"), sub("m", bottom), ask, endStep("done")],
    edges: [
      edge("s", "m"),
      edge("s", "h"),
      edge("m", "done"),
      edge("h", "done"),
    ],
  });
  const top = await startIn(w, {
    start: "p",
    nodes: [
      step("p"),
      sub("n", middle),
      step("x", { retry: 0 }),
      endStep("done"),
    ],
    edges: [
      edge("p", "n"),
      edge("p", "x"),
      edge("n", "done"),
      edge("x", "done"),
    ],
  });
  await tick(w);
  finish(w, top, "p");
  await tick(w, 2);
  const mid = childOf(w, top).id;
  finish(w, mid, "s");
  await tick(w, 3);
  const low = childOf(w, mid).id;
  return { w, top, mid, low, task: taskIn(w, low), x: taskIn(w, top, "x") };
}

const statuses = (w: World) => runs(w).map((r) => r.status);
const openAttempts = (w: World) =>
  runs(w)
    .flatMap((r) => w.runs.attempts(r.id))
    .filter((a) => a.state !== "ended");

describe("the end of the outer run", () => {
  it.each([
    [
      "a cancel",
      async (w: World, top: string) => {
        w.cancel.execute(new CancelRunCommand(top, "human"));
      },
      ["canceled", "canceled", "canceled"],
    ],
    [
      "a stop by the engine",
      async (w: World, top: string) => {
        await w.advance.execute(new AdvanceRunCommand(top, true));
      },
      ["ended", "canceled", "canceled"],
    ],
  ])("by %s ends all below it at once", async (_, end, ended) => {
    const { w, top, task, x } = await threeLevels();
    expect(w.questions.open()).toHaveLength(1);
    await end(w, top);
    expect(statuses(w)).toEqual(ended);
    expect(openAttempts(w)).toEqual([]);
    expect(w.nodeTasks.canceled.map((c) => c.taskId).sort()).toEqual(
      [task, x].sort(),
    );
    expect(w.questions.open()).toEqual([]);
  });

  it("by `decide end` ends all below it in the decision", async () => {
    const { w, top, task, x } = await threeLevels();
    w.nodeTasks.set(x, { state: "failed", error: "broke" });
    await w.advance.execute(new AdvanceRunCommand(top, false));
    const answer = w.decide.execute(
      new DecideNodeCommand({ agent: "builder", task: "t1" }, top, "x", {
        kind: "end",
      }),
    );
    expect(answer).toEqual({ kind: "decided" });
    expect(statuses(w)).toEqual(["open", "canceled", "canceled"]);
    expect(w.nodeTasks.canceled.map((c) => c.taskId)).toEqual([task]);
    expect(w.questions.open()).toEqual([]);
    await tick(w);
    expect(statuses(w)[0]).toBe("ended");
    expect(openAttempts(w)).toEqual([]);
  });
});

describe("a nested run on its own", () => {
  it("that is canceled holds the step above, and takes what is below", async () => {
    const { w, top, mid, task } = await threeLevels();
    w.cancel.execute(new CancelRunCommand(mid, "human"));
    expect(statuses(w)).toEqual(["open", "canceled", "canceled"]);
    expect(w.nodeTasks.canceled.map((c) => c.taskId)).toEqual([task]);
    await tick(w);
    expect(attemptOf(w, top, "n")).toMatchObject({
      state: "held",
      reason: "its nested run was canceled",
    });
  });

  it("does not go on when its parent is over", async () => {
    const { w, mid, low, task } = await threeLevels();
    const parent = w.runs.get(mid);
    if (!parent) throw new Error("no run");
    w.runs.save({ ...parent, status: "canceled" });
    await w.advance.execute(new AdvanceRunCommand(low, false));
    expect(w.runs.get(low)?.status).toBe("canceled");
    expect(w.nodeTasks.canceled.map((c) => c.taskId)).toEqual([task]);
  });
});
