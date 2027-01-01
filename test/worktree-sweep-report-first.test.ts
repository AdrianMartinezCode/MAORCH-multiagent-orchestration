import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { SweepPlan } from "../src/core/worktree/domain/model/sweep-plan.ts";
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";

const plan: SweepPlan = {
  repos: [],
  items: [
    {
      repo: "/repo/.git",
      folder: "coder@t1",
      kind: "instance",
      path: null,
      head: null,
      branch: null,
      tips: [],
      action: "keep",
      reason: "a reason",
      held: null,
      moveRuns: false,
    },
  ],
  totals: { "push-pr": 0, "open-pr": 0, keep: 1, wait: 0, remove: 0 },
  knownRepos: [],
  agents: [],
  unreadProcesses: 0,
};

it("applySweep rejects and writes nothing when the report cannot be opened", async () => {
  const appended: SweepEntry[] = [];
  const deps = {
    listRecentTasks: { execute: () => [] },
    findWorktreeHold: { execute: () => () => null },
    findHuntOrigin: { execute: () => () => null },
    checkKeptAfterTimeout: { execute: () => false },
    gh: () => Promise.reject(new Error("no gh")),
    filesDir: join(tmpdir(), "sweep-report-first-files"),
    report: {
      open: () => Promise.reject(new Error("the report cannot be written")),
      entries: async () => [],
      append: async (entry: SweepEntry) => {
        appended.push(entry);
      },
    },
  };
  await expect(applySweep(deps, plan)).rejects.toThrow(
    "the report cannot be written",
  );
  expect(appended).toEqual([]);
});
