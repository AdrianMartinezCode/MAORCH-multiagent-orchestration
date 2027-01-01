import type { PlanWorktreeSweepPort } from "../../../../core/worktree/ports/in/plan-worktree-sweep.port.ts";
import { PlanWorktreeSweepQuery } from "../../../../core/worktree/queries/plan-worktree-sweep/plan-worktree-sweep.query.ts";
import { printUnread } from "./print-sweep.ts";

/**
 * Shows what the worktree and branch sweep would do with each item
 * (docs/plan/worktree-sweep/spec.md). It does not fetch and changes nothing.
 */
export async function worktreesPlan(
  ctx: {
    planWorktreeSweep: PlanWorktreeSweepPort;
    out: (line: string) => void;
  },
  opts: { json?: boolean } = {},
): Promise<void> {
  const plan = await ctx.planWorktreeSweep.execute(
    new PlanWorktreeSweepQuery(),
  );
  if (opts.json) {
    ctx.out(JSON.stringify(plan));
    return;
  }
  const list = (repo: string | null) => {
    for (const i of plan.items.filter((i) => i.repo === repo)) {
      ctx.out(`${i.folder}  ${i.action}  ${i.reason}`);
    }
  };
  for (const repo of plan.repos) {
    ctx.out(`repo ${repo.commonDir}`);
    if (repo.error !== null) ctx.out(repo.error);
    list(repo.commonDir);
    if (repo.evalTrials > 0) {
      ctx.out(`eval trial worktrees: ${repo.evalTrials}`);
    }
  }
  list(null);
  const totals = Object.entries(plan.totals).map(([a, n]) => `${a} ${n}`);
  ctx.out(`totals: ${totals.join(", ")}`);
  printUnread(ctx.out, plan.unreadProcesses);
}
