import { describe, expect, it } from "vitest";
import { newTaskBudget } from "../../../src/core/task/domain/model/task-budget.ts";

describe("newTaskBudget", () => {
  it("takes the caller's own limit when it is the smallest", () => {
    expect(newTaskBudget(5, { budgetLeft: 3 }, 1)).toBe(1);
    expect(newTaskBudget(5, { budgetLeft: 3 }, 10)).toBe(3);
  });

  it("takes the caller's own limit when there is no other", () => {
    expect(newTaskBudget(undefined, {}, 2)).toBe(2);
  });
});
