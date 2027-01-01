// `ProjectRepoReader` over the git on this machine: a linked worktree's notes
// are its main worktree's.
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ProjectRepoReader } from "../../../ports/out/project-repo.reader.ts";

const git = (cwd: string, args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

/** The main worktree of the linked worktree whose top is `path`, or null. */
function mainWorktree(path: string): string | null {
  const [top, gitDir, commonDir] = git(path, [
    "rev-parse",
    "--show-toplevel",
    "--git-dir",
    "--git-common-dir",
  ])
    .split("\n")
    .map((p) => realpathSync(resolve(path, p)));
  // A subfolder, and a main worktree, separate repo or submodule.
  if (top !== realpathSync(path) || gitDir === commonDir) return null;
  // Git lists the main worktree first; a bare repo has none.
  const [first = ""] = git(path, ["worktree", "list", "--porcelain"]).split(
    "\n\n",
  );
  const [head = "", ...rest] = first.split("\n");
  const main = head.replace(/^worktree /, "");
  // A submodule's worktrees list its git folder, which holds no `.git`.
  return rest.includes("bare") || !existsSync(join(main, ".git")) ? null : main;
}

export class GitProjectRepoReader implements ProjectRepoReader {
  projectRepo(workspace: string): string {
    try {
      return mainWorktree(workspace) ?? workspace;
    } catch {
      return workspace;
    }
  }

  isRepo(path: string): boolean {
    try {
      const top = git(path, ["rev-parse", "--show-toplevel"]);
      return realpathSync(top) === realpathSync(path);
    } catch {
      return false;
    }
  }
}
