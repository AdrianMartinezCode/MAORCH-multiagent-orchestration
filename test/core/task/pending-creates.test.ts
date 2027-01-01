import { expect, it } from "vitest";
import type { TaskFacts } from "../../../src/core/gate/domain/model/gate-input.ts";
import { withPendingCreates } from "../../../src/core/task/domain/model/pending-creates.ts";

it("counts the pending creates as open tasks", () => {
  expect(withPendingCreates({ openTasks: 2 }, [{}, {}]).openTasks).toBe(4);
  expect(withPendingCreates({}, [{}]).openTasks).toBe(1);
});

it("takes the pending creates' budgets from the budget left", () => {
  const facts = withPendingCreates({ budgetLeft: 5 }, [
    { budgetUsd: 1 },
    {},
    { budgetUsd: 2.5 },
  ]);
  expect(facts.budgetLeft).toBe(1.5);
});

it("leaves the budget left absent when there is none", () => {
  const facts = withPendingCreates({ depth: 1 }, [{ budgetUsd: 1 }]);
  expect(facts).toStrictEqual({ depth: 1, openTasks: 1 });
});

it("returns new facts and leaves the input unchanged", () => {
  const input: TaskFacts = { openTasks: 1, budgetLeft: 3 };
  const facts = withPendingCreates(input, [{ budgetUsd: 1 }]);
  expect(facts).not.toBe(input);
  expect(input).toStrictEqual({ openTasks: 1, budgetLeft: 3 });
});
