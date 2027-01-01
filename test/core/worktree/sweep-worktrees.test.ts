import { expect, it } from "vitest";
import { SweepWorktreesCommand } from "../../../src/core/worktree/commands/sweep-worktrees/sweep-worktrees.command.ts";
import { SweepWorktreesUseCase } from "../../../src/core/worktree/commands/sweep-worktrees/sweep-worktrees.use-case.ts";
import type { SweepPlan } from "../../../src/core/worktree/domain/model/sweep-plan.ts";
import type {
  SweepEntry,
  SweepReport,
} from "../../../src/core/worktree/domain/model/sweep-report.ts";
import type { SweepReportRepository } from "../../../src/core/worktree/ports/out/sweep-report.repository.ts";
import type {
  SweepApplyRequest,
  SweepPlanRequest,
  WorktreeSweepGateway,
} from "../../../src/core/worktree/ports/out/worktree-sweep.gateway.ts";

const noPr = new Map([["key", "2026-12-01T00:00:00.000Z"]]);
const plan: SweepPlan = {
  repos: [],
  items: [],
  totals: { "push-pr": 0, "open-pr": 0, keep: 0, wait: 0, remove: 0 },
  knownRepos: [],
  agents: [],
  unreadProcesses: 0,
};
const entry: SweepEntry = {
  sweep: "2027-01-01T00:00:00.000Z",
  at: "2027-01-01T00:00:01.000Z",
  repo: "/repo/.git",
  folder: "coder@t1",
  action: "kept",
  reason: "a reason",
};
const report: SweepReport = {
  sweep: entry.sweep,
  entries: [entry],
  totals: { removed: 0, "pr-opened": 0, kept: 1, waiting: 0 },
  unreadProcesses: 0,
};

function setup(fail?: "plan" | "apply") {
  const calls: string[] = [];
  const plans: SweepPlanRequest[] = [];
  const applies: { plan: SweepPlan; request: SweepApplyRequest }[] = [];
  const remembered: {
    before: ReadonlyMap<string, string>;
    entries: readonly SweepEntry[];
  }[] = [];
  const time = { value: 1000 };
  const gateway: WorktreeSweepGateway = {
    repairRemovals: () => {
      calls.push("repairRemovals");
    },
    restore: async () => ({ ok: false, lines: [] }),
    plan: async (request) => {
      calls.push("plan");
      plans.push(request);
      if (fail === "plan") throw new Error("plan failed");
      return plan;
    },
    apply: async (applied, request) => {
      calls.push("apply");
      applies.push({ plan: applied, request });
      if (fail === "apply") throw new Error("apply failed");
      return report;
    },
  };
  const reports: SweepReportRepository = {
    open: async () => {},
    append: async () => {},
    entries: async () => [],
    lastSweep: async () => [],
    noPrAttempts: async () => {
      calls.push("noPrAttempts");
      return noPr;
    },
    rememberNoPr: async (before, entries) => {
      calls.push("rememberNoPr");
      remembered.push({ before, entries });
    },
  };
  const useCase = new SweepWorktreesUseCase(gateway, reports, {
    now: () => time.value,
  });
  return { useCase, reports, calls, plans, applies, remembered, time };
}

it("repairs what a killed sweep left, reads the failed tries, plans, applies, remembers and returns the report", async () => {
  const sweep = setup();
  await expect(
    sweep.useCase.execute(new SweepWorktreesCommand()),
  ).resolves.toBe(report);
  expect(sweep.calls).toEqual([
    "repairRemovals",
    "noPrAttempts",
    "plan",
    "apply",
    "rememberNoPr",
  ]);
});

it("plans with a fetch and the failed tries", async () => {
  const sweep = setup();
  await sweep.useCase.execute(new SweepWorktreesCommand());
  expect(sweep.plans[0]?.fetch).toBe(true);
  expect(sweep.plans[0]?.noPr).toBe(noPr);
});

it("applies the plan with the report repository as its report", async () => {
  const sweep = setup();
  await sweep.useCase.execute(new SweepWorktreesCommand());
  expect(sweep.applies[0]?.plan).toBe(plan);
  expect(sweep.applies[0]?.request).toHaveProperty("report", sweep.reports);
});

it("remembers the report's entries over the failed tries read before", async () => {
  const sweep = setup();
  await sweep.useCase.execute(new SweepWorktreesCommand());
  expect(sweep.remembered).toEqual([{ before: noPr, entries: report.entries }]);
});

it("gives the command's signal to the plan and the apply", async () => {
  const sweep = setup();
  const { signal } = new AbortController();
  await sweep.useCase.execute(new SweepWorktreesCommand(signal));
  expect(sweep.plans[0]?.signal).toBe(signal);
  expect(sweep.applies[0]?.request.signal).toBe(signal);
});

it("leaves the signal key out of both requests without a signal", async () => {
  const sweep = setup();
  await sweep.useCase.execute(new SweepWorktreesCommand());
  expect(Object.keys(sweep.plans[0] ?? {}).sort()).toEqual([
    "fetch",
    "noPr",
    "now",
  ]);
  expect(Object.keys(sweep.applies[0]?.request ?? {}).sort()).toEqual([
    "now",
    "report",
  ]);
});

it("reads the clock each time a request's now is called", async () => {
  const sweep = setup();
  await sweep.useCase.execute(new SweepWorktreesCommand());
  sweep.time.value = 2000;
  expect(sweep.plans[0]?.now()).toBe(2000);
  expect(sweep.applies[0]?.request.now()).toBe(2000);
});

it("neither applies nor remembers when the plan rejects", async () => {
  const sweep = setup("plan");
  await expect(
    sweep.useCase.execute(new SweepWorktreesCommand()),
  ).rejects.toThrow("plan failed");
  expect(sweep.calls).toEqual(["repairRemovals", "noPrAttempts", "plan"]);
});

it("remembers nothing when the apply rejects", async () => {
  const sweep = setup("apply");
  await expect(
    sweep.useCase.execute(new SweepWorktreesCommand()),
  ).rejects.toThrow("apply failed");
  expect(sweep.calls).toEqual([
    "repairRemovals",
    "noPrAttempts",
    "plan",
    "apply",
  ]);
});
