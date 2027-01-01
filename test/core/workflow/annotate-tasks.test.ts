import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { AnnotateTasksQuery } from "../../../src/core/workflow/queries/annotate-tasks/annotate-tasks.query.ts";
import { AnnotateTasksUseCase } from "../../../src/core/workflow/queries/annotate-tasks/annotate-tasks.use-case.ts";
import { FindRunStepsUseCase } from "../../../src/core/workflow/queries/find-run-steps/find-run-steps.use-case.ts";
import { childrenOf, fakeWorkflows, task } from "./fakes.ts";

const annotate = (tasks: Task[]) =>
  new AnnotateTasksUseCase(
    new FindRunStepsUseCase(
      { children: childrenOf(tasks) },
      fakeWorkflows(),
      () => undefined,
    ),
  ).execute(new AnnotateTasksQuery(tasks));

describe("AnnotateTasksUseCase", () => {
  it("fills workflow and step, keeping the tasks in their order", () => {
    const lead = task("a");
    const child = task("c", { parentTaskId: "a", agent: "reviewer" });
    expect(annotate([child, lead])).toStrictEqual([
      { ...child, workflow: "dev-change", step: "review" },
      { ...lead, workflow: "dev-change", step: "review" },
    ]);
  });

  it("fills the workflow alone when there is no step", () => {
    const over = task("a", { state: "completed" });
    const ghost = task("b", { input: "Workflow: ghost\n\nx" });
    expect(annotate([over, ghost])).toStrictEqual([
      { ...over, workflow: "dev-change" },
      { ...ghost, workflow: "ghost" },
    ]);
  });

  it("leaves a task that is not a workflow run alone", () => {
    const plain = task("a", { input: "Please run Workflow: dev-change" });
    expect(annotate([plain])).toStrictEqual([plain]);
  });
});
