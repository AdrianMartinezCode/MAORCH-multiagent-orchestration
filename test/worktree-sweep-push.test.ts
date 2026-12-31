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
import { fsDefinitions } from "../src/adapters/out/definitions/definitions.ts";
import {
  applySweep,
  type SweepEntry,
} from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-facts.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteStore } from "../src/adapters/out/sqlite/sqlite-store.ts";
import { sameRepo } from "../src/core/domain/worktree-sweep.ts";

// The pushes and pull requests of the worktree and branch sweep
// (docs/plan/worktree-sweep/spec.md).

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let origin: string;
let repo: string;
let agents: string;
let trees: string;
let base: string;
let store: SqliteStore;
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
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-push-")));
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
  base = commit(
    repo,
    { "a.txt": "hello\n", ".gitignore": ".env\nnode_modules/\n" },
    "init",
  );
  git(repo, "push", "-q", "origin", "main");
  agent("res", "kind: instantiated\n");
  agent("dev");
  store = new SqliteStore(join(root, "agents.db"));
});
afterEach(() => {
  process.env.PATH = oldPath;
  const called = existsSync(marker);
  store.close();
  rmSync(root, { recursive: true, force: true });
  expect(called).toBe(false);
});

function pr(number: number, head: string, headRefName: string) {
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

/** A `gh` with these pull requests; `pr create` adds to them. */
function fakeGh(prs: object[] = []) {
  const created: string[][] = [];
  const gh: Gh = async (args) => {
    if (args[0] === "repo") return JSON.stringify({ isPrivate: true });
    if (args[1] !== "create") return JSON.stringify(prs);
    created.push([...args]);
    const head = args[args.indexOf("--head") + 1] ?? "";
    const number = prs.length + 1;
    prs.push(pr(number, git(origin, "rev-parse", `refs/heads/${head}`), head));
    return `https://example.invalid/pull/${number}\n`;
  };
  return { gh, created };
}

const flag = (args: string[] | undefined, name: string) =>
  args?.[args.indexOf(name) + 1];

const now = () => Date.now() + 30 * DAY;

const plan = (gh: Gh) =>
  planSweep({
    store,
    definitions: fsDefinitions(agents),
    worktreesDir: trees,
    gh,
    fetch: true,
    now,
  });

const apply = (planned: Awaited<ReturnType<typeof plan>>, gh: Gh) =>
  applySweep(
    {
      store,
      gh,
      filesDir: join(root, "files"),
      reportPath: join(root, "sweeps.jsonl"),
      now,
    },
    planned,
  );

const sweep = async (gh: Gh) => apply(await plan(gh), gh);

/** A completed task with one unpushed commit in its worktree. */
function unpushed() {
  const id = store.tasks.create({
    agent: "res",
    requestedBy: "human",
    input: "do it",
    workspace: repo,
  }).id;
  store.tasks.setState(id, "working");
  store.tasks.setState(id, "completed");
  const wt = ensureWorktree("res", repo, trees, `task:${id}`);
  const sha = commit(wt, { [`${id}.txt`]: "work\n" });
  const folder = `res@task@${id}`;
  const target = `agentbus/${id}-${sha.slice(0, 7)}`;
  return { id, wt, sha, folder, target, branch: `agent/${folder}` };
}

type Item = ReturnType<typeof unpushed>;

const originHeads = () =>
  git(origin, "for-each-ref", "--format=%(refname:short)", "refs/heads").split(
    "\n",
  );

const hasBranch = (name: string) => git(repo, "branch", "--list", name) !== "";

function entryOf(entries: SweepEntry[], folder: string): SweepEntry {
  const entry = entries.find((e) => e.folder === folder);
  if (!entry) throw new Error(`no entry ${folder}`);
  return entry;
}

function expectIntact(item: Item) {
  expect(git(item.wt, "rev-parse", "HEAD")).toBe(item.sha);
  expect(hasBranch(item.branch)).toBe(true);
}

/** Five or fewer open sweep PRs, their heads on the remote. */
function openSweepPrs(count: number) {
  return ["a", "b", "c", "d", "e"].slice(0, count).map((name, i) => {
    git(repo, "push", "-q", "origin", `${base}:refs/heads/agentbus/${name}`);
    return pr(i + 1, base, `agentbus/${name}`);
  });
}

describe("sameRepo", () => {
  const scp = "git@host.example:o/r.git";

  it("is true for the scp, ssh and https forms of one repository", () => {
    expect(sameRepo(scp, "ssh://git@host.example/o/r")).toBe(true);
    expect(sameRepo(scp, "https://host.example/o/r")).toBe(true);
  });

  it("is false for another owner or name, or two different local paths", () => {
    expect(sameRepo(scp, "https://host.example/p/r")).toBe(false);
    expect(sameRepo(scp, "https://host.example/o/s")).toBe(false);
    expect(sameRepo("/x/r", "/x/r.git")).toBe(false);
  });
});

describe("applySweep push and pull request", () => {
  it("pushes an unpushed commit and opens a draft PR, then removes in the next sweep", async () => {
    const item = unpushed();
    const { gh, created } = fakeGh();
    const first = entryOf((await sweep(gh)).entries, item.folder);
    expect(git(origin, "rev-parse", item.target)).toBe(item.sha);
    expect(created).toHaveLength(1);
    expect(created[0]).toContain("--draft");
    expect(flag(created[0], "--head")).toBe(item.target);
    expect(flag(created[0], "--base")).toBe("main");
    expect(flag(created[0], "--repo")).toBe(origin);
    expect(first).toMatchObject({
      action: "pr-opened",
      sha: item.sha,
      pushed: item.target,
    });
    expect(first.pr).toContain("https://example.invalid/pull/1");
    expectIntact(item);

    const second = entryOf((await sweep(gh)).entries, item.folder);
    expect(second.action).toBe("removed");
    expect(existsSync(item.wt)).toBe(false);
    expect(hasBranch(item.branch)).toBe(false);
    expect(created).toHaveLength(1);
  });

  it("pushes its own branch for a commit that is the tip of a branch without PR", async () => {
    const item = unpushed();
    git(item.wt, "push", "-q", "origin", "HEAD:refs/heads/feature-x");
    const { gh, created } = fakeGh();
    const { entries } = await sweep(gh);
    expect(entryOf(entries, item.folder).action).toBe("pr-opened");
    expect(git(origin, "rev-parse", item.target)).toBe(item.sha);
    expect(flag(created[0], "--head")).toBe(item.target);
    expectIntact(item);
  });

  it("pushes nothing when a message was queued after the plan", async () => {
    const item = unpushed();
    const { gh, created } = fakeGh();
    const planned = await plan(gh);
    store.enqueue({
      thread: `task:${item.id}`,
      from: "human",
      to: "res",
      kind: "tell",
      body: "q",
      hops: 0,
    });
    const { entries } = await apply(planned, gh);
    expect(entryOf(entries, item.folder).action).toBe("kept");
    expect(originHeads()).toEqual(["main"]);
    expect(created).toEqual([]);
  });

  it("keeps an item whose push the remote rejects", async () => {
    const item = unpushed();
    const hook = join(origin, "hooks", "pre-receive");
    write(origin, "hooks/pre-receive", "#!/bin/sh\nexit 1\n");
    chmodSync(hook, 0o755);
    const { gh, created } = fakeGh();
    const entry = entryOf((await sweep(gh)).entries, item.folder);
    expect(entry.action).toBe("kept");
    expect(entry.reason).not.toBe("");
    expectIntact(item);
    expect(created).toEqual([]);
  });

  it("keeps an item and pushes nothing when origin pushes to another repository", async () => {
    const other = join(root, "other.git");
    git(root, "init", "-q", "--bare", "-b", "main", other);
    git(repo, "config", "remote.origin.pushurl", other);
    const item = unpushed();
    const { gh, created } = fakeGh();
    const { entries } = await sweep(gh);
    expect(git(other, "for-each-ref")).toBe("");
    expect(created).toEqual([]);
    expect(entryOf(entries, item.folder).action).toBe("kept");
    expectIntact(item);
  });

  it("keeps an item whose origin remote was removed after the plan", async () => {
    const item = unpushed();
    const { gh, created } = fakeGh();
    const planned = await plan(gh);
    git(repo, "remote", "remove", "origin");
    const { entries } = await apply(planned, gh);
    expect(entryOf(entries, item.folder).action).toBe("kept");
    expectIntact(item);
    expect(created).toEqual([]);
  });

  it("pushes nothing when pull requests cannot be listed at apply", async () => {
    const item = unpushed();
    const { gh, created } = fakeGh();
    const planned = await plan(gh);
    const broken: Gh = async (args, cwd) => {
      if (args[0] === "pr" && args[1] === "list") throw new Error("gh: down");
      return gh(args, cwd);
    };
    const { entries } = await apply(planned, broken);
    expect(entryOf(entries, item.folder).action).toBe("kept");
    expect(originHeads()).toEqual(["main"]);
    expect(created).toEqual([]);
  });

  it("makes an item wait while five sweep PRs are open", async () => {
    const item = unpushed();
    const { gh, created } = fakeGh(openSweepPrs(5));
    const { entries } = await sweep(gh);
    expect(entryOf(entries, item.folder).action).toBe("waiting");
    expect(originHeads()).not.toContain(item.target);
    expect(created).toEqual([]);
  });

  it("opens only the fifth sweep PR of two unpushed items", async () => {
    const items = [unpushed(), unpushed()];
    const { gh, created } = fakeGh(openSweepPrs(4));
    const { entries } = await sweep(gh);
    expect(items.map((i) => entryOf(entries, i.folder).action).sort()).toEqual([
      "pr-opened",
      "waiting",
    ]);
    expect(created).toHaveLength(1);
  });

  it("makes an item wait when five sweep PRs opened after the plan", async () => {
    const item = unpushed();
    const planned = await plan(fakeGh().gh);
    const { gh, created } = fakeGh(openSweepPrs(5));
    const { entries } = await apply(planned, gh);
    expect(entryOf(entries, item.folder).action).toBe("waiting");
    expect(originHeads()).not.toContain(item.target);
    expect(created).toEqual([]);
  });
});
