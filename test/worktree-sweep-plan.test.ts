import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { NewTask } from "../src/core/task/domain/model/task.ts";
import type {
  SweepItem,
  SweepPlan,
} from "../src/core/worktree/domain/model/sweep-plan.ts";
import { fsProject } from "./support/agents.ts";
import { enqueue } from "./support/messages.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// The plan of the worktree and branch sweep (docs/plan/worktree-sweep/spec.md).

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let origin: string;
let repo: string;
let agents: string;
let trees: string;
let base: string;
let store: SqliteDatabase;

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
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-plan-")));
  origin = join(root, "origin.git");
  repo = join(root, "repo");
  agents = join(root, "agents");
  trees = join(root, "worktrees");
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
  store.close();
  rmSync(root, { recursive: true, force: true });
});

function fakeGh(prs: object[] | Error = []): Gh {
  return async (args) => {
    if (prs instanceof Error) throw prs;
    if (args[0] === "pr") return JSON.stringify(prs);
    return JSON.stringify({ isPrivate: true });
  };
}

function pr(number: number, head: string, headRefName = `pr-${number}`) {
  return {
    number,
    state: "OPEN",
    headRefOid: head,
    headRefName,
    baseRefName: "main",
    mergeCommit: null,
    mergedAt: null,
  };
}

const newTask = (extra: Partial<NewTask> = {}) =>
  seedTask(store.tasks, {
    agent: "res",
    requestedBy: "human",
    input: "do it",
    workspace: repo,
    ...extra,
  }).id;

/** The worktree of the instance that works on the task. */
function worktree(id: string) {
  const path = ensureWorktree("res", repo, trees, `task:${id}`);
  return { id, wt: path, folder: `res@task@${id}` };
}

/** A completed task and its worktree. */
function done(extra: Partial<NewTask> = {}) {
  const id = newTask(extra);
  moveTask(store.tasks, id, "working");
  moveTask(store.tasks, id, "completed");
  return worktree(id);
}

/** A completed task with one unpushed commit. */
function unpushed(extra: Partial<NewTask> = {}) {
  const item = done(extra);
  const sha = commit(item.wt, { [`${item.id}.txt`]: "work\n" });
  return { ...item, sha };
}

/** The plan `days` from now; 30 is past every grace period. */
const plan = (days = 30, gh: Gh = fakeGh()) =>
  planSweep({
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    gh,
    fetch: false,
    now: () => Date.now() + days * DAY,
    readProcesses: noProcesses,
  });

function find(result: SweepPlan, folder: string): SweepItem {
  const item = result.items.find((i) => i.folder === folder);
  if (!item) throw new Error(`no item ${folder}`);
  return item;
}

const tipActions = (item: SweepItem) => item.tips.map((t) => t.outcome.action);

function expectHeld(item: SweepItem) {
  expect(item.action).toBe("keep");
  expect(item.held).not.toBeNull();
  expect(item.reason).toMatch(/^held:/);
  expect(tipActions(item)).not.toContain("push-pr");
}

/** Another clone moves the default branch; `repo` does not fetch it. */
function moveRemoteDefault(): string {
  const other = join(root, "other");
  git(root, "clone", "-q", origin, other);
  identify(other);
  const sha = commit(other, { "other.txt": "new\n" });
  git(other, "push", "-q", "origin", "main");
  return sha;
}

describe("planSweep", () => {
  it("plans a push and a PR for a final task's unpushed commit", async () => {
    const { id, folder, sha } = unpushed();
    const result = await plan();
    const item = find(result, folder);
    expect(item.action).toBe("push-pr");
    expect(item.tips[0]?.push).toEqual({
      branch: `agentbus/${id}-${sha.slice(0, 7)}`,
      commits: 1,
    });
    expect(item.head?.sha).toBe(sha);
    expect(item.branch?.sha).toBe(sha);
    expect(result.totals["push-pr"]).toBe(1);
  });

  it("holds an item while a sibling task is working", async () => {
    const parentTaskId = newTask();
    moveTask(store.tasks, parentTaskId, "working");
    moveTask(store.tasks, parentTaskId, "completed");
    const { folder } = unpushed({ parentTaskId });
    moveTask(store.tasks, newTask({ parentTaskId }), "working");
    expectHeld(find(await plan(), folder));
  });

  it("holds an item whose branch an open task's input names", async () => {
    const { folder } = unpushed();
    newTask({ input: `review the branch agent/${folder}` });
    expectHeld(find(await plan(), folder));
  });

  it("holds an item that an open task of another tree has as its workspace", async () => {
    const { folder, wt } = done();
    newTask({ workspace: wt });
    expectHeld(find(await plan(), folder));
  });

  it("holds an item with a queued message, or started by an eval", async () => {
    const queued = unpushed();
    enqueue(store, {
      thread: `task:${queued.id}`,
      from: "human",
      to: "res",
      kind: "tell",
      body: "q",
      hops: 0,
    });
    const trial = unpushed({ requestedBy: "evals:run1" });
    const result = await plan();
    expectHeld(find(result, queued.folder));
    expectHeld(find(result, trial.folder));
  });

  it("holds a known task for three days after its tree changed", async () => {
    const { folder } = unpushed();
    expectHeld(find(await plan(2), folder));
    expect(find(await plan(4), folder).held).toBeNull();
  });

  it("holds an unknown task for fourteen days", async () => {
    const { folder, wt } = worktree("t_deadbeef");
    commit(wt, { "c.txt": "work\n" });
    expectHeld(find(await plan(4), folder));
    expect(find(await plan(15), folder).held).toBeNull();
  });

  it("plans one PR for a chain of three tips", async () => {
    const a = unpushed();
    const b = done();
    git(b.wt, "reset", "-q", "--hard", a.sha);
    const second = commit(b.wt, { "b.txt": "work\n" });
    const c = done();
    git(c.wt, "reset", "-q", "--hard", second);
    commit(c.wt, { "c.txt": "work\n" });
    const result = await plan();
    expect(find(result, a.folder).action).toBe("wait");
    expect(find(result, b.folder).action).toBe("wait");
    expect(find(result, c.folder).action).toBe("push-pr");
  });

  it("plans one PR for two items at the same unpushed commit", async () => {
    const a = unpushed();
    const b = done();
    git(b.wt, "reset", "-q", "--hard", a.sha);
    const result = await plan();
    expect(
      [find(result, a.folder).action, find(result, b.folder).action].sort(),
    ).toEqual(["push-pr", "wait"]);
  });

  it("lists an agent branch that has no worktree", async () => {
    const folder = `res@task@${newTask()}`;
    git(repo, "branch", `agent/${folder}`, "main");
    expect(find(await plan(), folder)).toMatchObject({
      path: null,
      branch: { name: `agent/${folder}`, sha: base },
    });
  });

  it("removes a worktree whose commit is on the default branch", async () => {
    const { folder, wt } = done();
    const result = await plan();
    expect(find(result, folder)).toMatchObject({
      kind: "instance",
      path: wt,
      action: "remove",
      held: null,
      moveRuns: false,
    });
    expect(result.totals.remove).toBe(1);
  });

  it("keeps a worktree with an edit, an untracked file or an ignored .env", async () => {
    const edit = done();
    write(edit.wt, "a.txt", "changed\n");
    const untracked = done();
    write(untracked.wt, "notes.txt", "n\n");
    const ignored = done();
    write(ignored.wt, ".env", "X=1\n");
    const result = await plan();
    for (const [item, reason] of [
      [edit, /uncommitted|a\.txt/i],
      [untracked, /untracked|notes\.txt/i],
      [ignored, /\.env/],
    ] as const) {
      expect(find(result, item.folder).action).toBe("keep");
      expect(find(result, item.folder).reason).toMatch(reason);
    }
  });

  it("removes over rebuildable ignored files and marks runs/ to be moved", async () => {
    const modules = done();
    write(modules.wt, "node_modules/x/index.js", "x\n");
    const runs = done();
    write(runs.wt, "runs/x", "log\n");
    const result = await plan();
    expect(find(result, modules.folder)).toMatchObject({
      action: "remove",
      moveRuns: false,
    });
    expect(find(result, runs.folder)).toMatchObject({
      action: "remove",
      moveRuns: true,
    });
  });

  it("keeps a commit that a local branch of the human holds, naming it", async () => {
    const { folder, sha } = unpushed();
    git(repo, "branch", "mine", sha);
    const item = find(await plan(), folder);
    expect(item.action).toBe("keep");
    expect(item.reason).toContain("mine");
  });

  it("keeps a worktree switched to another branch, naming it", async () => {
    const { folder, wt } = done();
    git(wt, "switch", "-q", "-c", "side");
    commit(wt, { "c.txt": "work\n" });
    const item = find(await plan(), folder);
    expect(item.action).toBe("keep");
    expect(item.reason).toContain("side");
  });

  it("keeps the folder of a timed out task but still pushes its commits", async () => {
    const timedOut = () => {
      const id = newTask();
      moveTask(store.tasks, id, "working");
      store.tasks.append(id, "run.timeout", {});
      moveTask(store.tasks, id, "failed");
      return worktree(id);
    };
    const work = timedOut();
    commit(work.wt, { "c.txt": "work\n" });
    const clean = timedOut();
    const result = await plan();
    expect(find(result, work.folder).action).toBe("push-pr");
    expect(find(result, clean.folder).action).toBe("keep");
  });

  it("keeps an unpushed commit that adds a secret file", async () => {
    const { folder, wt } = done();
    write(wt, ".env", "X=1\n");
    git(wt, "add", "-f", ".env");
    commit(wt, {});
    const item = find(await plan(), folder);
    expect(item.action).toBe("keep");
    expect(item.reason).toContain("secret file");
  });

  it("makes an unpushed item wait when five sweep PRs are open", async () => {
    const { folder } = unpushed();
    const open = [1, 2, 3, 4, 5].map((n) => pr(n, base, `agentbus/x-${n}`));
    const result = await plan(30, fakeGh(open));
    expect(find(result, folder).action).toBe("wait");
    expect(result.totals.wait).toBe(1);
  });

  it("keeps an item when the live default branch was not fetched", async () => {
    const { folder } = unpushed();
    moveRemoteDefault();
    const item = find(await plan(), folder);
    expect(item.action).toBe("keep");
    expect(item.reason).toContain("fetch");
  });

  it("asks for a fetch when a PR head is not in the clone", async () => {
    const { folder } = unpushed();
    const item = find(await plan(30, fakeGh([pr(1, "f".repeat(40))])), folder);
    expect(item.action).toBe("keep");
    expect(item.reason).toContain("fetch");
    expect(item.reason).not.toContain("could not be listed");
  });

  it("keeps everything of a repo with no origin remote", async () => {
    const { folder } = done();
    git(repo, "remote", "remove", "origin");
    const result = await plan();
    expect(find(result, folder).action).toBe("keep");
    expect(find(result, folder).reason).toMatch(/origin|remote/i);
    expect(result.repos[0]?.error).toEqual(expect.any(String));
  });

  it("when gh fails, removes a merged item and keeps an unpushed one", async () => {
    const merged = done();
    const work = unpushed();
    const result = await plan(30, fakeGh(new Error("gh: not logged in")));
    expect(find(result, merged.folder).action).toBe("remove");
    expect(find(result, work.folder).action).toBe("keep");
  });

  it("only reports a static agent's own worktree", async () => {
    const path = ensureWorktree("dev", repo, trees);
    expect(find(await plan(), "dev")).toMatchObject({
      kind: "static",
      path,
      action: "keep",
    });
  });

  it("counts eval trial worktrees without listing them", async () => {
    const trial = join(root, "evals", "workspaces", "r1", "c-1");
    git(repo, "worktree", "add", "-q", "--detach", trial);
    done();
    const result = await plan();
    expect(result.repos[0]?.evalTrials).toBe(1);
    expect(result.items.map((i) => i.folder)).not.toContain("c-1");
  });

  it("changes no ref and no folder, and does not fetch", async () => {
    done();
    unpushed();
    git(repo, "branch", `agent/res@task@${newTask()}`, "main");
    const moved = moveRemoteDefault();
    const state = () => ({
      repo: git(repo, "for-each-ref"),
      origin: git(origin, "for-each-ref"),
      folders: readdirSync(trees).sort(),
    });
    const before = state();
    await plan();
    expect(state()).toEqual(before);
    expect(() => git(repo, "cat-file", "-e", moved)).toThrow();
  });
});
