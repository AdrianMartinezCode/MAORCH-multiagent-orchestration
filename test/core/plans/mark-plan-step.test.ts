import { describe, expect, it } from "vitest";
import {
  readStep,
  readStepStatus,
} from "../../../src/features/plans/adapters/in/turn/plan.args.ts";
import { MarkPlanStepCommand } from "../../../src/features/plans/commands/mark-plan-step/mark-plan-step.command.ts";
import { MarkPlanStepUseCase } from "../../../src/features/plans/commands/mark-plan-step/mark-plan-step.use-case.ts";
import { InvalidPlanCallError } from "../../../src/features/plans/domain/errors/invalid-plan-call.error.ts";
import { PlanNotFoundError } from "../../../src/features/plans/domain/errors/plan-not-found.error.ts";
import { settings, world } from "./fakes.ts";

function setup() {
  const w = world();
  const useCase = new MarkPlanStepUseCase(
    w.plans,
    w.findTaskChain,
    w.listSubtasks,
    w.recordTaskEvent,
    { run: (work) => work() },
  );
  const mark = (step: string, status: string, note?: string) =>
    useCase.execute(
      new MarkPlanStepCommand(
        "t_root",
        settings,
        "lead",
        readStep(step),
        readStepStatus(status),
        note,
      ),
    );
  return { ...w, mark };
}

describe("MarkPlanStepUseCase", () => {
  it("marks the step with its note and records plan.updated", () => {
    const { mark, seed, plans, events } = setup();
    seed();
    const view = mark("a", "done", "ok");
    expect(view.steps[0]).toMatchObject({
      id: "a",
      status: "done",
      note: "ok",
    });
    expect(plans.get("t_root")?.marks.a).toMatchObject({
      status: "done",
      note: "ok",
      by: "lead",
    });
    expect(events).toMatchObject([{ taskId: "t_root", type: "plan.updated" }]);
    expect(events[0]?.data).toEqual({
      version: 1,
      approval: "pending",
      by: "lead",
      step: "a",
      status: "done",
    });
  });

  it("refuses an unknown step before looking at the status", () => {
    const { mark, seed, events } = setup();
    seed();
    expect(() => mark("zz", "bogus")).toThrow(InvalidPlanCallError);
    expect(() => mark("zz", "bogus")).toThrow("'step' must be one of a, b");
    expect(events).toEqual([]);
  });

  it("refuses a bad status", () => {
    const { mark, seed, plans, events } = setup();
    seed();
    expect(() => mark("a", "bogus")).toThrow(InvalidPlanCallError);
    expect(plans.get("t_root")?.marks).toEqual({});
    expect(events).toEqual([]);
  });

  it("throws PlanNotFoundError without a plan", () => {
    const { mark } = setup();
    expect(() => mark("a", "done")).toThrow(PlanNotFoundError);
  });
});
