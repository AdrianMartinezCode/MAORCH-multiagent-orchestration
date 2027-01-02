import { RestoreSweptBranchCommand } from "../../../../core/worktree/commands/restore-swept-branch/restore-swept-branch.command.ts";
import type { RestoreSweptBranchPort } from "../../../../core/worktree/ports/in/restore-swept-branch.port.ts";

/** Puts back a branch a sweep removed; true when it is there again. */
export async function worktreesRestore(
  ctx: {
    restoreSweptBranch: RestoreSweptBranchPort;
    out: (line: string) => void;
  },
  name: string,
): Promise<boolean> {
  const { ok, lines } = await ctx.restoreSweptBranch.execute(
    new RestoreSweptBranchCommand(name),
  );
  for (const line of lines) ctx.out(line);
  return ok;
}
