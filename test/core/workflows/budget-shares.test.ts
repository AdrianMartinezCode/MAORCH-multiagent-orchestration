import { describe, expect, it } from "vitest";
import {
  type BudgetState,
  budgetShares,
} from "../../../src/features/workflows/domain/model/budget-shares.ts";

const node = (id: string, budgetUsd?: number) =>
  budgetUsd === undefined ? { id } : { id, budgetUsd };

const state: BudgetState = {
  budgetUsd: 10,
  spentUsd: 0,
  promisedUsd: 0,
  waiting: [node("a")],
};

/** Each node's sum, "waits", or "unlimited". */
const given = (change: Partial<BudgetState>) =>
  Object.fromEntries(
    budgetShares({ ...state, ...change }).shares.map((s) => [
      s.id,
      s.waits ? "waits" : (s.usd ?? "unlimited"),
    ]),
  );

describe("budgetShares", () => {
  it("splits what is left, less a tenth, equally", () => {
    expect(budgetShares({ ...state, waiting: [node("a"), node("b")] })).toEqual(
      {
        ranOut: false,
        shares: [
          { id: "a", waits: false, usd: 4.5 },
          { id: "b", waits: false, usd: 4.5 },
        ],
      },
    );
  });

  it("limits by the rest of the owner's task when that is less", () => {
    expect(given({ spentUsd: 2, taskRestUsd: 5 })).toEqual({ a: 4.5 });
    expect(given({ spentUsd: 8, taskRestUsd: 5 })).toEqual({ a: 1.8 });
  });

  it("limits by the rest of the task when the run has no budget", () => {
    const { budgetUsd: _, ...noBudget } = state;
    expect(budgetShares({ ...noBudget, taskRestUsd: 5 }).shares).toEqual([
      { id: "a", waits: false, usd: 4.5 },
    ]);
  });

  it("rounds the tenth that it keeps up to a cent", () => {
    expect(given({ budgetUsd: 10.01 })).toEqual({ a: 9 });
  });

  it("rounds what was spent up to a cent", () => {
    expect(given({ spentUsd: 0.001 })).toEqual({ a: 8.99 });
  });

  it("runs out when under five cents are left for nodes", () => {
    expect(budgetShares({ ...state, budgetUsd: 0.05 })).toEqual({
      ranOut: true,
      shares: [{ id: "a", waits: true }],
    });
    expect(budgetShares({ ...state, budgetUsd: 0.06 })).toEqual({
      ranOut: false,
      shares: [{ id: "a", waits: false, usd: 0.05 }],
    });
  });

  it("takes what is promised from what is free", () => {
    expect(given({ promisedUsd: 4 })).toEqual({ a: 5 });
  });

  it("has all wait without running out when under five cents are free", () => {
    const result = budgetShares({
      ...state,
      promisedUsd: 8.96,
      waiting: [node("a", 1), node("b")],
    });
    expect(result).toEqual({
      ranOut: false,
      shares: [
        { id: "a", waits: true },
        { id: "b", waits: true },
      ],
    });
  });

  it("serves nodes with an own budget first", () => {
    expect(given({ waiting: [node("a"), node("b", 3)] })).toEqual({
      a: 6,
      b: 3,
    });
  });

  it("gives an own budget that does not fit all that is free when first", () => {
    expect(given({ waiting: [node("a", 20), node("b")] })).toEqual({
      a: 9,
      b: "waits",
    });
  });

  it("has an own budget that does not fit wait while money is promised", () => {
    expect(
      given({ promisedUsd: 5, waiting: [node("a", 6), node("b")] }),
    ).toEqual({ a: "waits", b: 4 });
  });

  it("has an own budget that does not fit wait after one was given", () => {
    expect(given({ waiting: [node("a", 5), node("b", 6)] })).toEqual({
      a: 5,
      b: "waits",
    });
  });

  it("rounds equal shares down to a cent", () => {
    expect(
      given({ budgetUsd: 1.12, waiting: [node("a"), node("b"), node("c")] }),
    ).toEqual({ a: 0.33, b: 0.33, c: 0.33 });
  });

  it("has the last wait when a share would be under five cents", () => {
    expect(
      given({ budgetUsd: 0.14, waiting: [node("a"), node("b"), node("c")] }),
    ).toEqual({ a: 0.06, b: 0.06, c: "waits" });
  });

  it("gives each its own sum or none when nothing limits the run", () => {
    expect(
      budgetShares({
        spentUsd: 100,
        promisedUsd: 100,
        waiting: [node("a", 2), node("b")],
      }),
    ).toEqual({
      ranOut: false,
      shares: [
        { id: "a", waits: false, usd: 2 },
        { id: "b", waits: false },
      ],
    });
  });

  it("never gives more than is free, nor less than nothing", () => {
    // A linear congruential generator: the same states in every run.
    let seed = 7;
    const random = (below: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    for (let i = 0; i < 2000; i++) {
      const budget = random(2000);
      const spent = random(1500);
      const rest = random(2000);
      const promised = random(1000);
      // 0 gives the run a budget, 1 only the task, 2 both.
      const limits = random(3);
      const drawn: BudgetState = {
        ...(limits !== 1 && { budgetUsd: budget / 100 }),
        ...(limits !== 0 && { taskRestUsd: rest / 100 }),
        spentUsd: spent / 100,
        promisedUsd: promised / 100,
        waiting: Array.from({ length: random(7) }, (_, n) =>
          node(`n${n}`, random(2) ? (1 + random(800)) / 100 : undefined),
        ),
      };
      const left = Math.min(
        ...(limits !== 1 ? [budget - spent] : []),
        ...(limits !== 0 ? [rest] : []),
      );
      const free = Math.max(0, left - Math.ceil(left / 10) - promised);
      const cents = budgetShares(drawn).shares.map((s) =>
        Math.round((s.usd ?? 0) * 100),
      );
      const total = cents.reduce((sum, c) => sum + c, 0);
      expect(total, JSON.stringify(drawn)).toBeLessThanOrEqual(free);
      expect(Math.min(0, ...cents), JSON.stringify(drawn)).toBe(0);
    }
  });
});
