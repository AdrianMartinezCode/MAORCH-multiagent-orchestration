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
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeModel } from "../src/adapters/out/fake/fake-model.ts";
import { sweepReportPath } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { Clock } from "../src/core/shared/clock.ts";
import { type Stack, startStack } from "../src/main/stack.ts";
import { RULES_DIR } from "./prolog.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { runSweep } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// The automatic worktree and branch sweep: one run, the hourly timer and the
// server wiring (docs/plan/worktree-sweep/spec.md, piece 6).

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

const sweepRun = () => import("../src/adapters/in/timer/sweep-worktrees.ts");

let root: string;
let origin: string;
let repo: string;
let agents: string;
let dataDir: string;
let trees: string;
let reportPath: string;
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
function commit(cwd: string, files: Record<string, string>): string {
  for (const [path, text] of Object.entries(files)) write(cwd, path, text);
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", "work", "--allow-empty");
  return git(cwd, "rev-parse", "HEAD");
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-run-")));
  origin = join(root, "origin.git");
  repo = join(root, "repo");
  agents = join(root, "agents");
  dataDir = join(root, "data");
  trees = join(dataDir, "worktrees");
  reportPath = join(dataDir, "worktree-sweeps.jsonl");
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
  commit(repo, { "a.txt": "hello\n" });
  git(repo, "push", "-q", "origin", "main");
  write(
    agents,
    join("res", "agent.md"),
    "---\nroute: claude-code\nworkspace: repo\nkind: instantiated\n---\nRead.\n",
  );
  mkdirSync(dataDir);
  store = new SqliteDatabase(join(dataDir, "agents.db"));
});
afterEach(() => {
  process.env.PATH = oldPath;
  const called = existsSync(marker);
  store.close();
  rmSync(root, { recursive: true, force: true });
  expect(called).toBe(false);
});

/** A `gh` with no pull requests at first; `pr create` adds to them. */
function fakeGh(onCall: (args: readonly string[]) => void = () => {}) {
  const prs: object[] = [];
  const created: string[][] = [];
  const gh: Gh = async (args) => {
    onCall(args);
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

const newTask = () =>
  seedTask(store.tasks, {
    agent: "res",
    requestedBy: "human",
    input: "do it",
    workspace: repo,
  }).id;

function worktreeOf(id: string) {
  const wt = ensureWorktree("res", repo, trees, `task:${id}`);
  const folder = `res@task@${id}`;
  return { id, wt, folder, branch: `agent/${folder}` };
}

/** A completed task and its worktree. */
function done() {
  const id = newTask();
  moveTask(store.tasks, id, "working");
  moveTask(store.tasks, id, "completed");
  return worktreeOf(id);
}

/** A done worktree whose commit is on the remote default branch. */
function merged() {
  const item = done();
  // An earlier one of these has already moved the remote's main.
  git(item.wt, "fetch", "-q", "origin");
  git(item.wt, "merge", "-q", "--ff-only", "origin/main");
  commit(item.wt, { [`${item.id}.txt`]: "work\n" });
  git(item.wt, "push", "-q", "origin", "HEAD:main");
  git(item.wt, "fetch", "-q", "origin");
  return item;
}

/** A done worktree with a commit on no remote, on top of the first commit. */
function unpushed() {
  const item = done();
  commit(item.wt, { [`${item.id}.txt`]: "work\n" });
  return item;
}

const hasBranch = (name: string) => git(repo, "branch", "--list", name) !== "";

const originHeads = () =>
  git(origin, "for-each-ref", "--format=%(refname)", "refs/heads").split("\n");

const lines = () =>
  readFileSync(reportPath, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { folder: string; action: string });

async function sweep(gh: Gh, signal?: AbortSignal) {
  return runSweep({
    store,
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    dataDir,
    gh,
    now: () => Date.now() + 30 * DAY,
    readProcesses: noProcesses,
    ...(signal && { signal }),
  });
}

describe("runSweep", () => {
  it("sweeps every hour and reports to worktree-sweeps.jsonl in the data dir", async () => {
    const { SWEEP_MS } = await sweepRun();
    expect(SWEEP_MS).toBe(HOUR);
    expect(sweepReportPath(dataDir)).toBe(reportPath);
  });

  it("fetches, removes what was merged on the remote and appends the report", async () => {
    const item = done();
    commit(item.wt, { "c.txt": "work\n" });
    git(item.wt, "push", "-q", "origin", "HEAD:refs/heads/feature");
    // Merged elsewhere: this repo has the merge commit only after a fetch.
    const other = join(root, "other");
    git(root, "clone", "-q", origin, other);
    identify(other);
    git(other, "merge", "-q", "--no-ff", "-m", "merge", "origin/feature");
    git(other, "push", "-q", "origin", "main");
    git(origin, "update-ref", "-d", "refs/heads/feature");

    const report = await sweep(fakeGh().gh);

    expect(report.totals.removed).toBe(1);
    expect(existsSync(item.wt)).toBe(false);
    expect(hasBranch(item.branch)).toBe(false);
    expect(lines()).toContainEqual(
      expect.objectContaining({ folder: item.folder, action: "removed" }),
    );
  });

  it("moves an untracked runs/ to worktree-files in the data dir", async () => {
    const item = merged();
    write(item.wt, "runs/x.txt", "log\n");
    await sweep(fakeGh().gh);
    const moved = join(dataDir, "worktree-files", item.folder, "runs", "x.txt");
    expect(readFileSync(moved, "utf8")).toBe("log\n");
    expect(existsSync(item.wt)).toBe(false);
  });

  it("does not remove the worktree of a timed out task", async () => {
    const id = newTask();
    moveTask(store.tasks, id, "working");
    store.tasks.append(id, "run.timeout", {});
    moveTask(store.tasks, id, "failed");
    const item = worktreeOf(id);
    await sweep(fakeGh().gh);
    expect(existsSync(join(item.wt, ".git"))).toBe(true);
    expect(hasBranch(item.branch)).toBe(true);
    expect(lines()).toContainEqual(
      expect.objectContaining({ folder: item.folder, action: "kept" }),
    );
  });

  it("changes nothing when its signal is already aborted", async () => {
    await sweepRun();
    const gone = merged();
    const work = unpushed();
    const { gh, created } = fakeGh();

    await sweep(gh, AbortSignal.abort()).catch(() => {});

    for (const item of [gone, work]) {
      expect(existsSync(join(item.wt, ".git"))).toBe(true);
      expect(hasBranch(item.branch)).toBe(true);
    }
    expect(created).toEqual([]);
    expect(originHeads()).toEqual(["refs/heads/main"]);
  });

  it("pushes no further item once aborted while applying", async () => {
    await sweepRun();
    unpushed();
    unpushed();
    const stop = new AbortController();
    const { gh, created } = fakeGh((args) => {
      if (args[1] === "create") stop.abort();
    });

    await sweep(gh, stop.signal).catch(() => {});

    expect(created).toHaveLength(1);
    expect(
      originHeads().filter((r) => r.startsWith("refs/heads/agentbus/")),
    ).toHaveLength(1);
  });

  it("lets a run take the folder while its removal reads the remote", async () => {
    const item = merged();
    let calls = 0;
    const refused: unknown[] = [];
    const { gh } = fakeGh(() => {
      // The report file is there once applying has begun.
      if (!existsSync(reportPath)) return;
      calls++;
      try {
        ensureWorktree("res", repo, trees, `task:${item.id}`);
      } catch (error) {
        refused.push(error);
      }
    });

    await sweep(gh);

    expect(calls).toBeGreaterThan(0);
    expect(refused).toEqual([]);
    expect(existsSync(item.wt)).toBe(false);
  });

  it("removes no further item once aborted while applying", async () => {
    await sweepRun();
    const items = [merged(), merged()];
    const stop = new AbortController();
    // The report file is there once applying has begun.
    const { gh } = fakeGh(() => {
      if (existsSync(reportPath)) stop.abort();
    });

    await sweep(gh, stop.signal).catch(() => {});

    expect(stop.signal.aborted).toBe(true);
    expect(items.filter((i) => existsSync(i.wt)).length).toBeGreaterThan(0);
  });
});

function fakeClock() {
  const timers: { ms: number; fn: () => void; on: boolean }[] = [];
  const clock: Clock = {
    now: () => 0,
    sleep: async () => {},
    every: (ms, fn) => {
      const timer = { ms, fn, on: true };
      timers.push(timer);
      return () => {
        timer.on = false;
      };
    },
  };
  const tick = () => {
    for (const timer of timers) if (timer.on) timer.fn();
  };
  return { clock, timers, tick };
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("startSweeps", () => {
  async function start(run: (signal: AbortSignal) => Promise<unknown>) {
    const { startSweeps } = await sweepRun();
    const time = fakeClock();
    const warnings: string[] = [];
    const stop = startSweeps({
      sweepWorktrees: {
        // Not async: a sync throw of `run` must reach the timer as one.
        execute: ({ signal = new AbortController().signal }) =>
          run(signal).then(() => ({
            sweep: "",
            entries: [],
            totals: { removed: 0, "pr-opened": 0, kept: 0, waiting: 0 },
            unreadProcesses: 0,
          })),
      },
      clock: time.clock,
      warn: (line) => warnings.push(line),
    });
    await flush();
    return { ...time, warnings, stop };
  }

  it("sweeps right away and then on every interval", async () => {
    const run = vi.fn(async () => {});
    const { timers, tick, stop } = await start(run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(timers.map((t) => t.ms)).toEqual([HOUR]);
    tick();
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    await stop();
  });

  it("skips a tick while a sweep runs", async () => {
    const running = deferred();
    const run = vi.fn(() => running.promise);
    const { tick, stop } = await start(run);
    tick();
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
    running.resolve();
    await flush();
    tick();
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    await stop();
  });

  it.each([
    ["a rejected", () => Promise.reject(new Error("boom"))],
    [
      "a throwing",
      (): Promise<void> => {
        throw new Error("boom");
      },
    ],
  ])("warns about %s sweep and goes on", async (_, fail) => {
    const run = vi.fn(async () => {});
    run.mockImplementationOnce(fail);
    const { tick, warnings, stop } = await start(run);
    await flush();
    expect(warnings).toEqual([expect.stringContaining("worktree sweep")]);
    expect(warnings[0]).toContain("boom");
    tick();
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    await stop();
  });

  it("stops the timer, aborts the sweep and resolves only after it ended", async () => {
    const running = deferred();
    let signal: AbortSignal | undefined;
    const run = vi.fn((s: AbortSignal) => {
      signal = s;
      return running.promise;
    });
    const { timers, tick, stop } = await start(run);
    expect(signal?.aborted).toBe(false);

    let stopped = false;
    const stopping = stop().then(() => {
      stopped = true;
    });
    await flush();
    expect(signal?.aborted).toBe(true);
    expect(timers.map((t) => t.on)).toEqual([false]);
    expect(stopped).toBe(false);

    running.resolve();
    await stopping;
    tick();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not warn about a failure the stop caused", async () => {
    const { stop, warnings } = await start(
      (signal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    await stop();
    await flush();
    expect(warnings).toEqual([]);
  });
});

describe("startStack and the sweep", () => {
  let stack: Stack | undefined;
  let gate: ReturnType<typeof deferred>;
  let calls: number;

  beforeEach(() => {
    gate = deferred();
    calls = 0;
  });
  afterEach(async () => {
    gate.resolve();
    await stack?.close();
    stack = undefined;
  });

  /** Answers only once the gate opens. */
  const slowGh: Gh = async (args) => {
    calls++;
    await gate.promise;
    return args[0] === "repo" ? JSON.stringify({ isPrivate: true }) : "[]";
  };

  const start = (extra: { sweep?: { dataDir: string; gh?: Gh } } = {}) =>
    startStack({
      store,
      agentsDir: agents,
      rulesDir: RULES_DIR,
      port: 0,
      models: { get: () => new FakeModel([]) },
      ...extra,
    });

  it("never sweeps without the sweep option", async () => {
    const item = merged();
    stack = await start();
    await sleep(500);
    await stack.close();
    stack = undefined;
    expect(existsSync(reportPath)).toBe(false);
    expect(existsSync(marker)).toBe(false);
    expect(existsSync(join(item.wt, ".git"))).toBe(true);
  });

  it("starts a sweep at start without waiting for it", async () => {
    const item = merged();
    stack = await start({ sweep: { dataDir, gh: slowGh } });
    await vi.waitFor(() => expect(calls).toBeGreaterThan(0), {
      timeout: 5000,
    });
    gate.resolve();
    await vi.waitFor(
      () =>
        expect(lines()).toContainEqual(
          expect.objectContaining({ folder: item.folder }),
        ),
      { timeout: 5000 },
    );
  });

  it("resolves close() only after the running sweep ended", async () => {
    merged();
    stack = await start({ sweep: { dataDir, gh: slowGh } });
    await vi.waitFor(() => expect(calls).toBeGreaterThan(0), {
      timeout: 5000,
    });

    let closed = false;
    const closing = stack.close().then(() => {
      closed = true;
    });
    stack = undefined;
    await sleep(500);
    expect(closed).toBe(false);

    gate.resolve();
    await closing;
  });
});
