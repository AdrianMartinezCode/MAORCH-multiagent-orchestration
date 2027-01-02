// A run with a loop, a list and a held item, for the tests of what shows a run.
import { AdvanceOpenRunsCommand } from "../../../../src/features/workflows/commands/advance-open-runs/advance-open-runs.command.ts";
import { moveTask } from "../../../support/seed-task.ts";
import { content } from "./shape-use-cases.ts";
import { turns } from "./workflow-turns.ts";

const step = (id: string, agent: string, extra: Record<string, unknown>) => ({
  id,
  kind: "agent",
  agent,
  instructions: `Do ${id}`,
  outcomes: ["done"],
  ...extra,
});

/** fix -> check, which loops back once, then `each` over two files. */
export const looped = content({
  start: "fix",
  parameters: [
    { name: "files", type: "list", description: "Files", required: true },
  ],
  nodes: [
    step("fix", "builder", { outputs: [{ name: "report", type: "text" }] }),
    step("check", "reviewer", { outcomes: ["pass", "changes"] }),
    step("each", "builder", { for_each: { over: { parameter: "files" } } }),
    { id: "done", kind: "end", name: "done", result: "success" },
  ],
  edges: [
    { from: "fix", to: "check", on: "done" },
    { from: "check", to: "fix", on: "changes", max_times: 2 },
    { from: "check", to: "$owner", on: "exhausted" },
    { from: "check", to: "each", on: "pass" },
    { from: "each", to: "done", on: "done" },
  ],
});

/**
 * The run as it stands when the second item of `each` failed: `check` asked for
 * changes once and then passed, and the first item ended.
 */
export async function loopedRun(w = turns(), task = w.task()) {
  const turn = w.turn({ task });
  const answer = await turn.call({
    action: "start",
    graph: looped,
    parameters: { files: ["a.ts", "b.ts"] },
    budget_usd: 1,
  });
  const run = w.store.workflowRuns.ofOwnerTask(task)[0]?.id as string;
  if (!run) throw new Error(answer);
  const attempts = () => w.store.workflowRuns.attempts(run);
  let checks = 0;
  for (let i = 0; i < 20; i++) {
    if (attempts().some((a) => a.state === "held")) break;
    await w.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
    for (const { node, item, state, by } of attempts()) {
      if (state !== "running" || by?.kind !== "task") continue;
      moveTask(w.store.tasks, by.id, "working");
      if (item === 1) {
        moveTask(w.store.tasks, by.id, "canceled");
        continue;
      }
      const agent = node === "check" ? "reviewer" : "builder";
      const args =
        node === "check"
          ? { outcome: checks++ === 0 ? "changes" : "pass" }
          : node === "fix"
            ? { outcome: "done", outputs: { report: "OUTPUT-VALUE" } }
            : { outcome: "done" };
      await w.turn({ agent, task: by.id }).call(args, "finish_node");
      moveTask(w.store.tasks, by.id, "completed");
    }
  }
  return { ...w, id: task, run, call: turn.call };
}
