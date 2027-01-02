import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { runSweep, sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// The five pull request slots of the worktree and branch sweep
// (docs/plan/worktree-sweep/gaps.md, fix 4).

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let origin: string;
let repo: string;
let agents: string;
let trees: string;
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
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-slots-")));
  origin = join(root, "origin.git");
  repo = join(root, "repo");
  agents = join(root, "agents");
  trees = join(root, "worktrees");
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
  agent("res", "kind: instantiated\n");
  store = new SqliteDatabase(join(root, "agents.db"));
});
afterEach(() => {
  process.env.PATH = oldPath;
  const called = existsSync(marker);
  store.close();
  rmSync(root, { recursive: true, force: true });
  expect(called).toBe(false);
});

const flag = (args: readonly string[], name: string) =>
  args[args.indexOf(name) + 1] ?? "";

/** A `gh` whose `pr create` throws for the heads in `failing`. */
function fakeGh(failing: ReadonlySet<string> = new Set()) {
  const prs: object[] = [];
  /** The `--head` of every `pr create`, the failed ones too. */
  const tried: string[] = [];
  const gh: Gh = async (args) => {
    if (args[0] === "repo") return JSON.stringify({ isPrivate: true });
    if (args[1] !== "create") return JSON.stringify(prs);
    const head = flag(args, "--head");
    tried.push(head);
    if (failing.has(head)) throw new Error("gh: cannot create");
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
  return { gh, tried };
}

const now = () => Date.now() + 30 * DAY;

/** Completed tasks with a worktree each, in the order the sweep takes them. */
function items(count: number) {
  return Array.from({ length: count }, () => {
    const id = seedTask(store.tasks, {
      agent: "res",
      requestedBy: "human",
      input: "do it",
      workspace: repo,
    }).id;
    moveTask(store.tasks, id, "working");
    moveTask(store.tasks, id, "completed");
    const wt = ensureWorktree("res", repo, trees, `task:${id}`);
    const folder = `res@task@${id}`;
    return { id, wt, folder, branch: `agent/${folder}` };
  }).sort((a, b) => a.folder.localeCompare(b.folder));
}

function entryOf(entries: SweepEntry[], folder: string): SweepEntry {
  const entry = entries.find((e) => e.folder === folder);
  if (!entry) throw new Error(`no entry ${folder}`);
  return entry;
}

describe("the pull request slots of a sweep", () => {
  it("takes no slot for a remote-branch commit whose PR title is unsafe", async () => {
    // Built here so that no secret-looking text is in the repository.
    const secret = ["sk", "live", "a".repeat(24)].join("_");
    const all = items(6);
    all.forEach((item, i) => {
      const subject = i < 5 ? `add ${secret}` : "work";
      commit(item.wt, { [`${item.id}.txt`]: "work\n" }, subject);
      git(item.wt, "push", "-q", "origin", `HEAD:refs/heads/feature-${i}`);
    });

    const planned = await planSweep({
      ...sweepPorts(store),
      specs: () => fsProject(agents).agents.all(),
      worktreesDir: trees,
      gh: fakeGh().gh,
      fetch: true,
      now,
      readProcesses: noProcesses,
    });

    expect(
      all.map(
        (item) =>
          planned.items.find((i) => i.folder === item.folder)?.action ?? null,
      ),
    ).toEqual(["keep", "keep", "keep", "keep", "keep", "open-pr"]);
  });

  /** Six unpushed items, the PRs of the first five failing every time. */
  function fiveFailing() {
    const all = items(6).map((item) => {
      const sha = commit(item.wt, { [`${item.id}.txt`]: "work\n" });
      return { ...item, sha, head: `agentbus/${item.id}-${sha.slice(0, 7)}` };
    });
    const failed = all.slice(0, 5);
    const last = all[5] as (typeof all)[number];
    const heads = new Set(failed.map((item) => item.head));
    const { gh, tried } = fakeGh(heads);
    const sweep = () =>
      runSweep({
        store,
        specs: () => fsProject(agents).agents.all(),
        worktreesDir: trees,
        dataDir: join(root, "data"),
        gh,
        now,
        readProcesses: noProcesses,
      });
    return { failed, last, heads, tried, sweep };
  }

  it("does not let five PRs that keep failing block the sixth for ever", async () => {
    const { failed, last, heads, tried, sweep } = fiveFailing();

    const first = (await sweep()).entries;
    expect(failed.map((i) => entryOf(first, i.folder).action)).toEqual(
      Array(5).fill("kept"),
    );
    expect(entryOf(first, last.folder).action).toBe("waiting");
    expect(tried).toHaveLength(5);

    const second = (await sweep()).entries;
    expect(entryOf(second, last.folder).action).toBe("pr-opened");
    // The failed ones are tried again in the slots left.
    expect(tried.filter((head) => heads.has(head)).length).toBeGreaterThan(5);
    for (const item of failed) {
      expect(git(item.wt, "rev-parse", "HEAD")).toBe(item.sha);
      expect(git(repo, "branch", "--list", item.branch)).not.toBe("");
    }
  }, 30_000);

  it("remembers the failed PR attempts without the report", async () => {
    const { last, sweep } = fiveFailing();
    const data = join(root, "data");

    await sweep();
    // The report is never trimmed, so the server must not read it.
    rmSync(join(data, "worktree-sweeps.jsonl"));
    const reports = new FsSweepReportRepository(data);
    expect((await reports.noPrAttempts()).size).toBe(5);

    const second = (await sweep()).entries;
    expect(entryOf(second, last.folder).action).toBe("pr-opened");
    expect((await reports.noPrAttempts()).size).toBeGreaterThanOrEqual(5);
  }, 30_000);
});
