// `workflow` status: a run as lines a model reads at a glance.
import { describe, expect, it } from "vitest";
import { content } from "./support/shape-use-cases.ts";
import { loopedRun } from "./support/status-run.ts";
import { turns } from "./support/workflow-turns.ts";

describe("status of a run", () => {
  it("shows the run, what waits for the agent, steps, items and loops", async () => {
    const w = await loopedRun();
    const out = await w.call({ action: "status", run: w.run });

    expect(out).toContain(
      `Run \`${w.run}\` of workflow \`review-loop\`: open.`,
    );
    expect(out).toMatch(/Spent \$\d+\.\d\d of \$1\.00\./);
    expect(out).toMatch(/Executions: \d+ of \d+\./);
    const waits = out.indexOf("Waits for you:");
    expect(waits).toBeGreaterThan(0);
    expect(waits).toBeLessThan(out.indexOf("Steps:"));
    expect(out).toContain(
      `\`workflow\` (\`action: "decide"\`, \`run: "${w.run}"\`, \`node: "each"\`, \`item: 2\``,
    );
    expect(out).toMatch(/- `fix`: ended with `done`, 2 executions/);
    expect(out).toMatch(/- `check`: ended with `pass`, 2 executions/);
    expect(out).toMatch(/- `each`: running, 1 execution/);
    expect(out).toContain("items: 1 ended, 0 running, 0 waiting, 1 held");
    expect(out).toContain("outputs: `report`");
    expect(out).not.toContain("OUTPUT-VALUE");
    expect(out).toContain("- `check` -> `fix` on `changes`: 1 of 2");
    expect(out.indexOf("- `fix`")).toBeLessThan(out.indexOf("- `check`"));
    expect(out.indexOf("- `check`")).toBeLessThan(out.indexOf("- `each`"));
  });

  it("cuts an error and says where to read it whole", async () => {
    const w = await loopedRun();
    const last = w.store.workflowRuns
      .attempts(w.run)
      .findLast((a) => a.state === "held");
    if (!last) throw new Error("no held attempt");
    const reason = `${"x".repeat(600)}\nnot a line of its own`;
    w.store.workflowRuns.changeAttempt({ ...last, reason });

    const out = await w.call({ action: "status", run: w.run });

    expect(out).toContain(`${"x".repeat(500)}… (cut; whole: \`get_task\` on`);
    expect(out).not.toContain("x".repeat(501));
  });

  it("does not show a run to an agent of another task", async () => {
    const w = await loopedRun();
    const other = w.turn({ agent: "builder", task: w.task("beta", "builder") });
    const out = await other.call({ action: "status", run: w.run });
    expect(out).not.toContain("review-loop");
    expect(out).toContain(w.run);
    expect(await other.call({ action: "status" })).toBe(
      "This task has no runs.",
    );
  });

  it("lists the runs of the task, newest first", async () => {
    const w = turns();
    const task = w.task();
    const turn = w.turn({ task });
    await turn.call({ action: "start", graph: content(), budget_usd: 1 });
    await turn.call({
      action: "start",
      graph: content({ name: "second" }),
      budget_usd: 1,
    });
    const ids = w.store.workflowRuns.ofOwnerTask(task).map((r) => r.id);
    const out = await turn.call({ action: "status" });
    const lines = out.split("\n").filter((l) => l.startsWith("- "));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("`second`: open");
    expect(lines[1]).toContain("`review-loop`: open");
    for (const id of ids) expect(out).toContain(id);
  });
});
