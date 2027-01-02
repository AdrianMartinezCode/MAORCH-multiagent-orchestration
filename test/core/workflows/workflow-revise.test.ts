// `workflow` revise: checked before the gate, and what the human is shown when
// it needs an approval.
import { describe, expect, it } from "vitest";
import { resolveApproval } from "../../support/seed-approval.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { turns } from "./support/workflow-turns.ts";

const end = { id: "done", kind: "end", name: "done", result: "success" };

const second = {
  ...agentStep,
  id: "b",
  agent: "builder",
  instructions: "Check it\nand say how",
};

const longer = {
  start: "a",
  nodes: [agentStep, second, end],
  edges: [
    { from: "a", to: "b", on: "done" },
    { from: "b", to: "done", on: "done" },
  ],
};

async function started(path: "native" | "agentbus" = "native") {
  const w = turns();
  const task = w.task();
  const turn = w.turn({ task, path });
  await turn.call({ action: "start", graph: content(), budget_usd: 1 });
  const run = w.store.workflowRuns.ofOwnerTask(task)[0]?.id as string;
  const now = () => w.store.workflowRuns.get(run);
  const revise = (extra: Record<string, unknown>) =>
    turn.call({ action: "revise", run, reason: "more checks", ...extra });
  return { ...w, run, now, revise, call: turn.call };
}

describe.each(["native", "agentbus"] as const)(
  "revise on the %s path",
  (path) => {
    it("changes the run and says what changed and to end the turn", async () => {
      const w = await started(path);
      const out = await w.revise({ graph: longer });
      expect(out).toContain(`\`${w.run}\``);
      expect(out).toContain("added: `b`");
      expect(out).toContain("End your turn");
      expect(w.now()?.state.graph.nodes.map((n) => n.id)).toContain("b");
      expect(w.store.approvals.pending()).toEqual([]);
    });

    it("asks with all that changes, and a grant revises", async () => {
      const w = await started(path);
      const call = { graph: longer, budget_usd: 1000 };
      await w.revise(call);
      const [asked] = w.store.approvals.pending();
      expect(asked?.args).toMatchObject({
        action: "revise",
        workflow: "Review loop",
        run: w.run,
        why: expect.stringContaining("approval limit"),
        reason: "more checks",
        budget: "before $1.00, after $1000.00",
        texts: ["step b, instructions:", "  Check it", "  and say how"],
      });
      const changes = String(asked?.args["graph_changes"]);
      expect(changes).toContain("+ step b: agent");
      expect(changes).toContain("- edge a -> done on done");
      expect(changes).toContain("+ edge a -> b on done");
      expect(changes).not.toContain("step a");
      expect(w.now()?.state.revision).toBe(0);

      resolveApproval(w.store.approvals, asked?.id as string, true);
      expect(await w.revise(call)).toContain("Revised");
      expect(w.now()?.budgetUsd).toBe(1000);
    });
  },
);

describe("revise", () => {
  it("shows no change of the graph when only the budget is raised", async () => {
    const w = await started();
    await w.revise({ budget_usd: 1000 });
    const [asked] = w.store.approvals.pending();
    expect(asked?.args).toMatchObject({ graph_changes: "none", texts: [] });
  });

  it("answers every problem, asks nothing and stores nothing", async () => {
    const w = await started();
    const attempts = w.store.workflowRuns.attempts(w.run);
    const out = await w.revise({
      graph: { ...longer, edges: [{ from: "a", to: "nowhere", on: "done" }] },
      budget_usd: 1000,
    });
    expect(out).toMatch(/^error: \d+ problems:\n/);
    expect(out).toContain("nowhere");
    expect(w.store.approvals.pending()).toEqual([]);
    expect(out.split("No node is named").length).toBe(2);
    expect(w.now()?.state.revision).toBe(0);
    expect(w.now()?.budgetUsd).toBe(1);
    expect(w.store.workflowRuns.attempts(w.run)).toEqual(attempts);
  });

  it("asks again when the run was revised since the approval", async () => {
    const w = await started();
    await w.revise({ budget_usd: 1000 });
    const [first] = w.store.approvals.pending();
    await w.revise({ graph: longer });
    resolveApproval(w.store.approvals, first?.id as string, true);
    await w.revise({ budget_usd: 1000 });
    expect(w.now()?.budgetUsd).toBe(1);
    expect(w.store.approvals.pending()).toHaveLength(1);
  });

  it.each([
    [{ reason: "x" }, "at least one of `graph`, `parameters`, `budget_usd`"],
    [{ budget_usd: 2 }, "`revise` needs `reason`"],
    [{ reason: "x", budget_usd: 2, shape: "s" }, "`shape`: `revise` does not"],
  ])("refuses %o", async (extra, problem) => {
    const w = turns();
    const turn = w.turn({ task: w.task() });
    const call = { action: "revise", run: "r", ...extra };
    expect(await turn.call(call)).toContain(problem);
  });

  it("refuses the run of another task", async () => {
    const w = await started();
    const other = w.turn({ task: w.task() });
    const out = await other.call({
      action: "revise",
      run: w.run,
      reason: "x",
      budget_usd: 2,
    });
    expect(out).toContain("Only the owner");
    expect(w.now()?.budgetUsd).toBe(1);
  });
});
