import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { Task } from "../src/core/task/domain/model/task.ts";
import { FindRunStepsUseCase } from "../src/core/workflow/queries/find-run-steps/find-run-steps.use-case.ts";
import { ListThreadWorkflowsQuery } from "../src/core/workflow/queries/list-thread-workflows/list-thread-workflows.query.ts";
import { ListThreadWorkflowsUseCase } from "../src/core/workflow/queries/list-thread-workflows/list-thread-workflows.use-case.ts";
import {
  fakeWorkflows,
  listSubtasksOf,
  listWorkflowTasksOf,
  ownerPlace,
  placesFake,
  stepPlace,
} from "./core/workflow/fakes.ts";
import { enqueue } from "./support/messages.ts";
import { seedTask } from "./support/seed-task.ts";
import { applyChanges } from "./support/tasks.ts";

let store: SqliteDatabase;

beforeEach(() => {
  store = new SqliteDatabase(":memory:");
});

afterEach(() => store.close());

const titleOf = (thread: string) =>
  store.threads().find((t) => t.id === thread)?.title;

describe("thread titles", () => {
  it("titles a task thread by what was asked, not by an answer sent into it", () => {
    // A task whose own message is not in the thread (seeded, or imported).
    const task = seedTask(store.tasks, {
      agent: "researcher",
      requestedBy: "human",
      input: "Survey queue designs\nwith detail",
    });
    enqueue(store, {
      thread: task.thread,
      from: "human",
      to: "researcher",
      kind: "reply",
      body: "Yes, go ahead with the second option",
      hops: 0,
    });
    expect(titleOf(task.thread)).toBe("Survey queue designs");
  });

  it("titles a task thread by its input, not by the Workspace line", () => {
    applyChanges(store, [
      {
        op: "create",
        id: "t_ws1",
        agent: "builder",
        input: "Fix the flaky test",
        requestedBy: "human",
        workspace: "/home/me/repo",
      },
    ]);
    expect(titleOf("task:t_ws1")).toBe("Fix the flaky test");
  });

  it("titles a workflow run by its request, not by the Workflow header", () => {
    applyChanges(store, [
      {
        op: "create",
        id: "t_wf1",
        agent: "lead",
        input:
          "Workflow: dev-change\nAdd rate limiting to the greeting API\nmore detail",
        requestedBy: "human",
        workspace: "/home/me/repo",
      },
      {
        op: "create",
        id: "t_wf2",
        agent: "lead",
        input: "Workflow: dev-change, file: spec.md\nFix the retry loop",
        requestedBy: "human",
      },
      {
        op: "create",
        id: "t_wf3",
        agent: "lead",
        input: "Workflow: dev-change",
        requestedBy: "human",
      },
    ]);
    expect(titleOf("task:t_wf1")).toBe("Add rate limiting to the greeting API");
    expect(titleOf("task:t_wf2")).toBe("Fix the retry loop");
    expect(titleOf("task:t_wf3")).toBe("dev-change");
  });

  // As `GET /api/threads` answers it: a step of a run is titled by its place,
  // whatever its text says, and every other thread by what was asked.
  it("titles the task of an old run, an old step, a new step and an owner", () => {
    const tasks: Record<string, string> = {
      t_old: "Workflow: dev-change\nAdd rate limiting",
      t_oldstep: "Workflow: dev-change, file: review.md\nCheck the limit",
      // As the engine writes the brief of a step.
      t_step:
        "Workflow: quick-change\n\nYour task is one step of this workflow: `build`.",
      t_owner: "Hunt the bugs of the parser",
      t_named: "Workflow: dev-change\nFix the list",
      t_named_owner: "Workflow: dev-change\nFix the totals",
    };
    applyChanges(
      store,
      Object.entries(tasks).map(([id, input]) => ({
        op: "create" as const,
        id,
        agent: "lead",
        input,
        requestedBy: "human" as const,
      })),
    );
    const made = Object.keys(tasks).map((id) => store.tasks.get(id) as Task);
    const workflows = new ListThreadWorkflowsUseCase(
      listWorkflowTasksOf(
        made.filter((t) => t.input.startsWith("Workflow:")),
        made,
      ),
      new FindRunStepsUseCase(
        listSubtasksOf(made),
        fakeWorkflows(),
        () => undefined,
      ),
      placesFake({
        t_step: stepPlace("quick-change", "build"),
        t_owner: ownerPlace("bug-hunt"),
        t_named: stepPlace("quick-change", "fix"),
        t_named_owner: ownerPlace("spec-review"),
      }),
    ).execute(new ListThreadWorkflowsQuery(made.map((t) => t.thread)));
    const shown = Object.fromEntries(
      made.map((t) => [
        t.id,
        workflows.get(t.thread)?.title ?? titleOf(t.thread),
      ]),
    );

    expect(shown).toEqual({
      t_old: "Add rate limiting",
      t_oldstep: "Check the limit",
      t_step: "build · quick-change",
      t_owner: "Hunt the bugs of the parser",
      t_named: "fix · quick-change",
      t_named_owner: "Fix the totals",
    });
  });

  it("titles an ordinary thread by its first message", () => {
    enqueue(store, {
      thread: "t1",
      from: "human",
      to: "planner",
      kind: "tell",
      body: "Plan a trip\nto Lisbon",
      hops: 0,
    });
    expect(titleOf("t1")).toBe("Plan a trip");
  });
});
