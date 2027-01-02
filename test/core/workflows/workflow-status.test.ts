// `workflow` status: a run as lines a model reads at a glance.
import { describe, expect, it } from "vitest";
import { AdvanceOpenRunsCommand } from "../../../src/features/workflows/commands/advance-open-runs/advance-open-runs.command.ts";
import { moveTask } from "../../support/seed-task.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { loopedRun } from "./support/status-run.ts";
import { turns } from "./support/workflow-turns.ts";

const end = { id: "done", kind: "end", name: "done", result: "success" };

/** a -> done, with `extra` on the step. */
const one = (extra: Record<string, unknown>) =>
  content({ nodes: [{ ...agentStep, ...extra }, end] });

/** A started run, advanced once; `inner` is a shape that it may nest. */
async function advanced(args: Record<string, unknown>, inner?: unknown) {
  const w = turns();
  const task = w.task();
  const turn = w.turn({ task });
  if (inner) {
    await turn.call({ action: "define", graph: inner, persistent: true });
  }
  const answer = await turn.call({ action: "start", budget_usd: 1, ...args });
  const advance = () =>
    w.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
  await advance();
  await advance();
  const run = w.store.workflowRuns.ofOwnerTask(task).find((r) => !r.parent)
    ?.id as string;
  if (!run) throw new Error(answer);
  return { ...w, task, run, advance, call: turn.call };
}

const waitsIn = (out: string): string[] =>
  /\nWaits for you:\n((?:- .*\n)+)/.exec(out)?.[1]?.trim().split("\n") ?? [];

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

  it("names `finish_node` for a step of the owner", async () => {
    const w = await advanced({ graph: one({ agent: "$owner" }) });
    const out = await w.call({ action: "status", run: w.run });

    expect(waitsIn(out)).toEqual([
      `- run \`${w.run}\`, step \`a\`: do it, then \`finish_node\` (\`run: "${w.run}"\`, \`node: "a"\`) with \`outcome\` one of "done"`,
    ]);
  });

  it("names `reply_task` for a question of a step", async () => {
    const w = await advanced({ graph: one({}) });
    const by = w.store.workflowRuns.attempts(w.run)[0]?.by;
    if (by?.kind !== "task") throw new Error("the step has no task");
    moveTask(w.store.tasks, by.id, "working");
    moveTask(w.store.tasks, by.id, "input-required", {
      question: "Which one?",
    });
    await w.advance();

    const out = await w.call({ action: "status", run: w.run });

    expect(waitsIn(out)).toEqual([
      `- run \`${w.run}\`, step \`a\`: its agent asks: answer with \`reply_task\` on task \`${by.id}\``,
    ]);
  });

  it("lists nested runs, and what waits in the open one", async () => {
    const inside = (id: string) => ({
      id,
      kind: "workflow",
      shape: "inner",
      outcomes: ["done"],
    });
    const w = await advanced(
      {
        graph: content({
          start: "first",
          nodes: [inside("first"), inside("second"), end],
          edges: [
            { from: "first", to: "second", on: "done" },
            { from: "second", to: "done", on: "done" },
          ],
        }),
      },
      { ...one({ agent: "$owner" }), name: "inner" },
    );
    // The step of the first nested run ends, and the second one starts.
    await w.advance();
    expect(await w.call({ outcome: "done" }, "finish_node")).toContain(
      "your step is over",
    );
    await w.advance();
    await w.advance();
    await w.advance();
    const attempts = w.store.workflowRuns.attempts(w.run);
    const nested = (step: string) =>
      attempts.find((a) => a.node === step)?.by?.id as string;

    const out = await w.call({ action: "status", run: w.run });

    expect(out).toContain(
      [
        "Nested runs:",
        `- \`${nested("first")}\` \`inner\`, at step \`first\`: ended, result \`success\``,
        `- \`${nested("second")}\` \`inner\`, at step \`second\`: open`,
      ].join("\n"),
    );
    expect(out).toContain(`nested run \`${nested("second")}\``);
    expect(waitsIn(out)).toEqual([
      `- run \`${nested("second")}\`, step \`a\`: do it, then \`finish_node\` (\`run: "${nested("second")}"\`, \`node: "a"\`) with \`outcome\` one of "done"`,
    ]);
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
