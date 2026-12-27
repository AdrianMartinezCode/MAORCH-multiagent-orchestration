// A temp git repo as `propose_change` sees the server's: `origin/main` and the
// designer's branches, so a call can be checked against what a branch holds.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const GOOD_CASE =
  "---\nsuite: regression\ntrials: 2\nworkspace: fixture:small-ts\nchecks:\n  - dim: success\n    state: completed\n---\nWrite the tests first.\n";

export function branchRepo() {
  const dir = mkdtempSync(join(tmpdir(), "evals-branch-"));
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@localhost", ...args],
      { cwd: dir, encoding: "utf8", stdio: "pipe" },
    ).trim();
  const commit = (files: Record<string, string>) => {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(dir, file, ".."), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
    git("add", "-A");
    git("commit", "-m", "change");
    return git("rev-parse", "HEAD");
  };
  git("init", "-b", "main");
  commit({ "README.md": "main\n" });
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  return {
    dir,
    /** Commits `files` on `branch`, made from main if new; returns the commit. */
    onBranch(branch: string, files: Record<string, string>): string {
      const isNew = git("branch", "--list", branch) === "";
      git("switch", ...(isNew ? ["-c"] : []), branch);
      const sha = commit(files);
      git("switch", "main");
      return sha;
    },
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
