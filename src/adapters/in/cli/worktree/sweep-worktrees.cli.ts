import { SweepWorktreesCommand } from "../../../../core/worktree/commands/sweep-worktrees/sweep-worktrees.command.ts";
import type { SweepWorktreesPort } from "../../../../core/worktree/ports/in/sweep-worktrees.port.ts";
import { printSweep, printUnread } from "./print-sweep.ts";

/** Runs one sweep now: it removes, pushes and opens draft PRs. */
export async function worktreesPrune(ctx: {
  sweepWorktrees: SweepWorktreesPort;
  out: (line: string) => void;
}): Promise<void> {
  const { entries, unreadProcesses } = await ctx.sweepWorktrees.execute(
    new SweepWorktreesCommand(),
  );
  printSweep(ctx.out, entries);
  printUnread(ctx.out, unreadProcesses);
}
