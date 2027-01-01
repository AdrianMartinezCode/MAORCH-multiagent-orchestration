// `ProjectRepoReader` over the git on this machine: a linked worktree's notes
// are its main worktree's.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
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

/**
 * `mainWorktree`'s answer read from the `.git` entry, without starting git: a
 * start costs some 25 ms from a large server process. Undefined when the files
 * do not settle it, so that git is asked.
 */
function mainWorktreeFromFiles(workspace: string): string | null | undefined {
  if (GIT_ENV.some((name) => process.env[name])) return undefined;
  const path = realpathSync(workspace);
  const dotGit = join(path, ".git");
  // Only a folder holding a `.git` entry is the top of a linked worktree.
  const entry = statSync(dotGit, { throwIfNoEntry: false });
  if (!entry) return null;
  // A linked worktree's git folder names its repo's in a `commondir` file.
  if (entry.isDirectory()) {
    return existsSync(join(dotGit, "commondir")) ? undefined : null;
  }
  const named = /^gitdir: (.+?)\r?\n?$/.exec(read(dotGit))?.[1];
  if (named === undefined) return undefined;
  const gitDir = resolve(path, named);
  // A submodule, a separate git dir or a missing one: not a linked worktree.
  if (!existsSync(join(gitDir, "commondir"))) return null;
  const commonDir = realpathSync(
    resolve(gitDir, read(join(gitDir, "commondir")).trim()),
  );
  // Git lists any other common dir itself as the main worktree, and one of a
  // submodule or a separate git dir holds no `.git`: no repo to belong to.
  if (basename(commonDir) !== ".git") {
    return existsSync(join(commonDir, ".git")) ? undefined : null;
  }
  // What git would refuse to read, or answer from its worktree list, is git's.
  const settled =
    [
      join(gitDir, "HEAD"),
      join(commonDir, "HEAD"),
      join(commonDir, "objects"),
      join(commonDir, "refs"),
    ].every((file) => existsSync(file)) &&
    // Git's `safe.directory` check is on who owns these.
    [path, dotGit, gitDir].every(
      (file) => statSync(file).uid === process.getuid?.(),
    ) &&
    plainFormat(commonDir) &&
    plainlyNotBare(commonDir);
  return settled ? dirname(commonDir) : undefined;
}

const GIT_ENV = ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE"];

const read = (file: string): string =>
  existsSync(file) ? readFileSync(file, "utf8") : "";

const configOf = (commonDir: string): string =>
  ["config", "config.worktree"]
    .map((name) => read(join(commonDir, name)))
    .join("\n");

/** A repository format every git reads: version 0 and no extensions. */
function plainFormat(commonDir: string): boolean {
  const config = configOf(commonDir);
  return (
    (config.match(/repositoryformatversion.*/gi) ?? []).every((setting) =>
      /=[ \t]*0[ \t]*$/.test(setting),
    ) && !/\[[ \t]*extensions/i.test(config)
  );
}

/**
 * Whether the repo's config says `bare = false`, as git writes it, and nothing
 * there could say otherwise: a bare repo's folder can be named `.git` too.
 * It reads the files because a `git config` call costs as much as the list.
 */
function plainlyNotBare(commonDir: string): boolean {
  const config = configOf(commonDir);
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
      const found = mainWorktreeFromFiles(workspace);
      return (
        (found === undefined ? mainWorktree(workspace) : found) ?? workspace
      );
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
