import { expect, it } from "vitest";
import type { SweepPlan } from "../../../src/core/worktree/domain/model/sweep-plan.ts";
import type { SweepPlanRequest } from "../../../src/core/worktree/ports/out/worktree-sweep.gateway.ts";
import { PlanWorktreeSweepQuery } from "../../../src/core/worktree/queries/plan-worktree-sweep/plan-worktree-sweep.query.ts";
import { PlanWorktreeSweepUseCase } from "../../../src/core/worktree/queries/plan-worktree-sweep/plan-worktree-sweep.use-case.ts";

const noPr = new Map([["key", "2026-12-01T00:00:00.000Z"]]);
const plan: SweepPlan = {
  repos: [],
  items: [],
  totals: { "push-pr": 0, "open-pr": 0, keep: 0, wait: 0, remove: 0 },
  knownRepos: [],
  agents: [],
  unreadProcesses: 0,
};

function setup() {
  const plans: SweepPlanRequest[] = [];
  const time = { value: 1000 };
  const useCase = new PlanWorktreeSweepUseCase(
    {
      plan: async (request) => {
        plans.push(request);
        return plan;
      },
    },
    { noPrAttempts: async () => noPr },
    { now: () => time.value },
  );
  return { useCase, plans, time };
}

it("returns the gateway's plan", async () => {
  const dryRun = setup();
  await expect(
    dryRun.useCase.execute(new PlanWorktreeSweepQuery()),
  ).resolves.toBe(plan);
});

it("plans without a fetch or a signal, with the failed tries", async () => {
  const dryRun = setup();
  await dryRun.useCase.execute(new PlanWorktreeSweepQuery());
  expect(dryRun.plans).toHaveLength(1);
  expect(dryRun.plans[0]?.fetch).toBe(false);
  expect(dryRun.plans[0]?.noPr).toBe(noPr);
  expect(Object.keys(dryRun.plans[0] ?? {}).sort()).toEqual([
    "fetch",
    "noPr",
    "now",
  ]);
});

it("reads the clock each time the plan's now is called", async () => {
  const dryRun = setup();
  await dryRun.useCase.execute(new PlanWorktreeSweepQuery());
  dryRun.time.value = 2000;
  expect(dryRun.plans[0]?.now()).toBe(2000);
});
