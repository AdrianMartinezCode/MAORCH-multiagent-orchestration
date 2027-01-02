import { existsSync } from "node:fs";
import { relative } from "node:path";
import type { WorktreeFolder } from "../../../core/worktree/domain/model/worktree-instance.ts";
import type { WorktreeReader } from "../../../core/worktree/ports/out/worktree.reader.ts";
import { git } from "./sweep-exec.ts";
import { instanceWorktrees } from "./worktree.ts";

/** The instance worktrees of `worktreesDir`, read with git without blocking. */
export class GitWorktreeReader implements WorktreeReader {
  constructor(
    private readonly worktreesDir: string,
    /** How long each git process may take. */
    private readonly timeoutMs = 10_000,
  ) {}

  instances(): WorktreeFolder[] {
    return instanceWorktrees(this.worktreesDir).map((w) => ({
      ...w,
      folder: relative(this.worktreesDir, w.path),
    }));
  }

  /** From one git process; the commit is null when git cannot say. */
  async state(path: string): Promise<{ head: string | null; dirty: boolean }> {
    if (!existsSync(path)) return { head: null, dirty: false };
    const out = await this.tryGit(path, [
      "status",
      "--porcelain=v2",
      "--branch",
    ]);
    // A worktree git cannot read counts as dirty, never as clean.
    if (out === null) return { head: null, dirty: true };
    const lines = out.split("\n");
    const oid = lines.find((l) => l.startsWith("# branch.oid "))?.split(" ")[2];
    return {
      head: oid && oid !== "(initial)" ? oid : null,
      dirty: lines.some((l) => l !== "" && !l.startsWith("#")),
    };
  }

  async ahead(
    workspace: string,
    head: string,
    branch: string,
  ): Promise<number | null> {
    const count = await this.tryGit(workspace, [
      "rev-list",
      "--count",
      head,
      branch,
      "--not",
      "HEAD",
    ]);
    return count === null ? null : Number(count);
  }

  private async tryGit(cwd: string, args: string[]): Promise<string | null> {
    try {
      return (await git(cwd, args, undefined, this.timeoutMs)).trim();
    } catch {
      return null;
    }
  }
}
