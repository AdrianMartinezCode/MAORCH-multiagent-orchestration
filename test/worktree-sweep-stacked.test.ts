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
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { SweepPlan } from "../src/core/worktree/domain/model/sweep-plan.ts";
import { fsProject } from "./support/agents.ts";
import { enqueue } from "./support/messages.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// An item built on the commits of a held one: a push of it would publish them
// too (docs/plan/worktree-sweep/spec.md, "Holds").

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

function write(cwd: string, path: string, text: string) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), text);
}

/** Commits a new file of that name and returns the sha. */
function commit(cwd: string, name: string): string {
  write(cwd, `${name}.txt`, `${name}\n`);
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", name);
  return git(cwd, "rev-parse", "HEAD");
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-stacked-")));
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
  git(repo, "config", "user.name", "t");
  git(repo, "config", "user.email", "t@t");
  git(repo, "config", "commit.gpgsign", "false");
  git(repo, "checkout", "-q", "-b", "main");
  commit(repo, "init");
  git(repo, "push", "-q", "origin", "main");
  write(
    agents,
    join("res", "agent.md"),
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

const flag = (args: readonly string[], name: string) =>
  args[args.indexOf(name) + 1] ?? "";

/** A private repo on a `gh` with `others` sweep pull requests open already. */
function fakeGh(others = 0): Gh {
  const pr = (number: number, headRefOid: string, headRefName: string) => ({
    number,
    state: "OPEN",
    headRefOid,
    headRefName,
    baseRefName: "main",
    mergeCommit: null,
    mergedAt: null,
  });
  const prs = Array.from({ length: others }, (_, i) =>
    pr(i + 1, git(origin, "rev-parse", "main"), `agentbus/other-${i}`),
  );
  return async (args) => {
    if (args[0] === "repo") return JSON.stringify({ isPrivate: true });
    if (args[1] !== "create") return JSON.stringify(prs);
    const head = flag(args, "--head");
    const sha = git(origin, "rev-parse", `refs/heads/${head}`);
    prs.push(pr(prs.length + 1, sha, head));
    return `https://example.invalid/pull/${prs.length}\n`;
  };
}

const now = () => Date.now() + 30 * DAY;

type Item = { id: string; wt: string; folder: string };

/** Completed tasks of their own trees, in the order the sweep takes them. */
function items(count: number): Item[] {
  return Array.from({ length: count }, () => {
    const { id } = seedTask(store.tasks, {
      agent: "res",
      requestedBy: "human",
      input: "do it",
      workspace: repo,
    });
    moveTask(store.tasks, id, "working");
    moveTask(store.tasks, id, "completed");
    const wt = ensureWorktree("res", repo, trees, `task:${id}`);
    return { id, wt, folder: `res@task@${id}` };
  }).sort((a, b) => a.folder.localeCompare(b.folder));
}

/** X with a commit, and Y, of another task tree, with its own on top of it. */
function stacked() {
  const [y, x] = items(2) as [Item, Item];
  const below = commit(x.wt, "x");
  git(y.wt, "reset", "-q", "--hard", below);
  return { x, y, below, top: commit(y.wt, "y") };
}

/** A message waits in the item's thread. */
const hold = (item: Item) =>
  enqueue(store, {
    thread: `task:${item.id}`,
    from: "human",
    to: "res",
    kind: "tell",
    body: "q",
    hops: 0,
  });

/** The one waiting message is done. */
function endHold() {
  const claimed = store.claimNext();
  if (!claimed) throw new Error("no message waits");
  store.complete(claimed.id);
}

const plan = (gh: Gh) =>
  planSweep({
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    gh,
    fetch: true,
    now,
    readProcesses: noProcesses,
  });

const apply = (planned: SweepPlan, gh: Gh) =>
  applySweep(
    {
      ...sweepPorts(store),
      gh,
      filesDir: join(root, "files"),
      report: new FsSweepReportRepository(root),
      now,
      readProcesses: noProcesses,
    },
    planned,
  );

const of = <T extends { folder: string }>(
  list: readonly T[],
  item: Item,
): T => {
  const found = list.find((i) => i.folder === item.folder);
  if (!found) throw new Error(`no ${item.folder}`);
  return found;
};

/** The commits on the remote that its default branch lacks. */
const published = () =>
  git(origin, "rev-list", "--all", "^main").split("\n").filter(Boolean);

describe("an item built on a held item's commits", () => {
  it("waits, names the held item and publishes nothing", async () => {
    const { x, y, below } = stacked();
    hold(x);
    const gh = fakeGh();

    const planned = await plan(gh);
    await apply(planned, gh);

    expect({
      plan: of(planned.items, y).action,
      published: published(),
    }).toEqual({ plan: "wait", published: [] });
    const { reason } = of(planned.items, y);
    expect(reason).toContain(below.slice(0, 7));
    expect(reason).toContain(x.folder);
    expect(reason).toContain("a message in its thread is queued");
  });

  it("goes at the next sweep once the hold ended", async () => {
    const { x, y, below, top } = stacked();
    hold(x);
    const gh = fakeGh();
    await apply(await plan(gh), gh);
    expect(published()).toEqual([]);

    endHold();
    const { entries } = await apply(await plan(gh), gh);

    expect(of(entries, y).action).toBe("pr-opened");
    expect(of(entries, x).action).toBe("waiting");
    expect(published().sort()).toEqual([below, top].sort());
  });

  it("waits when the held item went on after it was built on", async () => {
    const { x, y } = stacked();
    commit(x.wt, "x2");
    hold(x);
    const gh = fakeGh();

    const planned = await plan(gh);
    await apply(planned, gh);

    expect(of(planned.items, y).action).toBe("wait");
    expect(published()).toEqual([]);
  });

  it("does not wait for a held commit on the default branch", async () => {
    const { x, y, top } = stacked();
    git(x.wt, "push", "-q", "origin", "HEAD:refs/heads/main");
    hold(x);
    const gh = fakeGh();

    const { entries } = await apply(await plan(gh), gh);

    expect(of(entries, y).action).toBe("pr-opened");
    expect(published()).toEqual([top]);
  });

  it("does not wait for a held commit on another remote branch", async () => {
    const { x, y, below, top } = stacked();
    git(x.wt, "push", "-q", "origin", "HEAD:refs/heads/feature-x");
    hold(x);
    const gh = fakeGh();

    const { entries } = await apply(await plan(gh), gh);

    expect(of(entries, y).action).toBe("pr-opened");
    expect(published().sort()).toEqual([below, top].sort());
  });

  it("waits when the hold starts between the plan and the push", async () => {
    const { x, y } = stacked();
    const gh = fakeGh();
    const planned = await plan(gh);
    expect(of(planned.items, y).action).toBe("push-pr");

    hold(x);
    const { entries } = await apply(planned, gh);

    expect(published()).toEqual([]);
    const entry = of(entries, y);
    expect(entry.action).toBe("waiting");
    expect(entry.reason).toContain(x.folder);
    // It was not tried, so it loses no turn for a slot.
    expect(entry.noPr).toBeUndefined();
  });

  it("takes no pull request slot while it waits", async () => {
    // Y comes first in folder order, so it would take the last slot.
    const [y, x, free] = items(3) as [Item, Item, Item];
    git(y.wt, "reset", "-q", "--hard", commit(x.wt, "x"));
    commit(y.wt, "y");
    commit(free.wt, "free");
    hold(x);

    const planned = await plan(fakeGh(4));

    expect([y, free].map((i) => of(planned.items, i).action)).toEqual([
      "wait",
      "push-pr",
    ]);
  });
});

// What the workspace's local branches already reach is inherited, not the held
// item's own, so it makes nothing wait.
describe("an item built on the commits a held item inherited", () => {
  /** An unpushed commit on the workspace's `main`, where both worktrees start. */
  function inherited() {
    const base = commit(repo, "h");
    const [y, x] = items(2) as [Item, Item];
    return { x, y, base };
  }

  it("goes when the held item sits at the unpushed commit both started at", async () => {
    const { x, y, base } = inherited();
    const top = commit(y.wt, "y");
    hold(x);
    const gh = fakeGh();

    const planned = await plan(gh);
    expect(of(planned.items, y).action).toBe("push-pr");
    const { entries } = await apply(planned, gh);

    expect(of(entries, y).action).toBe("pr-opened");
    expect(published().sort()).toEqual([base, top].sort());
  });

  it("goes without the held item's own commit on the same unpushed base", async () => {
    const { x, y, base } = inherited();
    commit(x.wt, "x");
    const top = commit(y.wt, "y");
    hold(x);
    const gh = fakeGh();

    const planned = await plan(gh);
    expect(of(planned.items, y).action).toBe("push-pr");
    const { entries } = await apply(planned, gh);

    expect(of(entries, y).action).toBe("pr-opened");
    expect(published().sort()).toEqual([base, top].sort());
  });

  it("waits for the held item's own commit above the unpushed base", async () => {
    const { x, y } = inherited();
    const below = commit(x.wt, "x");
    git(y.wt, "reset", "-q", "--hard", below);
    commit(y.wt, "y");
    hold(x);
    const gh = fakeGh();

    const planned = await plan(gh);
    await apply(planned, gh);

    expect(of(planned.items, y).action).toBe("wait");
    expect(of(planned.items, y).reason).toContain(below.slice(0, 7));
    expect(published()).toEqual([]);
  });

  it("waits when the held commit arrived through a merge", async () => {
    const [y, x] = items(2) as [Item, Item];
    const held = commit(x.wt, "x");
    commit(y.wt, "y");
    git(y.wt, "merge", "-q", "--no-edit", held);
    hold(x);
    const gh = fakeGh();

    const planned = await plan(gh);
    await apply(planned, gh);

    expect(of(planned.items, y).action).toBe("wait");
    expect(published()).toEqual([]);
  });

  it("waits when the hold starts after the plan and the held item moved on", async () => {
    const { x, y } = stacked();
    const gh = fakeGh();
    const planned = await plan(gh);
    expect(of(planned.items, y).action).toBe("push-pr");

    commit(x.wt, "x2");
    hold(x);
    const { entries } = await apply(planned, gh);

    const entry = of(entries, y);
    expect(entry.action).toBe("waiting");
    expect(entry.reason).toContain(x.folder);
    expect(published()).toEqual([]);
  });
});

// A branch checked out in an item's worktree is the item's, not the
// workspace's own.
describe("an item built on a branch a held item's agent made", () => {
  /** X commits on a branch of its own naming, and Y builds on that commit. */
  function switched() {
    const [y, x] = items(2) as [Item, Item];
    git(x.wt, "switch", "-q", "-c", "fix-login");
    const below = commit(x.wt, "x");
    git(y.wt, "reset", "-q", "--hard", below);
    commit(y.wt, "y");
    return { x, y, below };
  }

  it("waits for the held commit on the branch its agent switched to", async () => {
    const { x, y, below } = switched();
    hold(x);

    const planned = await plan(fakeGh());

    expect(of(planned.items, y).action).toBe("wait");
    const { reason } = of(planned.items, y);
    expect(reason).toContain(below.slice(0, 7));
    expect(reason).toContain(x.folder);
  });

  it("waits when the hold on the switched item starts after the plan", async () => {
    const { x, y } = switched();
    const gh = fakeGh();
    const planned = await plan(gh);
    expect(of(planned.items, y).action).toBe("push-pr");

    hold(x);
    const { entries } = await apply(planned, gh);

    const entry = of(entries, y);
    expect(entry.action).toBe("waiting");
    expect(entry.reason).toContain(x.folder);
    expect(published()).toEqual([]);
  });

  it("waits when the held item switched branch after the plan", async () => {
    const { x, y } = stacked();
    const gh = fakeGh();
    const planned = await plan(gh);
    expect(of(planned.items, y).action).toBe("push-pr");

    git(x.wt, "switch", "-q", "-c", "fix-login");
    hold(x);
    const { entries } = await apply(planned, gh);

    expect(of(entries, y).action).toBe("waiting");
    expect(published()).toEqual([]);
  });

  it("does not wait for a held commit merged into a human's branch", async () => {
    const { x, y, below, top } = stacked();
    const human = join(root, "human");
    git(repo, "worktree", "add", "-q", "-b", "claude/topic", human, "main");
    git(human, "merge", "-q", "--no-edit", below);
    hold(x);
    const gh = fakeGh();

    const planned = await plan(gh);
    expect(of(planned.items, y).action).toBe("push-pr");
    const { entries } = await apply(planned, gh);

    expect(of(entries, y).action).toBe("pr-opened");
    expect(published().sort()).toEqual([below, top].sort());
  });
});
