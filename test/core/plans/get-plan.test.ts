import { describe, expect, it } from "vitest";
import type { Workflow } from "../../../src/core/workflow/domain/model/workflow.ts";
import { InvalidPlanCallError } from "../../../src/features/plans/domain/errors/invalid-plan-call.error.ts";
import { PlanConflictError } from "../../../src/features/plans/domain/errors/plan-conflict.error.ts";
import { TaskNotAboveError } from "../../../src/features/plans/domain/errors/task-not-above.error.ts";
import { GetPlanQuery } from "../../../src/features/plans/queries/get-plan/get-plan.query.ts";
import { GetPlanUseCase } from "../../../src/features/plans/queries/get-plan/get-plan.use-case.ts";
import { settings, workflow, world } from "./fakes.ts";

function setup() {
  const w = world();
  const useCase = new GetPlanUseCase(w.plans, w.findTaskChain, w.listSubtasks);
  const get = (
    thread = "task:t_child",
    agent = "lead",
    taskId?: string,
    wf: Workflow = workflow,
  ) => useCase.execute(new GetPlanQuery(wf, thread, agent, taskId));
  return { ...w, get };
}

describe("GetPlanUseCase", () => {
  it("reads the caller's own task by default", () => {
    const { get, seed } = setup();
    seed();
    expect(get("task:t_root")).toMatchObject({
      taskId: "t_root",
      settings,
      view: { task: "t_root", version: 1 },
    });
  });

  it("reads the caller's parent when the agent is the workflow's planner", () => {
    const { get } = setup();
    expect(get("task:t_child", "planner").taskId).toBe("t_root");
  });

  it("accepts a given task above the caller's", () => {
    const { get } = setup();
    expect(get("task:t_child", "lead", "t_root").taskId).toBe("t_root");
  });

  it("refuses a given task that is not above the caller's", () => {
    const { get } = setup();
    expect(() => get("task:t_root", "lead", "t_child")).toThrow(
      TaskNotAboveError,
    );
  });

  it("refuses a thread that is not a task's", () => {
    const { get } = setup();
    expect(() => get("chat:1")).toThrow(InvalidPlanCallError);
    expect(() => get("chat:1")).toThrow(
      "the plan tools work only from a task's thread",
    );
  });

  it("refuses a workflow that is not adaptive", () => {
    const { get } = setup();
    const run = () =>
      get("task:t_root", "lead", undefined, { ...workflow, kind: "sequence" });
    expect(run).toThrow(InvalidPlanCallError);
    expect(run).toThrow("workflow ship is sequence, not adaptive");
  });

  it("refuses a plan of another workflow", () => {
    const { get, seed } = setup();
    seed("pending", "other");
    expect(() => get("task:t_root")).toThrow(PlanConflictError);
    expect(() => get("task:t_root")).toThrow(
      "task t_root has a plan of workflow other",
    );
  });

  it("has a null view without a plan", () => {
    const { get } = setup();
    expect(get("task:t_root")).toEqual({
      taskId: "t_root",
      settings,
      view: null,
    });
  });
});
