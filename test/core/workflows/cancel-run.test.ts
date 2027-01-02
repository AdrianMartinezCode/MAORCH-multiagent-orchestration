import { describe, expect, it } from "vitest";
import { CancelRunCommand } from "../../../src/features/workflows/commands/cancel-run/cancel-run.command.ts";
import { InvalidRunStepError } from "../../../src/features/workflows/domain/errors/invalid-run-step.error.ts";
import { RunNotFoundError } from "../../../src/features/workflows/domain/errors/run-not-found.error.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { attempt, graphRevision, storedRun } from "./support/stored-runs.ts";

/** The open run `r1` of `t1`, with a nested run `r2` and one inside it, `r3`. */
function world() {
  const w = runWorld();
  w.ownerTasks.put({ requesters: ["human", "lead"] });
  const parent = (runId: string) => ({
    runId,
    node: "a",
    execution: 1,
    try: 1,
  });
  w.runs.open(storedRun(), graphRevision("r1"));
  w.runs.open(
    storedRun({ id: "r2", parent: parent("r1") }),
    graphRevision("r2"),
  );
  w.runs.open(
    storedRun({ id: "r3", parent: parent("r2") }),
    graphRevision("r3"),
  );
  w.runs.addAttempt(
    attempt({ state: "running", by: { kind: "run", id: "r2" } }),
  );
  w.runs.addAttempt(
    attempt({
      runId: "r3",
      state: "running",
      by: { kind: "task", id: "task-1" },
    }),
  );
  w.runs.addAttempt(
    attempt({
      runId: "r3",
      node: "b",
      state: "ended",
      by: { kind: "task", id: "task-0" },
    }),
  );
  w.nodeTasks.states.set("task-1", {
    state: "working",
    costUsd: 0.5,
    tainted: false,
    agent: "builder",
    thread: "task:task-1",
  });
  return w;
}

const cancel = (
  w: ReturnType<typeof world>,
  by: "human" | "builder" | "lead" | "other" = "human",
  task?: string,
  runId = "r1",
) => w.cancel.execute(new CancelRunCommand(runId, by as never, task));

describe("cancel-run", () => {
  it.each([
    ["the human", "human" as const, undefined],
    ["the owner in its task", "builder" as const, "t1"],
    ["a requester of the owner task", "lead" as const, "t9"],
  ])("lets %s cancel", (_, by, task) => {
    const w = world();

    expect(cancel(w, by, task)).toBe(true);
    expect(w.runs.get("r1")?.status).toBe("canceled");
  });

  it.each([
    ["another agent", "other" as const, "t1", "r1"],
    ["the owner in another task", "builder" as const, "t9", "r1"],
    ["anyone, of an unknown run", "human" as const, undefined, "r9"],
  ])("finds no run for %s", (_, by, task, runId) => {
    const w = world();

    expect(() => cancel(w, by, task, runId)).toThrow(RunNotFoundError);
    expect(w.runs.get("r1")?.status).toBe("open");
  });

  it("refuses a nested run", () => {
    const w = world();

    expect(() => cancel(w, "human", undefined, "r2")).toThrow(
      InvalidRunStepError,
    );
    expect(w.runs.get("r2")?.status).toBe("open");
  });

  it("cancels the run and every nested run", () => {
    const w = world();

    cancel(w);

    for (const id of ["r1", "r2", "r3"]) {
      expect(w.runs.get(id)).toMatchObject({
        status: "canceled",
        endedAt: "2027-01-01T00:00:00.000Z",
      });
    }
  });

  it("ends every attempt that has not ended, with an error", () => {
    const w = world();

    cancel(w);

    const [open, done] = w.runs.attempts("r3");
    for (const ended of [w.runs.attempts("r1")[0], open]) {
      expect(ended).toMatchObject({
        state: "ended",
        error: expect.any(String),
      });
    }
    expect(done?.error).toBeUndefined();
  });

  it("cancels the tasks, takes their cost and announces it", () => {
    const w = world();

    cancel(w);

    expect(w.nodeTasks.canceled.map((c) => c.taskId)).toEqual(["task-1"]);
    expect(w.runs.attempts("r3")[0]?.costUsd).toBe(0.5);
    expect(w.nodeTasks.announced).toEqual(["cancel task-1"]);
  });

  it("changes nothing the second time", () => {
    const w = world();
    cancel(w);

    expect(cancel(w)).toBe(false);
    expect(w.nodeTasks.canceled).toHaveLength(1);
    expect(w.ownerThreads.sent).toHaveLength(1);
  });

  it("changes nothing of an ended run", () => {
    const w = runWorld();
    w.runs.open(storedRun({ status: "ended" }), graphRevision());

    expect(w.cancel.execute(new CancelRunCommand("r1", "human"))).toBe(false);
    expect(w.runs.get("r1")?.status).toBe("ended");
    expect(w.ownerThreads.sent).toHaveLength(0);
  });

  it("tells the owner's thread once and announces it", () => {
    const w = world();

    cancel(w);

    expect(w.ownerThreads.sent).toMatchObject([
      { thread: "th1", to: "builder" },
    ]);
    expect(w.ownerThreads.announced).toEqual(["th1"]);
  });

  it("does not tell the owner what it did itself", () => {
    const w = world();

    cancel(w, "builder", "t1");

    expect(w.ownerThreads.sent).toHaveLength(0);
  });
});
