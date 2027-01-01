import { describe, expect, it } from "vitest";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { newTaskBudget } from "../../../src/core/task/domain/model/task-budget.ts";

const { ownBudgetLeft } = Task;

const spent = (costUsd: number, budgetUsd?: number): Task => ({
  ...Task.create(
    {
      id: "t_00000001",
      agent: "builder",
      requestedBy: "human",
      input: "work",
      ...(budgetUsd !== undefined && { budgetUsd }),
    },
    "2027-01-01T00:00:00.000Z",
  ),
  costUsd,
});

describe("ownBudgetLeft", () => {
  it("is undefined when there is no task", () => {
    expect(ownBudgetLeft(null)).toBeUndefined();
  });

  it("is undefined when the task has no budget", () => {
    expect(ownBudgetLeft(spent(2))).toBeUndefined();
  });

  it("is the budget minus the cost", () => {
    expect(ownBudgetLeft(spent(2, 5))).toBe(3);
  });

  it("is 0 when the task has overspent", () => {
    expect(ownBudgetLeft(spent(7, 5))).toBe(0);
  });

  it("is 0 when the budget is zero", () => {
    expect(ownBudgetLeft(spent(0, 0))).toBe(0);
  });
});

describe("newTaskBudget", () => {
  it("takes the caller's own limit when it is the smallest", () => {
    expect(newTaskBudget(5, { budgetLeft: 3 }, 1)).toBe(1);
    expect(newTaskBudget(5, { budgetLeft: 3 }, 10)).toBe(3);
  });

  it("takes the caller's own limit when there is no other", () => {
    expect(newTaskBudget(undefined, {}, 2)).toBe(2);
  });
});
