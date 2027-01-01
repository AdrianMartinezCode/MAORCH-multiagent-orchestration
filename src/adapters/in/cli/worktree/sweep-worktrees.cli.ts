import { SweepWorktreesCommand } from "../../../../core/worktree/commands/sweep-worktrees/sweep-worktrees.command.ts";
import type { SweepWorktreesPort } from "../../../../core/worktree/ports/in/sweep-worktrees.port.ts";
import { printSweep } from "./print-sweep.ts";

/** Runs one sweep now: it removes, pushes and opens draft PRs. */
export async function worktreesPrune(ctx: {
  sweepWorktrees: SweepWorktreesPort;
  out: (line: string) => void;
}): Promise<void> {
  const { entries } = await ctx.sweepWorktrees.execute(
    new SweepWorktreesCommand(),
  );
  printSweep(ctx.out, entries);
}
