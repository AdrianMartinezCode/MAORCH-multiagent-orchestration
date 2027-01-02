// The tool `finish_node`: offered only where there is a step to end.
import { describe, expect, it } from "vitest";
import { ListTurnToolsQuery } from "../../../src/core/engine/list-turn-tools/list-turn-tools.query.ts";
import { ListTurnToolsUseCase } from "../../../src/core/engine/list-turn-tools/list-turn-tools.use-case.ts";
import { AdvanceOpenRunsCommand } from "../../../src/features/workflows/commands/advance-open-runs/advance-open-runs.command.ts";
import { moveTask } from "../../support/seed-task.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { turns } from "./support/workflow-turns.ts";

/** A run of one step, started and advanced once; no server option. */
async function running(agent = "builder") {
  const w = turns((tool) => tool === "workflow");
  const owner = w.task();
  await w.turn({ task: owner }).call({
    action: "start",
    graph: content({
      nodes: [
        { ...agentStep, agent },
        { id: "done", kind: "end", name: "done", result: "success" },
      ],
    }),
    budget_usd: 1,
  });
  await w.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
  const run = w.store.workflowRuns.ofOwnerTask(owner)[0]?.id as string;
  const attempt = () => w.store.workflowRuns.attempts(run)[0];
  const by = attempt()?.by;
  const stepTask = by?.kind === "task" ? by.id : owner;
  if (by?.kind === "task") moveTask(w.store.tasks, by.id, "working");
  const offered = (id: string, task: string) =>
    new ListTurnToolsUseCase(w.toolOffers)
      .execute(new ListTurnToolsQuery(w.spec(id).spec, `task:${task}`))
      .some((t) => t.name === "finish_node");
  return { ...w, owner, run, attempt, stepTask, offered };
}

describe("finish_node offered", () => {
  it("is offered to the task of a running step, and to nobody else", async () => {
    const w = await running();
    expect(w.offered("builder", w.stepTask)).toBe(true);
    expect(w.offered("planner", w.owner)).toBe(false);
    expect(w.offered("builder", w.task("alpha", "builder"))).toBe(false);
    const other = w.turn({ agent: "builder", task: w.task() });
    expect(await other.call({ outcome: "done" }, "finish_node")).toContain(
      "unknown tool 'finish_node'",
    );
  });

  it("is offered to the owner while a step of its own waits", async () => {
    const w = await running("$owner");
    expect(w.offered("planner", w.owner)).toBe(true);
    const turn = w.turn({ task: w.owner });
    const out = await turn.call({ outcome: "done" }, "finish_node");
    expect(out).toContain("the run goes on");
    expect(w.attempt()?.state).toBe("ended");
    expect(w.offered("planner", w.owner)).toBe(false);
  });
});

describe.each(["native", "agentbus"] as const)(
  "finish_node on the %s path",
  (path) => {
    it("stores the outcome of a task's step", async () => {
      const w = await running();
      const turn = w.turn({ agent: "builder", task: w.stepTask, path });
      const out = await turn.call({ outcome: "done" }, "finish_node");
      expect(out).toContain("Stored. End your turn.");
      expect(w.attempt()?.outcome).toBe("done");
      expect(w.store.approvals.pending()).toEqual([]);
    });

    it("names every problem at once", async () => {
      const w = await running();
      const turn = w.turn({ agent: "builder", task: w.stepTask, path });
      const args = await turn.call({ item: 0, colour: "red" }, "finish_node");
      for (const word of ["outcome", "item", "colour"]) {
        expect(args).toContain(word);
      }
      const out = await turn.call(
        { outcome: "nope", outputs: { extra: "x" } },
        "finish_node",
      );
      expect(out).toContain("nope");
      expect(out).toContain("extra");
    });
  },
);

describe("finish_node and no_workflows", () => {
  it("never denies it", async () => {
    const w = await running("blocked");
    const turn = w.turn({ agent: "blocked", task: w.stepTask });
    const out = await turn.call({ outcome: "done" }, "finish_node");
    expect(out).toContain("Stored");
  });
});
