import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import {
  type ProcessScan,
  readProcesses,
} from "../src/adapters/out/git/sweep-in-use.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { SweepPlan } from "../src/core/worktree/domain/model/sweep-plan.ts";
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { runSweep, sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// The worktree sweep keeps a folder that a process uses, or that changed
// recently, when it plans and again right before it removes.

const DAY = 24 * 60 * 60 * 1000;
const IN_USE = "in use by sleep (pid 4242)";
const RECENT = "changed in the last 24 h: a.txt";
const REAL_TIMEOUT_MS = 30_000;

let root: string;
let origin: string;
let repo: string;
let agents: string;
let trees: string;
let files: string;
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
  changes: Record<string, string>,
  message = "work",
): string {
  for (const [path, text] of Object.entries(changes)) write(cwd, path, text);
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", message, "--allow-empty");
  return git(cwd, "rev-parse", "HEAD");
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-use-")));
  origin = join(root, "origin.git");
  repo = join(root, "repo");
  agents = join(root, "agents");
  trees = join(root, "worktrees");
  files = join(root, "files");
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
  commit(repo, { "a.txt": "hello\n" }, "init");
  git(repo, "push", "-q", "origin", "main");
  write(
    agents,
    "res/agent.md",
    "---\nroute: claude-code\nworkspace: repo\nkind: instantiated\n---\nRead.\n",
  );
  store = new SqliteDatabase(join(root, "agents.db"));
});
afterEach(() => {
  process.env.PATH = oldPath;
  const called = existsSync(marker);
  store.close();
  rmSync(root, { recursive: true, force: true });
  expect(called).toBe(false);
});

const gh: Gh = async (args) =>
  JSON.stringify(args[0] === "repo" ? { isPrivate: true } : []);

const now = () => Date.now() + 30 * DAY;

type Read = () => Promise<ProcessScan>;

/** Plans with this scan; with the real one when `read` is null. */
const plan = (read: Read | null = noProcesses) =>
  planSweep({
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    gh,
    fetch: true,
    now,
    ...(read && { readProcesses: read }),
  });

const apply = (
  planned: SweepPlan,
  read: Read | null = noProcesses,
  signal?: AbortSignal,
) =>
  applySweep(
    {
      ...sweepPorts(store),
      gh,
      filesDir: files,
      report: new FsSweepReportRepository(root),
      now,
      ...(read && { readProcesses: read }),
      ...(signal && { signal }),
    },
    planned,
  );

/** A done, merged worktree with a run report in `runs/`. */
function merged() {
  const id = seedTask(store.tasks, {
    agent: "res",
    requestedBy: "human",
    input: "do it",
    workspace: repo,
  }).id;
  moveTask(store.tasks, id, "working");
  moveTask(store.tasks, id, "completed");
  const wt = ensureWorktree("res", repo, trees, `task:${id}`);
  // An earlier one of these has already moved the remote's main.
  git(wt, "fetch", "-q", "origin");
  git(wt, "merge", "-q", "--ff-only", "origin/main");
  commit(wt, { [`${id}.txt`]: "work\n" });
  git(wt, "push", "-q", "origin", "HEAD:main");
  write(wt, "runs/1/log.txt", "log\n");
  const folder = `res@task@${id}`;
  return { wt, folder, branch: `agent/${folder}` };
}

type Merged = ReturnType<typeof merged>;

/** A scan with one process, working in `dir`. */
const sleeperIn = (dir: string, ...args: string[]): ProcessScan => ({
  processes: [
    {
      pid: 4242,
      program: "sleep",
      cwd: dir,
      files: [],
      args: ["sleep", ...args],
      named: [],
      mounts: [],
    },
  ],
  blind: [],
});

/** Makes a tracked file recent for the sweep's clock; its content stays. */
function touch(wt: string) {
  const at = new Date(now());
  utimesSync(join(wt, "a.txt"), at, at);
}

const hasBranch = (name: string) => git(repo, "branch", "--list", name) !== "";

function itemOf(planned: SweepPlan, folder: string) {
  const item = planned.items.find((i) => i.folder === folder);
  if (!item) throw new Error(`no item ${folder}`);
  return item;
}

function entryOf(entries: SweepEntry[], folder: string): SweepEntry {
  const entry = entries.find((e) => e.folder === folder);
  if (!entry) throw new Error(`no entry ${folder}`);
  return entry;
}

/** The folder, the branch and `runs/` are as they were. */
function expectUntouched(item: Merged) {
  expect(existsSync(join(item.wt, ".git"))).toBe(true);
  expect(hasBranch(item.branch)).toBe(true);
  expect(readFileSync(join(item.wt, "runs/1/log.txt"), "utf8")).toBe("log\n");
  expect(existsSync(join(files, item.folder))).toBe(false);
}

describe("the sweep and folders in use", () => {
  it("keeps a worktree a process is in, naming the program and pid only", async () => {
    const used = merged();
    const unused = merged();
    // Built here so that no secret-looking text is in the repository.
    const secret = ["sk", "live", "a".repeat(24)].join("_");
    const read = async () => sleeperIn(used.wt, secret);

    const planned = await plan(read);

    const item = itemOf(planned, used.folder);
    expect(item.action).toBe("keep");
    expect(item.reason).toContain(IN_USE);
    expect(JSON.stringify(planned)).not.toContain(secret);
    expect(itemOf(planned, unused.folder).action).toBe("remove");
    await apply(planned, read);
    expectUntouched(used);
  });

  it("keeps every worktree when it cannot be told what is in use", async () => {
    const items = [merged(), merged()];
    const read = async () => ({ unknown: "no /proc here" });

    const planned = await plan(read);

    for (const item of items) {
      expect(itemOf(planned, item.folder)).toMatchObject({
        action: "keep",
        reason: expect.stringContaining(
          "cannot tell whether it is in use: no /proc here",
        ),
      });
    }
    const report = await apply(planned, read);
    expect(report.totals.removed).toBe(0);
    for (const item of items) expectUntouched(item);
  });

  it("keeps a worktree with a recently changed file", async () => {
    const item = merged();
    touch(item.wt);

    const planned = await plan();

    expect(itemOf(planned, item.folder)).toMatchObject({
      action: "keep",
      reason: expect.stringContaining(RECENT),
    });
    await apply(planned);
    expectUntouched(item);
  });

  it.each([
    {
      what: "a process moved into it",
      scan: (wt: string) => sleeperIn(wt),
      change: (_wt: string) => {},
      reason: IN_USE,
    },
    {
      what: "it cannot be told what is in use",
      scan: (_wt: string): ProcessScan => ({ unknown: "no /proc here" }),
      change: (_wt: string) => {},
      reason: "cannot tell whether it is in use: no /proc here",
    },
    {
      what: "a file in it changed",
      scan: (_wt: string): ProcessScan => ({ processes: [], blind: [] }),
      change: touch,
      reason: RECENT,
    },
  ])("keeps a worktree planned for removal when $what since", async (c) => {
    const item = merged();
    const planned = await plan();
    expect(itemOf(planned, item.folder).action).toBe("remove");
    c.change(item.wt);

    const { entries } = await apply(planned, async () => c.scan(item.wt));

    expect(entryOf(entries, item.folder)).toMatchObject({
      action: "kept",
      reason: expect.stringContaining(c.reason),
    });
    expectUntouched(item);
  });

  it("reads the processes once per plan", async () => {
    merged();
    merged();
    merged();
    let calls = 0;

    await plan(() => {
      calls++;
      return noProcesses();
    });

    expect(calls).toBe(1);
  });

  it("reads the processes once for each removal", async () => {
    merged();
    merged();
    merged();
    const planned = await plan();
    let calls = 0;

    const report = await apply(planned, () => {
      calls++;
      return noProcesses();
    });

    expect(report.totals.removed).toBe(3);
    expect(calls).toBe(3);
  });

  it("waits for the processes before its last check of a removal", async () => {
    const item = merged();
    const planned = await plan();
    const stop = new AbortController();
    const read = async () => {
      // Late, so that only a sweep that waits for the scan sees the stop.
      await delay(50);
      stop.abort();
      return noProcesses();
    };

    const { entries } = await apply(planned, read, stop.signal);

    expect(entryOf(entries, item.folder)).toMatchObject({
      action: "kept",
      reason: "the sweep was stopped",
    });
    expectUntouched(item);
  });

  it("reads the processes through runSweep, to plan and to remove", async () => {
    const item = merged();
    let calls = 0;

    const report = await runSweep({
      store,
      specs: () => fsProject(agents).agents.all(),
      worktreesDir: trees,
      dataDir: join(root, "data"),
      gh,
      now,
      // Nothing uses the folder at the plan; something does at the removal.
      readProcesses: async () =>
        ++calls === 1 ? noProcesses() : sleeperIn(item.wt),
    });

    expect(entryOf(report.entries, item.folder)).toMatchObject({
      action: "kept",
      reason: expect.stringContaining(IN_USE),
    });
    expect(calls).toBe(2);
    expect(existsSync(join(item.wt, ".git"))).toBe(true);
    expect(hasBranch(item.branch)).toBe(true);
  });

  it(
    "sees a real process in a worktree when no scan is given",
    async () => {
      const item = merged();
      const child = spawn("sleep", ["30"], { cwd: item.wt, stdio: "ignore" });
      const ended = once(child, "exit");
      try {
        await once(child, "spawn");
        const reason = `in use by sleep (pid ${child.pid})`;

        const planned = await plan(null);
        const { entries } = await apply(planned, null);

        expect(itemOf(planned, item.folder)).toMatchObject({
          action: "keep",
          reason: expect.stringContaining(reason),
        });
        expect(entryOf(entries, item.folder)).toMatchObject({
          action: "kept",
          reason: expect.stringContaining(reason),
        });
        expectUntouched(item);
      } finally {
        child.kill("SIGKILL");
        await ended;
      }
    },
    REAL_TIMEOUT_MS,
  );

  it(
    "runs none of its own git processes while it reads the processes",
    async () => {
      const item = merged();
      let calls = 0;
      const seen: string[] = [];
      const read = async (): Promise<ProcessScan> => {
        calls++;
        const scan = await readProcesses();
        if ("unknown" in scan) return scan;
        for (const { program, cwd } of scan.processes) {
          if (cwd === root || cwd?.startsWith(`${root}/`)) seen.push(program);
        }
        // What this machine hides must not decide the test.
        return { ...scan, blind: [] };
      };

      const report = await apply(await plan(read), read);

      expect(calls).toBe(2);
      expect(seen).toEqual([]);
      expect(entryOf(report.entries, item.folder).action).toBe("removed");
      expect(existsSync(item.wt)).toBe(false);
    },
    REAL_TIMEOUT_MS,
  );
});
