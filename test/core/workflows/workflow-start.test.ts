// `workflow` start: checked before the gate, asked once when it needs it.
import { describe, expect, it, vi } from "vitest";
import { resolveApproval } from "../../support/seed-approval.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { persistent } from "./support/shapes.ts";
import { turns } from "./support/workflow-turns.ts";

const graph = (extra: Record<string, unknown> = {}) =>
  content({
    nodes: [
      { ...agentStep, instructions: "Build it\nthen tell what changed" },
      { ...agentStep, id: "b", agent: "reviewer", instructions: "Read it" },
      { id: "done", kind: "end", name: "done", result: "success" },
    ],
    edges: [
      { from: "a", to: "b", on: "done" },
      { from: "b", to: "done", on: "done" },
    ],
    ...extra,
  });

const cheap = { action: "start", graph: graph(), budget_usd: 1 };
const dear = { action: "start", graph: graph(), budget_usd: 500 };

function world(path: "native" | "agentbus" = "native") {
  const made = turns();
  const task = made.task();
  const turn = made.turn({ task, path });
  const runs = () => made.store.workflowRuns.ofOwnerTask(task);
  const pending = () => made.store.approvals.pending();
  return {
    ...made,
    id: task,
    turn: turn.call,
    effects: turn.effects,
    runs,
    pending,
  };
}

const grant = (w: ReturnType<typeof world>) =>
  resolveApproval(w.store.approvals, w.pending()[0]?.id as string, true);

describe.each(["native", "agentbus"] as const)(
  "start on the %s path",
  (path) => {
    it("starts a run that needs no approval and says to end the turn", async () => {
      const w = world(path);
      const out = await w.turn(cheap);
      const [run] = w.runs();
      expect(out).toContain(`\`${run?.id}\``);
      expect(out).toContain("End your turn");
      expect(w.pending()).toEqual([]);
      expect(run).toMatchObject({ ownerAgent: "planner", made: "drawn" });
    });

    it("asks, starts once with the grant, and asks again after", async () => {
      const w = world(path);
      await w.turn(dear);
      expect(w.runs()).toEqual([]);
      expect(w.pending()).toHaveLength(1);
      grant(w);
      await w.turn(dear);
      expect(w.runs()).toHaveLength(1);
      await w.turn(dear);
      expect(w.runs()).toHaveLength(1);
      expect(w.pending()).toHaveLength(1);
    });

    it("asks again when a value changed", async () => {
      const w = world(path);
      await w.turn(dear);
      grant(w);
      await w.turn({ ...dear, budget_usd: 600 });
      await w.turn({ ...dear, graph: graph({ title: "Other" }) });
      expect(w.runs()).toEqual([]);
      expect(w.pending()).toHaveLength(2);
    });
  },
);

describe("start", () => {
  it("shows the human the whole start", async () => {
    const w = world();
    await w.turn(dear);
    const [asked] = w.pending();
    expect(asked?.args).toMatchObject({
      action: "start",
      title: "Review loop",
      why: expect.stringContaining("approval limit"),
      at_most: "$500.00",
      agents: "builder, reviewer",
      graph: expect.stringContaining("builder"),
      texts: [
        "step a, instructions:",
        "  Build it",
        "  then tell what changed",
        "step b, instructions:",
        "  Read it",
      ],
    });
  });

  it("shows the texts of a nested shape, and asks again for its next version", async () => {
    const w = world();
    const inner = content({ name: "inner" });
    await w.turn({ action: "define", graph: inner, persistent: true });
    const outer = content({
      nodes: [
        { id: "a", kind: "workflow", shape: "inner", outcomes: ["done"] },
        { id: "done", kind: "end", name: "done", result: "success" },
      ],
    });
    const call = { action: "start", graph: outer, budget_usd: 500 };
    await w.turn(call);
    expect(w.pending()[0]?.args.texts).toEqual([
      "shape inner, step a, instructions:",
      "  Do it",
    ]);
    grant(w);
    await w.turn({
      action: "define",
      shape: "inner",
      version: 1,
      graph: content({ name: "inner", title: "Second" }),
    });
    await w.turn(call);
    expect(w.runs()).toEqual([]);
    expect(w.pending()).toHaveLength(1);
  });

  it("answers every problem at once and asks the gate nothing", async () => {
    const w = world();
    const out = await w.turn({
      action: "start",
      graph: graph({
        nodes: [
          { ...agentStep, agent: "ghost1" },
          { ...agentStep, id: "b", agent: "ghost2" },
          { id: "done", kind: "end", name: "done", result: "success" },
        ],
      }),
      budget_usd: 500,
    });
    expect(out).toMatch(/\n[^\n]*ghost1/);
    expect(out).toMatch(/\n[^\n]*ghost2/);
    expect(w.pending()).toEqual([]);
    expect(w.runs()).toEqual([]);
    expect(w.store.shapes.list()).toEqual([]);
  });

  it("starts a stored shape by name, and that shape with another graph", async () => {
    const w = world();
    w.store.shapes.add(
      persistent({ id: "kept", name: "kept", scope: "global" }),
    );
    await w.turn({ action: "start", shape: "global:kept", budget_usd: 1 });
    const { start, nodes, edges } = graph();
    await w.turn({
      action: "start",
      shape: "kept",
      version: 1,
      graph: { start, nodes, edges },
      budget_usd: 1,
    });
    expect(
      w
        .runs()
        .map((r) => r.made)
        .sort(),
    ).toEqual(["adapted", "used"]);
  });

  it("needs a shape or a graph", async () => {
    const out = await world().turn({ action: "start" });
    expect(out).toContain("`start` needs `shape`, `graph` or both");
  });

  it("says what to do to an agent's message outside a task", async () => {
    const w = turns();
    const out = await w.turn({ from: "reviewer" }).call(cheap);
    expect(out).toContain("this one answers `reviewer`");
    expect(out).toContain("create_task");
  });

  it("leaves no task and no run when a write of the task fails", async () => {
    const w = turns();
    const opened = vi.spyOn(w.store.workflowRuns, "open");
    vi.spyOn(w.store.tasks, "append").mockImplementationOnce(() => {
      throw new Error("disk full");
    });

    await w
      .turn()
      .call(cheap)
      .catch(() => {});

    // The run was written, and rolled back with the task.
    const run = opened.mock.calls[0]?.[0];
    expect(run).toBeDefined();
    expect(w.store.workflowRuns.get(run?.id as string)).toBeNull();
    expect(w.store.tasks.list({ limit: 10 })).toEqual([]);
  });

  it("opens a task for the human's message, once, and shows its run there", async () => {
    const w = turns();
    const turn = w.turn();

    const out = await turn.call(cheap);
    const [, task, run] =
      /Opened the task `(t_\w+)` and started the run `([^`]+)`/.exec(out) ?? [];
    expect(out).toContain("told in this conversation when it ends");

    const again = await turn.call(cheap);
    expect(again).toContain(`already opened the task \`${task}\``);
    expect(w.store.tasks.list({ limit: 10 })).toHaveLength(1);

    const list = await turn.call({ action: "status" });
    expect(list).toContain("Runs started from this conversation");
    const status = await turn.call({ action: "status", run });
    expect(status).toContain(run);
    expect(status).not.toContain("error");

    const refused = await turn.call({ action: "cancel", run, reason: "x" });
    expect(refused).toContain("works only from the task of the run");
  });

  it("is refused in a turn that has completed its task", async () => {
    const w = world();
    await w.turn({ state: "completed", message: "done" }, "update_task");
    const out = await w.turn(cheap);
    expect(out).toContain("completed");
    expect(w.runs()).toEqual([]);
  });

  it("keeps the turn that started a run from completing its task", async () => {
    const w = world();
    await w.turn(cheap);
    const out = await w.turn(
      { state: "completed", message: "done" },
      "update_task",
    );
    expect(out).toContain("run");
    expect(w.effects.taskOps).toEqual([]);
  });

  it("is denied to an agent that uses no_workflows", async () => {
    const w = turns();
    const task = w.task("alpha", "blocked");
    const turn = w.turn({ agent: "blocked", task });
    await turn.call(cheap);
    expect(JSON.stringify(turn.effects.audit)).toContain("no_workflows");
    expect(w.store.workflowRuns.ofOwnerTask(task)).toEqual([]);
  });

  it("refuses a step for an agent that is offered no tools, by its name", async () => {
    const w = world();
    const out = await w.turn({
      action: "start",
      graph: graph({
        nodes: [
          { ...agentStep, agent: "judge" },
          { id: "done", kind: "end", name: "done", result: "success" },
        ],
        edges: [{ from: "a", to: "done", on: "done" }],
      }),
      budget_usd: 1,
    });
    expect(out).toContain("judge");
    expect(out).toContain("no tools");
    expect(w.runs()).toEqual([]);
  });
});
