// `workflow` decide and cancel: whose run it is, and what asks the human.
import { describe, expect, it } from "vitest";
import { AdvanceOpenRunsCommand } from "../../../src/features/workflows/commands/advance-open-runs/advance-open-runs.command.ts";
import { resolveApproval } from "../../support/seed-approval.ts";
import { moveTask } from "../../support/seed-task.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { turns } from "./support/workflow-turns.ts";

/** A started run of one step whose tasks failed, so the step is held. */
async function held(path: "native" | "agentbus" = "native") {
  const w = turns();
  const task = w.task();
  const turn = w.turn({ task, path });
  await turn.call({ action: "start", graph: content(), budget_usd: 1 });
  const run = w.store.workflowRuns.ofOwnerTask(task)[0]?.id as string;
  const last = () => w.store.workflowRuns.attempts(run).at(-1);
  for (let i = 0; i < 6 && last()?.state !== "held"; i++) {
    await w.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
    const by = last()?.by;
    if (last()?.state === "running" && by?.kind === "task") {
      moveTask(w.store.tasks, by.id, "working");
      moveTask(w.store.tasks, by.id, "failed");
    }
  }
  expect(last()?.state).toBe("held");
  const status = () => w.store.workflowRuns.get(run)?.status;
  return { ...w, id: task, run, last, status, call: turn.call };
}

const reviewed = [
  { ...agentStep, agent: "reviewer" },
  { id: "done", kind: "end", name: "done", result: "success" },
];

const decide = (run: string, extra: Record<string, unknown>) => ({
  action: "decide",
  run,
  node: "a",
  ...extra,
});

describe.each(["native", "agentbus"] as const)(
  "decide on the %s path",
  (path) => {
    it("takes an edge and says what happens next", async () => {
      const w = await held(path);
      const out = await w.call(decide(w.run, { decision: "take", on: "done" }));
      expect(out).toContain("`done`");
      expect(out).toContain("end your turn");
      expect(w.last()?.state).toBe("ended");
      expect(w.store.approvals.pending()).toEqual([]);
    });

    it("asks before running again a step that the gate asked about", async () => {
      const w = await held(path);
      const attempt = w.last();
      if (!attempt) throw new Error("no attempt");
      w.store.workflowRuns.changeAttempt({ ...attempt, askedRule: "ask_me/1" });
      const again = decide(w.run, { decision: "again" });
      await w.call(again);
      expect(w.last()?.state).toBe("held");
      const [asked] = w.store.approvals.pending();
      expect(asked?.args).toMatchObject({
        action: "decide",
        step: "a",
        texts: ["step a, instructions:", "  Do it"],
      });
      resolveApproval(w.store.approvals, asked?.id as string, true);
      await w.call(again);
      expect(w.last()?.state).not.toBe("held");
    });
  },
);

describe("decide", () => {
  it.each([
    [{ decision: "take" }, "`take` needs `on`"],
    [{ decision: "skip", on: "done" }, "`on` goes only with `take`"],
    [{ decision: "end", outputs: {} }, "`outputs` goes only with `take`"],
    [{ decision: "redo" }, "`decision` must be one of"],
  ])("refuses %o", async (extra, problem) => {
    const w = turns();
    const turn = w.turn({ task: w.task() });
    expect(await turn.call(decide("x", extra))).toContain(problem);
  });

  it("refuses another task, and asks nothing", async () => {
    const w = await held();
    const other = w.turn({ task: w.task() });
    const out = await other.call(decide(w.run, { decision: "end" }));
    expect(out).toContain("Only the owner");
    expect(w.status()).toBe("open");
  });
});

describe("cancel", () => {
  const cancel = (run: string) => ({
    action: "cancel",
    run,
    reason: "not needed",
  });

  it.each(["native", "agentbus"] as const)(
    "cancels a run of its own task on the %s path",
    async (path) => {
      const w = await held(path);
      const out = await w.call(cancel(w.run));
      expect(out).toContain("canceled");
      expect(w.status()).toBe("canceled");
      expect(w.store.approvals.pending()).toEqual([]);
    },
  );

  it("cancels a run of a task below, from the task above", async () => {
    const w = turns();
    const top = w.task();
    const below = w.task("alpha", "builder", top);
    await w.turn({ agent: "builder", task: below }).call({
      action: "start",
      graph: content({ nodes: reviewed, edges: [...content().edges] }),
      budget_usd: 1,
    });
    const run = w.store.workflowRuns.ofOwnerTask(below)[0]?.id as string;
    // Another task of `planner`, which is not above this one.
    const stranger = await w.turn({ task: w.task() }).call(cancel(run));
    expect(stranger).toContain("No run of yours");
    expect(w.store.workflowRuns.get(run)?.status).toBe("open");
    const out = await w.turn({ task: top }).call(cancel(run));
    expect(out).toContain("canceled");
    expect(w.store.workflowRuns.get(run)?.status).toBe("canceled");
  });

  it("does not find a run of a task above, or of another task", async () => {
    const w = await held();
    const below = w.task("alpha", "builder", w.id);
    for (const turn of [
      w.turn({ agent: "builder", task: below }),
      w.turn({ task: w.task() }),
    ]) {
      expect(await turn.call(cancel(w.run))).toContain("No run of yours");
    }
    expect(w.status()).toBe("open");
  });
});
