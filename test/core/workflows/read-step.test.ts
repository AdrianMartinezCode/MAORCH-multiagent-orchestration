// `workflow` status of one step: what it returned, whole, marked as data, and
// what an agent on a step may read of it.
import { describe, expect, it } from "vitest";
import { AdvanceOpenRunsCommand } from "../../../src/features/workflows/commands/advance-open-runs/advance-open-runs.command.ts";
import { heldMessage } from "../../../src/features/workflows/domain/model/owner-messages.ts";
import { moveTask } from "../../support/seed-task.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { turns } from "./support/workflow-turns.ts";

const REPORT = `${"line of the report\n".repeat(100)}LAST LINE`;

const graph = content({
  nodes: [
    {
      ...agentStep,
      outputs: [
        { name: "report", type: "text" },
        { name: "secret", type: "text" },
      ],
    },
    {
      ...agentStep,
      id: "b",
      agent: "reviewer",
      inputs: [{ node: "a", output: "report" }],
    },
    { id: "done", kind: "end", name: "done", result: "success" },
  ],
  edges: [
    { from: "a", to: "b", on: "done" },
    { from: "b", to: "done", on: "done" },
  ],
});

/** A run whose step `a` has returned and whose step `b` has its task. */
async function atB(report = REPORT, secret = "hidden") {
  const w = turns();
  const task = w.task();
  const owner = w.turn({ task });
  await owner.call({ action: "start", graph, budget_usd: 1 });
  const run = w.store.workflowRuns.ofOwnerTask(task)[0]?.id as string;
  const advance = () =>
    w.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
  const workOf = (step: string) => {
    const by = w.store.workflowRuns
      .attempts(run)
      .findLast((a) => a.node === step)?.by;
    if (by?.kind !== "task") throw new Error(`no task for ${step}`);
    return by.id;
  };
  await advance();
  const first = workOf("a");
  moveTask(w.store.tasks, first, "working");
  await w
    .turn({ agent: "builder", task: first })
    .call({ outcome: "done", outputs: { report, secret } }, "finish_node");
  moveTask(w.store.tasks, first, "completed");
  await advance();
  await advance();
  const second = w.turn({ agent: "reviewer", task: workOf("b") });
  const status = (extra: Record<string, unknown>, call = owner.call) =>
    call({ action: "status", run, ...extra });
  return { ...w, run, status, asStep: second.call };
}

describe("status of one step", () => {
  it("gives the outcome and every output whole, each line marked", async () => {
    const w = await atB();
    const out = await w.status({ node: "a" });
    expect(out).toContain("step `a`, execution 1 of 1");
    expect(out).toContain("`done`");
    expect(out).toContain("data");
    expect(out).toContain("> LAST LINE");
    expect(out).toContain("`secret`:\n> hidden");
    expect(out).not.toMatch(/^line of the report/m);
  });

  it("gives a step on its inputs only, and no more", async () => {
    const w = await atB();
    const out = await w.status({ node: "a" }, w.asStep);
    expect(out).toContain("> LAST LINE");
    expect(out).not.toContain("hidden");
    expect(out).not.toContain("`done`");
  });

  it.each([
    [{}, "reads only its inputs"],
    [{ node: "b" }, "reads only its inputs"],
  ])("refuses an agent on a step %o", async (extra, problem) => {
    const w = await atB();
    const out = await w.status(extra, w.asStep);
    expect(out).toContain(problem);
    expect(out).not.toContain("hidden");
  });

  it("gives a long answer in parts and says how to get the next", async () => {
    // One line of 15,000 characters and one of 14,000: too much for one.
    const w = await atB("x".repeat(15_000), "y".repeat(14_000));
    const first = await w.status({ node: "a" });
    expect(first.length).toBeLessThan(21_000);
    expect(first).toContain("Part 1 of 2.");
    expect(first).toContain(
      `\`workflow\` (\`action: "status"\`, \`run: "${w.run}"\`, \`node: "a"\`, \`part: 2\`)`,
    );
    const rest = await w.status({ node: "a", part: 2 });
    const marked = `${first}\n${rest}`.split("\n").filter((l) => l[0] === ">");
    const count = (c: string) => marked.join("").split(c).length - 1;
    expect([count("x"), count("y")]).toEqual([15_000, 14_000]);
    expect(await w.status({ node: "a", part: 9 })).toContain("has 2 parts");
  });

  it("says what is wrong with a step or an execution that is not there", async () => {
    const w = await atB();
    expect(await w.status({ node: "nope" })).toContain(
      "has no step `nope`. Its steps: `a`, `b`, `done`.",
    );
    expect(await w.status({ node: "a", execution: 3 })).toContain(
      "has 1 execution",
    );
  });

  it("refuses `item` without `node`", async () => {
    const w = await atB();
    expect(await w.status({ item: 1 })).toContain("go with `node`");
  });

  it("is the call that a shortened message names", async () => {
    const text = heldMessage({
      workflow: "W",
      run: "r1",
      step: "a",
      takeable: [],
      needs: [],
      reason: { kind: "edge", on: "done", outputs: { report: REPORT } },
    });
    expect(text).toContain(
      '(Shortened here. Whole: `workflow` (`action: "status"`, `run: "r1"`, `node: "a"`).)',
    );
  });
});
