import { describe, expect, it } from "vitest";
import type {
  PlanStep,
  StoredPlan,
} from "../../../src/features/plans/domain/model/plan.ts";
import { FindTaskPlanQuery } from "../../../src/features/plans/queries/find-task-plan/find-task-plan.query.ts";
import { FindTaskPlanUseCase } from "../../../src/features/plans/queries/find-task-plan/find-task-plan.use-case.ts";
import { task } from "../workflow/fakes.ts";

const AT = "2027-01-01T00:00:00.000Z";
const LATER = "2027-01-02T00:00:00.000Z";

const step = (id: string, over: Partial<PlanStep> = {}): PlanStep => ({
  id,
  template: "build",
  title: id,
  dependsOn: [],
  acceptance: [],
  ...over,
});

const planOf = (
  steps: PlanStep[],
  marks: StoredPlan["marks"] = {},
  first?: PlanStep[],
): StoredPlan => {
  const all = first ? [first, steps] : [steps];
  return {
    taskId: "run",
    workflow: "gone-change",
    version: all.length,
    approval: "approved",
    createdAt: AT,
    updatedAt: AT,
    revisions: all.map((steps, i) => ({
      version: i + 1,
      size: "small",
      rationale: "r",
      risks: [],
      steps,
      by: "planner",
      createdAt: AT,
      ...(i > 0 && { reason: "more to do" }),
    })),
    marks,
  };
};

const sub = (id: string, head: string, over: Parameters<typeof task>[1]) =>
  task(id, {
    parentTaskId: "run",
    input: `Workflow: gone-change, ${head}\n\nDo it`,
    ...over,
  });

const find = (
  plan: StoredPlan | null,
  children = [] as ReturnType<typeof sub>[],
) =>
  new FindTaskPlanUseCase(
    { get: () => plan },
    {
      execute: () => [task("run", { input: "Workflow: gone-change\n\nShip" })],
    },
    { execute: () => children },
  ).execute(new FindTaskPlanQuery("run"));

describe("FindTaskPlanUseCase", () => {
  it("is null without a plan", () => {
    expect(find(null)).toBeNull();
  });

  it("shows a stored plan whose workflow is nowhere, with what each revision changed", () => {
    const plan = planOf([step("a"), step("b", { dependsOn: ["a"] })], {}, [
      step("a"),
    ]);
    expect(find(plan)).toMatchObject({
      task: "run",
      workflow: "gone-change",
      title: "Ship",
      version: 2,
      steps: [
        { id: "a", status: "pending", level: 0 },
        { id: "b", status: "pending", level: 1 },
      ],
      current: ["a"],
      done: 0,
      total: 2,
      revisions: [{ version: 1 }, { version: 2, reason: "more to do" }],
    });
  });

  it("takes the newer of a step's mark and its subtask", () => {
    const mark = (at: string) =>
      ({ status: "skipped", by: "lead", at }) as const;
    const done = {
      agent: "builder",
      state: "completed",
      updatedAt: AT,
    } as const;
    const got = find(
      planOf([step("marked"), step("redone")], {
        marked: mark(LATER),
        redone: mark("2026-12-31T00:00:00.000Z"),
      }),
      [sub("t1", "step: marked", done), sub("t2", "step: redone", done)],
    );
    expect(got?.steps.map((s) => s.status)).toEqual(["skipped", "done"]);
  });

  it("names who the plan gave a step to, else who got its subtask, else nobody", () => {
    const got = find(
      planOf([
        step("named", { agent: "writer" }),
        step("handed"),
        step("none"),
      ]),
      [
        sub("t1", "step: named", { agent: "builder" }),
        sub("t2", "step: handed", { agent: "builder" }),
      ],
    );
    expect(got?.steps.map((s) => s.agent)).toEqual([
      "writer",
      "builder",
      undefined,
    ]);
    expect(got?.steps[2]).not.toHaveProperty("agent");
  });
});
