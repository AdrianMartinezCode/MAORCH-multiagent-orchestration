import { describe, expect, it } from "vitest";
import { AnswerPlanCommand } from "../../../src/features/plans/commands/answer-plan/answer-plan.command.ts";
import { AnswerPlanUseCase } from "../../../src/features/plans/commands/answer-plan/answer-plan.use-case.ts";
import { PlanConflictError } from "../../../src/features/plans/domain/errors/plan-conflict.error.ts";
import { PlanNotFoundError } from "../../../src/features/plans/domain/errors/plan-not-found.error.ts";
import { settings, world } from "./fakes.ts";

function setup() {
  const w = world();
  const useCase = new AnswerPlanUseCase(
    w.plans,
    w.findTaskChain,
    w.listSubtasks,
    w.recordTaskEvent,
    { run: (work) => work() },
  );
  const approve = () =>
    useCase.execute(
      new AnswerPlanCommand("t_root", settings, "lead", "approved"),
    );
  return { ...w, approve };
}

describe("AnswerPlanUseCase", () => {
  it("approves the current version and records plan.updated", () => {
    const { approve, seed, events } = setup();
    seed();
    seed();
    expect(approve()).toMatchObject({
      version: 2,
      approval: "approved",
      approvedVersion: 2,
      approvalBy: "lead",
    });
    expect(events).toMatchObject([{ taskId: "t_root", type: "plan.updated" }]);
    expect(events[0]?.data).toEqual({
      version: 2,
      approval: "approved",
      by: "lead",
    });
  });

  it("refuses to answer a plan that needs no approval", () => {
    const { approve, seed, events } = setup();
    seed("not-required");
    expect(approve).toThrow(PlanConflictError);
    expect(approve).toThrow("plan v1 needs no approval");
    expect(events).toEqual([]);
  });

  it("throws PlanNotFoundError without a plan", () => {
    const { approve } = setup();
    expect(approve).toThrow(PlanNotFoundError);
  });
});
