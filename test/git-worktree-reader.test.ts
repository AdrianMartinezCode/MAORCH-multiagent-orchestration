import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GitWorktreeReader } from "../src/adapters/out/git/git-worktree.reader.ts";
import { gitRepo } from "./git.ts";

const branch = "agent/coder@t1";
const realPath = process.env.PATH;

let root: string;
let repo: string;
let worktrees: string;
let path: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

/** Puts a `git` that only runs `script` first on PATH. */
function fakeGit(script: string): void {
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "git"), `#!/bin/sh\n${script}\n`);
  chmodSync(join(bin, "git"), 0o755);
  process.env.PATH = `${bin}${delimiter}${realPath}`;
}

/** Leaves the worktree's `.git` file pointing nowhere. */
const breakWorktree = () =>
  writeFileSync(join(path, ".git"), `gitdir: ${join(root, "nowhere")}\n`);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "worktree-reader-"));
  repo = gitRepo(join(root, "repo"));
  worktrees = join(root, "worktrees");
  path = join(worktrees, "coder@t1");
  git(repo, "worktree", "add", "-q", "-b", branch, path);
});

afterEach(() => {
  process.env.PATH = realPath;
  rmSync(root, { recursive: true, force: true });
});

describe("GitWorktreeReader", () => {
  it("gives a clean worktree's commit", async () => {
    const reader = new GitWorktreeReader(worktrees);

    expect(await reader.state(path)).toEqual({
      head: git(path, "rev-parse", "HEAD"),
      dirty: false,
    });
  });

  it("marks a worktree with uncommitted changes dirty", async () => {
    writeFileSync(join(path, "a.txt"), "changed\n");

    expect(await new GitWorktreeReader(worktrees).state(path)).toEqual({
      head: git(path, "rev-parse", "HEAD"),
      dirty: true,
    });
  });

  it("gives no commit and nothing dirty for a folder that is gone", async () => {
    rmSync(path, { recursive: true, force: true });

    expect(await new GitWorktreeReader(worktrees).state(path)).toEqual({
      head: null,
      dirty: false,
    });
  });

  it("counts a worktree git cannot read as dirty", async () => {
    breakWorktree();

    expect(await new GitWorktreeReader(worktrees).state(path)).toEqual({
      head: null,
      dirty: true,
    });
  });

  it("counts the commits the repo's HEAD lacks", async () => {
    git(
      path,
      "-c",
      "user.email=t@t",
      "-c",
      "user.name=t",
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "work",
    );
    const head = git(path, "rev-parse", "HEAD");

    expect(
      await new GitWorktreeReader(worktrees).ahead(repo, head, branch),
    ).toBe(1);
  });

  it("gives no count where git cannot read", async () => {
    const head = git(path, "rev-parse", "HEAD");
    breakWorktree();

    expect(
      await new GitWorktreeReader(worktrees).ahead(path, head, branch),
    ).toBeNull();
  });

  it("does not block while git runs", async () => {
    fakeGit("sleep 0.3");
    const reader = new GitWorktreeReader(worktrees);
    const firedDuring = async (call: () => unknown) => {
      let fired = false;
      const timer = setTimeout(() => {
        fired = true;
      }, 10);
      await call();
      clearTimeout(timer);
      return fired;
    };

    expect(await firedDuring(() => reader.state(path))).toBe(true);
    expect(await firedDuring(() => reader.ahead(repo, "abc", branch))).toBe(
      true,
    );
  });

  it("gives up on a git process that runs past the limit", async () => {
    fakeGit("exec sleep 5");
    const reader = new GitWorktreeReader(worktrees, 200);

    expect(await reader.state(path)).toEqual({ head: null, dirty: true });
    expect(await reader.ahead(repo, "abc", branch)).toBeNull();
  }, 15_000);
});
