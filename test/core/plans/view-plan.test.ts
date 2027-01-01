import { describe, expect, it } from "vitest";
import { ViewPlanQuery } from "../../../src/features/plans/queries/view-plan/view-plan.query.ts";
import { settings, world } from "./fakes.ts";

describe("ViewPlanUseCase", () => {
  it("shows a plan with the agents of its templates", () => {
    const { viewPlan, seed } = world();
    const view = viewPlan.execute(new ViewPlanQuery(seed(), settings));
    expect(view).toMatchObject({
      task: "t_root",
      version: 1,
      steps: [{ agent: "builder" }, { agent: "writer" }],
    });
  });

  it("shows the agents as written without settings", () => {
    const { viewPlan, seed } = world();
    const view = viewPlan.execute(new ViewPlanQuery(seed(), undefined));
    expect(view.steps.map((s) => s.agent)).toEqual([undefined, "writer"]);
  });
});
