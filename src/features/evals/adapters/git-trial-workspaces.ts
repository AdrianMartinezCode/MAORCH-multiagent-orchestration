// Trial workspaces over the git on this machine (ADR 0162 §4): a copy of a
// fixture as a fresh one-commit repo, or a worktree of a repo at a commit.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { projectPath } from "../../../adapters/git/workspace.ts";
import { corePluginRoot } from "../../../core/domain/plugin-root.ts";
import type { CaseWorkspace } from "../domain/case.ts";
import type {
  TrialWorkspace,
  TrialWorkspaces,
} from "../ports/trial-workspaces.ts";

/** A commit that needs no identity, signing or hooks from the machine. */
const COMMIT_FLAGS = [
  "-c",
  "user.name=evals",
  "-c",
  "user.email=evals@localhost",
  "-c",
  "commit.gpgsign=false",
  "-c",
  "core.hooksPath=/dev/null",
];

function git(cwd: string, args: string[]): string {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  } catch (err) {
    const stderr = String((err as { stderr?: unknown }).stderr ?? "").trim();
    throw new Error(
      `git failed in ${cwd}: ${stderr || (err as Error).message}`,
    );
  }
}

/** `~/x` from the home folder; any other path must be absolute. */
function repoPath(path: string): string {
  if (path === "~" || path.startsWith("~/")) return projectPath("/", path);
  if (!isAbsolute(path)) {
    throw new Error(`repo "${path}" must be an absolute path or start with ~/`);
  }
  return path;
}

/**
 * Where trial workspaces go: `data/evals/workspaces/` of this server (git-ignored,
 * inside the project, so inside the `~` that core agents list in `workspaces:`).
 */
export const trialWorkspacesDirFor = (agentsDir: string): string =>
  join(corePluginRoot(agentsDir).serverRoot, "data", "evals", "workspaces");

const FIXTURE_NAME = /^[a-z][a-z0-9-]*$/;

export class GitTrialWorkspaces implements TrialWorkspaces {
  /** `fixturesDir` holds `<name>/` folders; each trial gets `<baseDir>/<key>`. */
  constructor(readonly opts: { fixturesDir: string; baseDir: string }) {}

  create(source: CaseWorkspace, key: string): TrialWorkspace {
    const segments = key.split("/");
    if (
      key === "" ||
      isAbsolute(key) ||
      segments.some((s) => s === "" || s === "." || s === "..")
    ) {
      throw new Error(
        `trial key "${key}" must be a relative path with no empty, . or .. parts`,
      );
    }
    const path = join(this.opts.baseDir, key);
    if (existsSync(path)) {
      throw new Error(
        `the workspace for trial "${key}" already exists: ${path}`,
      );
    }
    if (source.kind === "fixture") this.fromFixture(source.name, path);
    else this.fromRepo(repoPath(source.path), source.ref, path);
    return { path, source };
  }

  cleanup(workspace: TrialWorkspace, outcome: "passed" | "failed") {
    const { path, source } = workspace;
    if (outcome === "failed") return { removed: false, path };
    if (source.kind === "repo") {
      const repo = repoPath(source.path);
      try {
        git(repo, ["worktree", "remove", "--force", path]);
      } catch {
        rmSync(path, { recursive: true, force: true });
        git(repo, ["worktree", "prune"]);
      }
    } else {
      rmSync(path, { recursive: true, force: true });
    }
    return { removed: true, path };
  }

  private fromFixture(name: string, path: string): void {
    const from = join(this.opts.fixturesDir, name);
    if (
      !FIXTURE_NAME.test(name) ||
      !existsSync(from) ||
      !statSync(from).isDirectory()
    ) {
      throw new Error(
        `fixture "${name}" is not a folder under ${this.opts.fixturesDir}`,
      );
    }
    mkdirSync(dirname(path), { recursive: true });
    try {
      // A file or folder named .git in the fixture would nest a repo.
      cpSync(from, path, {
        recursive: true,
        filter: (src) => basename(src) !== ".git",
      });
      git(path, ["-c", "init.defaultBranch=main", "init", "-q"]);
      git(path, ["add", "-A"]);
      git(path, [
        ...COMMIT_FLAGS,
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        `fixture ${name}`,
      ]);
    } catch (err) {
      rmSync(path, { recursive: true, force: true });
      throw err;
    }
  }

  private fromRepo(repo: string, ref: string, path: string): void {
    git(repo, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
    mkdirSync(dirname(path), { recursive: true });
    try {
      git(repo, ["worktree", "add", "--detach", path, ref]);
    } catch (err) {
      rmSync(path, { recursive: true, force: true });
      throw err;
    }
  }
}
