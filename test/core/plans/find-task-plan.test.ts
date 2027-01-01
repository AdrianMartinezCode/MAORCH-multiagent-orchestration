import { describe, expect, it } from "vitest";
import type { PlanWorkflowReader } from "../../../src/features/plans/ports/out/plan-workflow.reader.ts";
import { FindTaskPlanQuery } from "../../../src/features/plans/queries/find-task-plan/find-task-plan.query.ts";
import { FindTaskPlanUseCase } from "../../../src/features/plans/queries/find-task-plan/find-task-plan.use-case.ts";
import { workflow, world } from "./fakes.ts";

function setup(
  reader: Pick<PlanWorkflowReader, "find"> = {
    find: (name) => (name === "ship" ? workflow : null),
  },
) {
  const w = world();
  const useCase = new FindTaskPlanUseCase(
    w.plans,
    w.findTaskChain,
    w.listSubtasks,
    reader,
  );
  const find = () => useCase.execute(new FindTaskPlanQuery("t_root"));
  return { ...w, find };
}

describe("FindTaskPlanUseCase", () => {
  it("is null without a plan", () => {
    expect(setup().find()).toBeNull();
  });

  it("shows the plan with its templates' agents", () => {
    const { find, seed } = setup();
    seed();
    expect(find()).toMatchObject({
      task: "t_root",
      steps: [{ agent: "builder" }, { agent: "writer" }],
    });
  });

  it("shows agents as written when the workflow cannot be read", () => {
    const { find, seed } = setup({ find: () => null });
    seed();
    expect(find()?.steps.map((s) => s.agent)).toEqual([undefined, "writer"]);
  });
});
