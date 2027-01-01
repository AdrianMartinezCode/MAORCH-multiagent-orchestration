import { existsSync } from "node:fs";
import { relative } from "node:path";
import type { WorktreeFolder } from "../../../core/worktree/domain/model/worktree-instance.ts";
import type { WorktreeReader } from "../../../core/worktree/ports/out/worktree.reader.ts";
import { git, instanceWorktrees } from "./worktree.ts";

const tryGit = (cwd: string, args: string[]): string | null => {
  try {
    return git(cwd, args);
  } catch {
    return null;
  }
};

/** The instance worktrees of `worktreesDir`, read with git. */
export class GitWorktreeReader implements WorktreeReader {
  constructor(private readonly worktreesDir: string) {}

  instances(): WorktreeFolder[] {
    return instanceWorktrees(this.worktreesDir).map((w) => ({
      ...w,
      folder: relative(this.worktreesDir, w.path),
    }));
  }

  /** From one git process; the commit is null when git cannot say. */
  state(path: string): { head: string | null; dirty: boolean } {
    if (!existsSync(path)) return { head: null, dirty: false };
    const out = tryGit(path, ["status", "--porcelain=v2", "--branch"]);
    // A worktree git cannot read counts as dirty, never as clean.
    if (out === null) return { head: null, dirty: true };
    const lines = out.split("\n");
    const oid = lines.find((l) => l.startsWith("# branch.oid "))?.split(" ")[2];
    return {
      head: oid && oid !== "(initial)" ? oid : null,
      dirty: lines.some((l) => l !== "" && !l.startsWith("#")),
    };
  }

  ahead(workspace: string, head: string, branch: string): number | null {
    const count = tryGit(workspace, [
      "rev-list",
      "--count",
      head,
      branch,
      "--not",
      "HEAD",
    ]);
    return count === null ? null : Number(count);
  }
}
