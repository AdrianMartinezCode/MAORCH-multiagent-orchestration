// Demo runs from before workflows were graphs, as older databases hold them: a
// loop told by its text alone (ADR 0119), and an adaptive run with its stored
// plan (ADR 0120). Tasks and rows only; nothing runs.

import type { PlanStep } from "../src/features/plans/domain/model/plan.ts";
import type { Repositories } from "../src/main/repositories.ts";
import { storeOldPlan } from "../test/support/plans.ts";
import { moveTask, seedTask } from "../test/support/seed-task.ts";

function run(store: Repositories, workflow: string, request: string) {
  const task = seedTask(store.tasks, {
    agent: "lead",
    requestedBy: "human",
    input: `Workflow: ${workflow}\nWorkspace: /home/demo/app\n\n${request}`,
    budgetUsd: 14,
  });
  moveTask(store.tasks, task.id, "working");
  return task;
}

/** A subtask that the run `parent` handed out; `result` is absent while it works. */
function sub(
  store: Repositories,
  parent: string,
  agent: string,
  input: string,
  result?: string,
) {
  const t = seedTask(store.tasks, {
    agent,
    requestedBy: "lead",
    parentTaskId: parent,
    input,
  });
  moveTask(store.tasks, t.id, "working");
  if (result !== undefined)
    moveTask(store.tasks, t.id, "completed", { result });
  store.tasks.addCost(t.id, 0.4);
}

function seedLoop(store: Repositories): void {
  const { id } = run(
    store,
    "verify-change",
    "Add a --json flag to `pnpm cli teams`.",
  );
  const turn = (agent: string, file: string, result: string) =>
    sub(
      store,
      id,
      agent,
      `Workflow: verify-change, file: ${file}, iteration: 1/3\n\nDo ${file}.`,
      result,
    );
  turn("builder", "make.md", "Branch `claude/teams-json`.");
  turn(
    "verifier",
    "run-checks.md",
    "Verdict: pass\nChecked: pnpm check exit 0",
  );
  turn("reviewer", "review.md", "Verdict: pass");
  moveTask(store.tasks, id, "completed", {
    result: "Passed in 1 iteration on `claude/teams-json`.",
  });
}

function seedAdaptive(store: Repositories, path: string): void {
  const { id } = run(
    store,
    "adaptive-change",
    "Add GET /api/health with uptime and queue depth, and show it in the page header.",
  );
  const step = (
    name: string,
    title: string,
    dependsOn: string[],
  ): PlanStep => ({
    id: name,
    template: name,
    title,
    dependsOn,
    acceptance: [],
  });
  const first = [
    step("scout", "Find where the server routes and the header live", []),
    step("build", "Build the endpoint and badge", ["scout"]),
  ];
  const plan = {
    size: "medium",
    rationale: "A new route plus a header change: two areas.",
    risks: ["the header layout at phone width"],
  };
  sub(
    store,
    id,
    "scout",
    "Workflow: adaptive-change, step: scout\n\nDo scout.",
    "Done.",
  );
  storeOldPlan(path, {
    taskId: id,
    workflow: "adaptive-change",
    approval: "approved",
    approvedVersion: 2,
    approvalBy: "lead",
    revisions: [
      { ...plan, steps: first, by: "planner" },
      {
        ...plan,
        steps: [...first, step("ui-check", "Check the badge", ["build"])],
        reason: "The scout found the header is shared by every view.",
        by: "lead",
      },
    ],
  });
  sub(
    store,
    id,
    "builder",
    "Workflow: adaptive-change, step: build\n\nDo build.",
  );
}

export function seedOldRuns(store: Repositories, path: string): void {
  seedLoop(store);
  seedAdaptive(store, path);
}
