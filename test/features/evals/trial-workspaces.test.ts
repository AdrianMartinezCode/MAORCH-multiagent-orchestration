// Trial workspaces (ADR 0162 §4): a fresh git repo per trial, over real git.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GitTrialWorkspaces,
  trialWorkspacesDirFor,
} from "../../../src/features/evals/adapters/git-trial-workspaces.ts";

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), "trial-ws-")));
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const put = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

/** The message `fn` throws; the stub's own message does not count. */
function thrown(fn: () => unknown): string {
  try {
    fn();
  } catch (err) {
    const message = (err as Error).message;
    expect(message).not.toMatch(/not implemented/);
    return message;
  }
  throw new Error("expected a throw");
}

/** A fixtures folder with `small-ts/` (nested files, and `.git` entries that must not be copied) and an empty baseDir. */
function setup() {
  const root = tmp();
  const fixturesDir = join(root, "fixtures");
  const fx = join(fixturesDir, "small-ts");
  put(join(fx, "package.json"), '{"name":"small-ts"}\n');
  put(join(fx, "src/slug.ts"), "export const slug = 1;\n");
  put(join(fx, "src/deep/er/x.txt"), "deep\n");
  put(join(fx, ".git"), "gitdir: /nowhere\n");
  put(join(fx, "src/.git"), "gitdir: /nowhere\n");
  const baseDir = join(root, "trials");
  return {
    root,
    fixturesDir,
    fx,
    baseDir,
    ws: new GitTrialWorkspaces({ fixturesDir, baseDir }),
  };
}

const FIXTURE = { kind: "fixture", name: "small-ts" } as const;

/** A repo with two commits; returns the path and both shas. */
function sourceRepo() {
  const dir = join(tmp(), "source");
  mkdirSync(dir);
  const g = (...args: string[]) =>
    git(
      dir,
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    );
  g("init", "-q");
  put(join(dir, "first.txt"), "one\n");
  g("add", ".");
  g("commit", "-q", "-m", "first");
  const first = g("rev-parse", "HEAD");
  put(join(dir, "second.txt"), "two\n");
  g("add", ".");
  g("commit", "-q", "-m", "second");
  return { dir, first, second: g("rev-parse", "HEAD") };
}

describe("GitTrialWorkspaces.create of a fixture", () => {
  it("copies the fixture into its own git repo at <baseDir>/<key>, with one commit and a clean status", () => {
    const { ws, baseDir } = setup();
    const made = ws.create(FIXTURE, "run1/case-1");
    expect(made.path).toBe(join(baseDir, "run1/case-1"));
    expect(made.source).toEqual(FIXTURE);
    expect(realpathSync(git(made.path, "rev-parse", "--show-toplevel"))).toBe(
      realpathSync(made.path),
    );
    expect(git(made.path, "rev-list", "--count", "HEAD")).toBe("1");
    expect(git(made.path, "status", "--porcelain")).toBe("");
  });

  it("brings the fixture's files, nested folders too", () => {
    const { ws } = setup();
    const { path } = ws.create(FIXTURE, "run1/case-1");
    expect(readFileSync(join(path, "package.json"), "utf8")).toBe(
      '{"name":"small-ts"}\n',
    );
    expect(readFileSync(join(path, "src/deep/er/x.txt"), "utf8")).toBe(
      "deep\n",
    );
    expect(git(path, "ls-files").split("\n")).toEqual(
      expect.arrayContaining([
        "package.json",
        "src/slug.ts",
        "src/deep/er/x.txt",
      ]),
    );
  });

  it("does not copy files named .git", () => {
    const { ws } = setup();
    const { path } = ws.create(FIXTURE, "run1/case-1");
    expect(statSync(join(path, ".git")).isDirectory()).toBe(true);
    expect(existsSync(join(path, "src/.git"))).toBe(false);
  });

  it("makes independent copies for different keys and leaves the fixture alone", () => {
    const { ws, fx } = setup();
    const a = ws.create(FIXTURE, "run1/a");
    const b = ws.create(FIXTURE, "run1/b");
    writeFileSync(join(a.path, "src/slug.ts"), "changed\n");
    expect(readFileSync(join(b.path, "src/slug.ts"), "utf8")).toBe(
      "export const slug = 1;\n",
    );
    expect(readFileSync(join(fx, "src/slug.ts"), "utf8")).toBe(
      "export const slug = 1;\n",
    );
    expect(git(b.path, "status", "--porcelain")).toBe("");
  });

  it("throws when the same key is created twice", () => {
    const { ws } = setup();
    ws.create(FIXTURE, "run1/a");
    expect(thrown(() => ws.create(FIXTURE, "run1/a"))).toContain("run1/a");
  });

  it("throws, naming the fixture, when it does not exist", () => {
    const { ws } = setup();
    expect(
      thrown(() => ws.create({ kind: "fixture", name: "missing-one" }, "k")),
    ).toContain("missing-one");
  });

  it.each([["../escape"], ["a/../../escape"], ["/abs/path"]])(
    "throws for the key %s and creates nothing outside baseDir",
    (key) => {
      const { ws, root } = setup();
      expect(thrown(() => ws.create(FIXTURE, key))).toContain(key);
      expect(existsSync(join(root, "escape"))).toBe(false);
      expect(existsSync("/abs/path")).toBe(false);
    },
  );
});

describe("GitTrialWorkspaces.create of a repo", () => {
  it("makes a worktree of the source at the ref, with that commit's files", () => {
    const { ws, baseDir } = setup();
    const src = sourceRepo();
    const made = ws.create(
      { kind: "repo", path: src.dir, ref: src.first },
      "run1/r",
    );
    expect(made.path).toBe(join(baseDir, "run1/r"));
    expect(git(made.path, "rev-parse", "HEAD")).toBe(src.first);
    expect(existsSync(join(made.path, "first.txt"))).toBe(true);
    expect(existsSync(join(made.path, "second.txt"))).toBe(false);
    expect(git(src.dir, "worktree", "list")).toContain(made.path);
  });

  it("throws for a ref that does not exist", () => {
    const { ws, baseDir } = setup();
    const src = sourceRepo();
    thrown(() =>
      ws.create(
        { kind: "repo", path: src.dir, ref: "deadbeefdeadbeef" },
        "run1/r",
      ),
    );
    expect(existsSync(join(baseDir, "run1/r"))).toBe(false);
  });

  it("throws for a path that is not a git repo", () => {
    const { ws, baseDir } = setup();
    thrown(() =>
      ws.create({ kind: "repo", path: tmp(), ref: "abc1234" }, "run1/r"),
    );
    expect(existsSync(join(baseDir, "run1/r"))).toBe(false);
  });
});

describe("trialWorkspacesDirFor", () => {
  it("is data/evals/workspaces of the project that owns agents/", () => {
    expect(trialWorkspacesDirFor("/p/agents")).toBe("/p/data/evals/workspaces");
  });
});

describe("GitTrialWorkspaces.cleanup", () => {
  it("removes the folder of a passed fixture trial", () => {
    const { ws } = setup();
    const made = ws.create(FIXTURE, "run1/a");
    expect(ws.cleanup(made, "passed")).toEqual({
      removed: true,
      path: made.path,
    });
    expect(existsSync(made.path)).toBe(false);
  });

  it("removes a passed repo trial's folder and unregisters its worktree", () => {
    const { ws } = setup();
    const src = sourceRepo();
    const made = ws.create(
      { kind: "repo", path: src.dir, ref: src.first },
      "run1/r",
    );
    expect(ws.cleanup(made, "passed")).toEqual({
      removed: true,
      path: made.path,
    });
    expect(existsSync(made.path)).toBe(false);
    expect(git(src.dir, "worktree", "list")).not.toContain(made.path);
  });

  it("keeps a failed trial's workspace and returns its path", () => {
    const { ws } = setup();
    const made = ws.create(FIXTURE, "run1/a");
    expect(ws.cleanup(made, "failed")).toEqual({
      removed: false,
      path: made.path,
    });
    expect(existsSync(join(made.path, "src/slug.ts"))).toBe(true);
  });

  it("keeps a failed repo trial's worktree registered", () => {
    const { ws } = setup();
    const src = sourceRepo();
    const made = ws.create(
      { kind: "repo", path: src.dir, ref: src.first },
      "run1/r",
    );
    expect(ws.cleanup(made, "failed")).toEqual({
      removed: false,
      path: made.path,
    });
    expect(existsSync(made.path)).toBe(true);
    expect(git(src.dir, "worktree", "list")).toContain(made.path);
  });
});
