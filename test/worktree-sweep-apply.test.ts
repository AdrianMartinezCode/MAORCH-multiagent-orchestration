import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import {
  ensureWorktree,
  markRemoving,
} from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";
import { fsProject } from "./support/agents.ts";
import { enqueue } from "./support/messages.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// The apply step of the worktree and branch sweep, removal only
// (docs/plan/worktree-sweep/spec.md).

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let origin: string;
let repo: string;
let agents: string;
let trees: string;
let filesDir: string;
let reportPath: string;
let base: string;
let store: SqliteDatabase;
let marker: string;
let oldPath: string | undefined;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, stdio: "pipe", encoding: "utf8" }).trim();

function identify(cwd: string) {
  git(cwd, "config", "user.name", "t");
  git(cwd, "config", "user.email", "t@t");
  git(cwd, "config", "commit.gpgsign", "false");
}

function write(cwd: string, path: string, text: string) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), text);
}

/** Writes the files, commits everything and returns the sha. */
function commit(
  cwd: string,
  files: Record<string, string>,
  message = "work",
): string {
  for (const [path, text] of Object.entries(files)) write(cwd, path, text);
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", message, "--allow-empty");
  return git(cwd, "rev-parse", "HEAD");
}

function agent(name: string, extra = "") {
  write(
    agents,
    join(name, "agent.md"),
    `---\nroute: claude-code\nworkspace: repo\n${extra}---\nRead.\n`,
  );
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-apply-")));
  origin = join(root, "origin.git");
  repo = join(root, "repo");
  agents = join(root, "agents");
  trees = join(root, "worktrees");
  filesDir = join(root, "files");
  reportPath = join(root, "worktree-sweeps.jsonl");
  // No test may reach the real `gh`.
  marker = join(root, "real-gh-called");
  const guard = join(root, "guard");
  write(guard, "gh", `#!/bin/sh\necho x >> "${marker}"\nexit 1\n`);
  chmodSync(join(guard, "gh"), 0o755);
  oldPath = process.env.PATH;
  process.env.PATH = `${guard}:${oldPath}`;
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, repo);
  identify(repo);
  git(repo, "checkout", "-q", "-b", "main");
  base = commit(
    repo,
    { "a.txt": "hello\n", ".gitignore": ".env\nnode_modules/\n" },
    "init",
  );
  git(repo, "push", "-q", "origin", "main");
  agent("res", "kind: instantiated\n");
  agent("dev");
  store = new SqliteDatabase(join(root, "agents.db"));
});
afterEach(() => {
  process.env.PATH = oldPath;
  const called = existsSync(marker);
  store.close();
  rmSync(root, { recursive: true, force: true });
  expect(called).toBe(false);
});

/** A `gh` with these pull requests; `pr create` adds to them. */
function fakeGh(prs: object[] = []) {
  const created: string[][] = [];
  const gh: Gh = async (args) => {
    if (args[0] === "repo") return JSON.stringify({ isPrivate: true });
    if (args[1] !== "create") return JSON.stringify(prs);
    created.push([...args]);
    const head = args[args.indexOf("--head") + 1] ?? "";
    const number = prs.length + 1;
    prs.push({
      number,
      state: "OPEN",
      headRefOid: git(origin, "rev-parse", `refs/heads/${head}`),
      headRefName: head,
      baseRefName: "main",
      mergeCommit: null,
      mergedAt: null,
    });
    return `https://example.invalid/pull/${number}\n`;
  };
  return { gh, created };
}

const now = () => Date.now() + 30 * DAY;

const plan = (gh: Gh = fakeGh().gh) =>
  planSweep({
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    gh,
    fetch: true,
    now,
    readProcesses: noProcesses,
  });

const apply = (
  planned: Awaited<ReturnType<typeof plan>>,
  gh: Gh = fakeGh().gh,
) =>
  applySweep(
    {
      ...sweepPorts(store),
      gh,
      filesDir,
      report: new FsSweepReportRepository(root),
      now,
      readProcesses: noProcesses,
    },
    planned,
  );

const newTask = () =>
  seedTask(store.tasks, {
    agent: "res",
    requestedBy: "human",
    input: "do it",
    workspace: repo,
  }).id;

/** A completed task and its worktree. */
function done() {
  const id = newTask();
  moveTask(store.tasks, id, "working");
  moveTask(store.tasks, id, "completed");
  const wt = ensureWorktree("res", repo, trees, `task:${id}`);
  const folder = `res@task@${id}`;
  return { id, wt, folder, branch: `agent/${folder}` };
}

/** A done worktree whose commit is on the remote default branch. */
function merged() {
  const item = done();
  const sha = commit(item.wt, { [`${item.id}.txt`]: "work\n" });
  git(item.wt, "push", "-q", "origin", "HEAD:main");
  return { ...item, sha };
}

const hasBranch = (name: string) => git(repo, "branch", "--list", name) !== "";

function entryOf(entries: SweepEntry[], folder: string): SweepEntry {
  const entry = entries.find((e) => e.folder === folder);
  if (!entry) throw new Error(`no entry ${folder}`);
  return entry;
}

function expectKept(
  item: { wt: string; folder: string; branch: string },
  entries: SweepEntry[],
) {
  expect(entryOf(entries, item.folder).action).toBe("kept");
  expect(existsSync(join(item.wt, ".git"))).toBe(true);
  expect(hasBranch(item.branch)).toBe(true);
}

describe("applySweep removal", () => {
  it("keeps a worktree with an ignored .env inside a build/ folder that has tracked files", async () => {
    commit(repo, { "build/keep.txt": "tracked\n" });
    git(repo, "push", "-q", "origin", "main");
    const item = merged();
    write(item.wt, "build/.env", "X=1\n");
    const { entries } = await apply(await plan());
    expectKept(item, entries);
    expect(existsSync(join(item.wt, "build", ".env"))).toBe(true);
  });

  it("removes a merged worktree and its branch and reports the deleted shas", async () => {
    const { wt, folder, branch, sha } = merged();
    await apply(await plan());
    expect(existsSync(wt)).toBe(false);
    expect(hasBranch(branch)).toBe(false);
    const lines: SweepEntry[] = readFileSync(reportPath, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(entryOf(lines, folder)).toMatchObject({
      action: "removed",
      deleted: { branch: { sha }, worktree: { head: sha } },
    });
  });

  it("keeps a worktree with a commit made after the plan", async () => {
    const item = merged();
    const planned = await plan();
    commit(item.wt, { "late.txt": "late\n" });
    expectKept(item, (await apply(planned)).entries);
  });

  it("keeps a worktree with a file edited after the plan", async () => {
    const item = merged();
    const planned = await plan();
    write(item.wt, "a.txt", "changed\n");
    expectKept(item, (await apply(planned)).entries);
  });

  it("keeps a worktree with a message queued after the plan", async () => {
    const item = merged();
    const planned = await plan();
    enqueue(store, {
      thread: `task:${item.id}`,
      from: "human",
      to: "res",
      kind: "tell",
      body: "q",
      hops: 0,
    });
    expectKept(item, (await apply(planned)).entries);
  });

  it("keeps a merged worktree with an ignored .env", async () => {
    const item = merged();
    write(item.wt, ".env", "X=1\n");
    expectKept(item, (await apply(await plan())).entries);
    expect(existsSync(join(item.wt, ".env"))).toBe(true);
  });

  it("moves an untracked runs/ away and removes the worktree", async () => {
    const { wt, folder } = merged();
    write(wt, "runs/x.txt", "log\n");
    await apply(await plan());
    expect(readFileSync(join(filesDir, folder, "runs", "x.txt"), "utf8")).toBe(
      "log\n",
    );
    expect(existsSync(wt)).toBe(false);
  });

  it("keeps a worktree git refuses to remove, with its runs/ put back", async () => {
    const lib = join(root, "lib");
    git(root, "init", "-q", "-b", "main", lib);
    git(lib, "config", "user.name", "t");
    git(lib, "config", "user.email", "t@t");
    git(lib, "config", "commit.gpgsign", "false");
    commit(lib, { "lib.txt": "lib\n" });
    const item = done();
    const local = ["-c", "protocol.file.allow=always"];
    git(item.wt, ...local, "submodule", "add", "-q", lib, "sub");
    commit(item.wt, {});
    git(item.wt, "push", "-q", "origin", "HEAD:main");
    write(item.wt, "runs/x.txt", "log\n");

    const { entries } = await apply(await plan());

    const entry = entryOf(entries, item.folder);
    expect(entry.action).toBe("kept");
    expect(entry.reason).toContain("submodules");
    expect(readFileSync(join(item.wt, "runs", "x.txt"), "utf8")).toBe("log\n");
    expect(existsSync(join(filesDir, item.folder, "runs", "x.txt"))).toBe(
      false,
    );
    expect(hasBranch(item.branch)).toBe(true);
  });

  it("keeps git's record and the branch of a worktree whose folder is missing", async () => {
    const item = merged();
    rmSync(item.wt, { recursive: true, force: true });

    const { entries } = await apply(await plan());

    expect(entryOf(entries, item.folder).action).toBe("kept");
    expect(entryOf(entries, item.folder).reason).toMatch(/folder is missing/);
    expect(git(repo, "worktree", "list")).toContain(item.folder);
    expect(hasBranch(item.branch)).toBe(true);
  });

  it("keeps a worktree locked after the plan", async () => {
    const item = merged();
    const planned = await plan();
    git(repo, "worktree", "lock", item.wt);
    const { entries } = await apply(planned);
    expectKept(item, entries);
    expect(entryOf(entries, item.folder).reason).toContain("locked");
  });

  it.each(["--assume-unchanged", "--skip-worktree"])(
    "keeps a worktree with an edit hidden by %s",
    async (flag) => {
      const item = merged();
      git(item.wt, "update-index", flag, "a.txt");
      write(item.wt, "a.txt", "hidden edit\n");
      const planned = await plan();
      expect(planned.items.find((i) => i.folder === item.folder)?.action).toBe(
        "keep",
      );
      expectKept(item, (await apply(planned)).entries);
      expect(readFileSync(join(item.wt, "a.txt"), "utf8")).toBe(
        "hidden edit\n",
      );
    },
  );

  it.each(["--assume-unchanged", "--skip-worktree"])(
    "removes a worktree with an unmodified file flagged %s",
    async (flag) => {
      const { wt } = merged();
      git(wt, "update-index", flag, "a.txt");
      await apply(await plan());
      expect(existsSync(wt)).toBe(false);
    },
  );

  it("keeps the branch without a worktree of a timed out task", async () => {
    const id = newTask();
    moveTask(store.tasks, id, "working");
    store.tasks.append(id, "run.timeout", {});
    moveTask(store.tasks, id, "failed");
    const folder = `res@task@${id}`;
    git(repo, "branch", `agent/${folder}`, base);
    const planned = await plan();
    expect(planned.items.find((i) => i.folder === folder)?.action).toBe("keep");
    await apply(planned);
    expect(hasBranch(`agent/${folder}`)).toBe(true);
  });

  /** A done worktree whose closed PR's remote branch was deleted. */
  function closed(pullRef: boolean) {
    const item = done();
    const sha = commit(item.wt, { "c.txt": "work\n" });
    git(item.wt, "push", "-q", "origin", "HEAD:refs/heads/feature-x");
    if (pullRef) git(origin, "update-ref", "refs/pull/7/head", sha);
    git(origin, "update-ref", "-d", "refs/heads/feature-x");
    const fake = fakeGh([
      {
        number: 7,
        state: "CLOSED",
        headRefOid: sha,
        headRefName: "feature-x",
        baseRefName: "main",
        mergeCommit: null,
        mergedAt: null,
      },
    ]);
    return { ...item, fake };
  }

  const originHeads = () =>
    git(origin, "for-each-ref", "--format=%(refname)", "refs/heads");

  it("keeps a closed PR's commits that are no longer on the remote", async () => {
    const item = closed(false);
    const { gh, created } = item.fake;
    expectKept(item, (await apply(await plan(gh), gh)).entries);
    expect(created).toEqual([]);
    expect(originHeads()).toBe("refs/heads/main");
  });

  it("removes the local copy of a closed PR still under refs/pull", async () => {
    const { wt, branch, fake } = closed(true);
    await apply(await plan(fake.gh), fake.gh);
    expect(existsSync(wt)).toBe(false);
    expect(hasBranch(branch)).toBe(false);
    expect(fake.created).toEqual([]);
    expect(originHeads()).toBe("refs/heads/main");
  });

  it("removes at most 100 items of a repo in one sweep", async () => {
    for (let i = 0; i < 101; i++) git(repo, "branch", `agent/res@t${i}`, base);
    // Not the repo's first sweep, which removes fewer.
    const line = JSON.stringify({
      repo: join(repo, ".git"),
      action: "removed",
    });
    writeFileSync(reportPath, `${line}\n`);
    const { entries, totals } = await apply(await plan());
    expect(totals.removed).toBe(100);
    expect(entries.filter((e) => e.action === "waiting")).toHaveLength(1);
    expect(git(repo, "branch", "--list", "agent/*").split("\n")).toHaveLength(
      1,
    );
  }, 120_000);
});

describe("markRemoving", () => {
  it("makes ensureWorktree refuse the folder until it is released", () => {
    const thread = "task:t_1";
    const ensure = () => ensureWorktree("res", repo, trees, thread);
    const release = markRemoving("res@task@t_1");
    expect(ensure).toThrow();
    release();
    const path = ensure();
    const again = markRemoving("res@task@t_1");
    expect(ensure).toThrow();
    again();
    expect(ensure()).toBe(path);
  });
});
