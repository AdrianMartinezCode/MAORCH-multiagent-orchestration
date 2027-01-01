// `ProjectRepoReader` over the git on this machine: a linked worktree's notes
// are its main worktree's.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { ProjectRepoReader } from "../../../ports/out/project-repo.reader.ts";

const git = (cwd: string, args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

/** The main worktree of the linked worktree whose top is `path`, or null. */
function mainWorktree(path: string): string | null {
  const [top, gitDir, commonDir = ""] = git(path, [
    "rev-parse",
    "--show-toplevel",
    "--git-dir",
    "--git-common-dir",
  ])
    .split("\n")
    .map((p) => realpathSync(resolve(path, p)));
  // A subfolder, and a main worktree, separate repo or submodule.
  if (top !== realpathSync(path) || gitDir === commonDir) return null;
  // Git names the main worktree after a `<main>/.git` common dir, so there is
  // no need to list the worktrees, which is slow when there are hundreds.
  if (basename(commonDir) === ".git" && plainlyNotBare(commonDir)) {
    return dirname(commonDir);
  }
  return listedMainWorktree(path);
}

const read = (file: string): string =>
  existsSync(file) ? readFileSync(file, "utf8") : "";

/**
 * Whether the repo's config says `bare = false`, as git writes it, and nothing
 * there could say otherwise: a bare repo's folder can be named `.git` too.
 * It reads the files because a `git config` call costs as much as the list.
 */
function plainlyNotBare(commonDir: string): boolean {
  const config = ["config", "config.worktree"]
    .map((name) => read(join(commonDir, name)))
    .join("\n");
  const [setting = "", ...others] =
    config.match(/(^|\])[ \t]*bare\b.*/gim) ?? [];
  return (
    others.length === 0 &&
    /bare[ \t]*=[ \t]*false[ \t]*$/i.test(setting) &&
    !/\[[ \t]*include/i.test(config)
  );
}

function listedMainWorktree(path: string): string | null {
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
