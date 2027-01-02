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
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { NewTask } from "../src/core/task/domain/model/task.ts";
import { sameRepo } from "../src/core/worktree/domain/model/push-scan.ts";
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";
import { fsProject } from "./support/agents.ts";
import { enqueue } from "./support/messages.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// The pushes and pull requests of the worktree and branch sweep
// (docs/plan/worktree-sweep/spec.md).

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let origin: string;
let repo: string;
let agents: string;
let trees: string;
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
  store = new SqliteDatabase(join(root, "agents.db"));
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
function fakeGh(prs: object[] = [], isPrivate = true) {
  const created: string[][] = [];
  const gh: Gh = async (args) => {
    if (args[0] === "repo") return JSON.stringify({ isPrivate });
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
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    gh,
    fetch: true,
    now,
    readProcesses: noProcesses,
  });

const apply = (planned: Awaited<ReturnType<typeof plan>>, gh: Gh) =>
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

const sweep = async (gh: Gh) => apply(await plan(gh), gh);

function complete(id: string) {
  moveTask(store.tasks, id, "working");
  moveTask(store.tasks, id, "completed");
}

/** A completed task with one unpushed commit in its worktree. */
function unpushed(task: Partial<NewTask> = {}) {
  const id = seedTask(store.tasks, {
    agent: "res",
    requestedBy: "human",
    input: "do it",
    workspace: repo,
    ...task,
  }).id;
  complete(id);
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

function expectIntact(item: Pick<Item, "wt" | "sha" | "branch">) {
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

const publicGh = () => fakeGh([], false);

/** A worktree item whose task is a child of a bug hunt team's task. */
function huntChild() {
  const lead = seedTask(store.tasks, {
    agent: "bughunt-lead",
    team: "bughunt",
    requestedBy: "human",
    input: "hunt",
  }).id;
  complete(lead);
  return unpushed({ parentTaskId: lead, requestedBy: "agent:bughunt-lead" });
}

/** On a public repository the item is planned as kept and nothing leaves. */
async function expectHuntKept(item: Pick<Item, "wt" | "sha" | "branch">) {
  const { gh, created } = publicGh();
  const planned = await plan(gh);
  const folder = basename(item.wt);
  expect(planned.items.find((i) => i.folder === folder)).toMatchObject({
    action: "keep",
    reason: expect.stringMatching(/bug hunt/i),
  });
  const before = originHeads();
  await apply(planned, gh);
  expect(originHeads()).toEqual(before);
  expect(created).toEqual([]);
  expectIntact(item);
}

describe("a bug hunt on a public repository", () => {
  it("keeps the commits of a task under a bug hunt team's task", async () => {
    await expectHuntKept(huntChild());
  });

  it("keeps the commits of a second opinion on bug reports", async () => {
    await expectHuntKept(
      unpushed({
        requestedBy: "external:desktop",
        input:
          "# Second opinion on 8 bug reports: reproduce or refute, do NOT fix\n",
      }),
    );
  });

  it("keeps the commits of a task that reads a bughunt file", async () => {
    await expectHuntKept(
      unpushed({
        requestedBy: "external:desktop",
        input: "Read `/x/data/bughunt/C.md` and add tests",
      }),
    );
  });

  it.each(["bughunt-lead", "bug-crawler"])(
    "keeps the commits of a task that %s asked for from a chat thread",
    async (requestedBy) => {
      await expectHuntKept(
        unpushed({
          requestedBy,
          input:
            "Prove these findings with a failing test each and commit them.",
        }),
      );
    },
  );

  it("keeps the commits of a task of the bug-hunt workflow", async () => {
    await expectHuntKept(
      unpushed({
        requestedBy: "human",
        input: "Workflow: bug-hunt, file: fix.md\nProve these findings.",
      }),
    );
  });

  it("keeps a branch that was fast-forwarded from a bug hunt's branch", async () => {
    const hunt = huntChild();
    const item = unpushed();
    // Start again from the hunt's commit, then add a commit of its own.
    git(item.wt, "reset", "-q", "--hard", base);
    git(item.wt, "merge", "-q", "--ff-only", hunt.branch);
    const sha = commit(item.wt, { "own.txt": "work\n" });

    await expectHuntKept({ ...item, sha });
    expectIntact(hunt);
  });

  it("opens no PR for a bug hunt commit already on a remote branch", async () => {
    const item = huntChild();
    git(item.wt, "push", "-q", "origin", "HEAD:refs/heads/feature-x");
    await expectHuntKept(item);
  });

  it("keeps a worktree whose task the store does not know", async () => {
    const wt = ensureWorktree("res", repo, trees, "task:t_nothere");
    const sha = commit(wt, { "unknown.txt": "work\n" });
    await expectHuntKept({ wt, sha, branch: "agent/res@task@t_nothere" });
  });

  it("opens the PR of a bug hunt on a private repository", async () => {
    const item = huntChild();
    const { gh, created } = fakeGh();
    const planned = await plan(gh);
    expect(planned.items.find((i) => i.folder === item.folder)?.action).toBe(
      "push-pr",
    );
    const { entries } = await apply(planned, gh);
    expect(entryOf(entries, item.folder).action).toBe("pr-opened");
    expect(git(origin, "rev-parse", item.target)).toBe(item.sha);
    expect(created).toHaveLength(1);
  });

  it("opens the PR of an ordinary task on a public repository", async () => {
    const item = unpushed();
    const { gh, created } = publicGh();
    const planned = await plan(gh);
    expect(planned.items.find((i) => i.folder === item.folder)?.action).toBe(
      "push-pr",
    );
    const { entries } = await apply(planned, gh);
    expect(entryOf(entries, item.folder).action).toBe("pr-opened");
    expect(git(origin, "rev-parse", item.target)).toBe(item.sha);
    expect(created).toHaveLength(1);
  });

  it("pushes nothing when the repository turned public after the plan", async () => {
    const item = huntChild();
    const planned = await plan(fakeGh().gh);
    const { gh, created } = publicGh();
    const { entries } = await apply(planned, gh);
    expect(originHeads()).toEqual(["main"]);
    expect(created).toEqual([]);
    expect(entryOf(entries, item.folder).action).toBe("kept");
    expectIntact(item);
  });
});

describe("another repository's name in the thread", () => {
  /** Makes `zebraproj` a repository the store knows. */
  function knownOther() {
    const other = join(root, "zebraproj");
    git(root, "init", "-q", "-b", "main", other);
    complete(
      seedTask(store.tasks, {
        agent: "res",
        requestedBy: "human",
        input: "do it",
        workspace: other,
      }).id,
    );
  }

  /** A finished chat thread named after another known repository. */
  function namedThread() {
    knownOther();
    enqueue(store, {
      thread: "zebraproj-notes",
      from: "human",
      to: "res",
      kind: "tell",
      body: "take notes",
      hops: 0,
    });
    store.complete(store.claimNext()?.id ?? "");
    const wt = ensureWorktree("res", repo, trees, "zebraproj-notes");
    const sha = commit(wt, { "notes.txt": "work\n" });
    const branch = git(wt, "branch", "--show-current");
    return { wt, sha, branch, folder: basename(wt) };
  }

  it("is not pushed to a public repository", async () => {
    const item = namedThread();
    const { gh, created } = publicGh();
    const planned = await plan(gh);
    expect(planned.items.find((i) => i.folder === item.folder)).toMatchObject({
      action: "keep",
      held: null,
    });
    await apply(planned, gh);
    expect(originHeads()).toEqual(["main"]);
    expect(created).toEqual([]);
    expectIntact(item);
  });

  it("gets no PR for a commit already on a remote branch", async () => {
    const item = namedThread();
    git(item.wt, "push", "-q", "origin", "HEAD:refs/heads/feature-x");
    const { gh, created } = publicGh();
    const planned = await plan(gh);
    expect(planned.items.find((i) => i.folder === item.folder)?.action).toBe(
      "keep",
    );
    await apply(planned, gh);
    expect(originHeads()).toEqual(["feature-x", "main"]);
    expect(created).toEqual([]);
    expectIntact(item);
  });

  /** The name is already a word on the target's live default branch. */
  function publishName() {
    commit(repo, { "docs.txt": "about zebraproj\n" });
    git(repo, "push", "-q", "origin", "main");
  }

  it("is pushed when the default branch already holds the name", async () => {
    publishName();
    const item = namedThread();
    const { gh, created } = publicGh();
    const planned = await plan(gh);
    expect(planned.items.find((i) => i.folder === item.folder)?.action).toBe(
      "push-pr",
    );
    const { entries } = await apply(planned, gh);
    expect(entryOf(entries, item.folder).action).toBe("pr-opened");
    expect(
      git(
        origin,
        "rev-parse",
        `agentbus/zebraproj-notes-${item.sha.slice(0, 7)}`,
      ),
    ).toBe(item.sha);
    expect(created).toHaveLength(1);
  });

  it("gets a PR for a remote branch when the default branch holds the name", async () => {
    publishName();
    const item = namedThread();
    git(item.wt, "push", "-q", "origin", "HEAD:refs/heads/feature-x");
    const { gh, created } = publicGh();
    await sweep(gh);
    expect(created).toHaveLength(1);
    expectIntact(item);
  });

  /** A task whose commit message holds the other repository's name. */
  function namingCommit(files: Record<string, string> = {}) {
    knownOther();
    const item = unpushed();
    const sha = commit(item.wt, files, "copy from zebraproj");
    return { ...item, sha, target: `agentbus/${item.id}-${sha.slice(0, 7)}` };
  }

  async function expectNameKept(item: ReturnType<typeof namingCommit>) {
    const { gh, created } = publicGh();
    const { entries } = await sweep(gh);
    expect(entryOf(entries, item.folder).action).toBe("kept");
    expect(originHeads()).toEqual(["main"]);
    expect(created).toEqual([]);
    expectIntact(item);
  }

  it("pushes a message with the name when the default branch holds it", async () => {
    publishName();
    const item = namingCommit();
    const { gh, created } = publicGh();
    const { entries } = await sweep(gh);
    expect(entryOf(entries, item.folder).action).toBe("pr-opened");
    expect(git(origin, "rev-parse", item.target)).toBe(item.sha);
    expect(created).toHaveLength(1);
  });

  it("keeps a message with the name that only the local default branch holds", async () => {
    const item = namingCommit();
    // Committed after the worktree was made, and never pushed.
    commit(repo, { "docs.txt": "about zebraproj\n" });
    await expectNameKept(item);
  });

  it("keeps a message with the name that only the outgoing commit holds", async () => {
    await expectNameKept(namingCommit({ "docs.txt": "about zebraproj\n" }));
  });
});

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
    enqueue(store, {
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

describe("the pre-push hook", () => {
  const REFUSE = 'echo "no push today" >&2\nexit 1';

  /** An executable shell script, in one of this file's throwaway repositories. */
  function hook(cwd: string, path: string, script: string) {
    write(cwd, path, `#!/bin/sh\n${script}\n`);
    chmodSync(join(cwd, path), 0o755);
  }

  /** The file a passing hook writes to. */
  const hookLog = () => join(root, "hook-ran");

  const hookRanIn = () =>
    existsSync(hookLog()) ? readFileSync(hookLog(), "utf8").trim() : null;

  async function expectNothingPublished(item: Item, reason: RegExp) {
    const before = originHeads();
    const { gh, created } = fakeGh();
    const entry = entryOf((await sweep(gh)).entries, item.folder);
    expect(originHeads()).toEqual(before);
    expect(created).toEqual([]);
    expect(entry.action).toBe("kept");
    expect(entry.reason).toMatch(reason);
    expectIntact(item);
  }

  async function expectPublished(item: Item) {
    const { gh, created } = fakeGh();
    const entry = entryOf((await sweep(gh)).entries, item.folder);
    expect(entry.action, entry.reason).toBe("pr-opened");
    expect(git(origin, "rev-parse", item.target)).toBe(item.sha);
    expect(created).toHaveLength(1);
  }

  it("keeps an item that a hook of a relative core.hooksPath refuses", async () => {
    const item = unpushed();
    git(repo, "config", "core.hooksPath", ".husky/_");
    hook(repo, ".husky/_/pre-push", REFUSE);
    await expectNothingPublished(item, /no push today/);
  });

  it("runs a hook of a relative core.hooksPath in the main checkout", async () => {
    const item = unpushed();
    git(repo, "config", "core.hooksPath", ".husky/_");
    hook(repo, ".husky/_/pre-push", `pwd >> "${hookLog()}"`);
    await expectPublished(item);
    expect(hookRanIn()).toBe(repo);
  });

  it("runs the default hook in the main checkout", async () => {
    const item = unpushed();
    hook(
      repo,
      ".git/hooks/pre-push",
      `git rev-parse --show-toplevel >> "${hookLog()}" || exit 1`,
    );
    await expectPublished(item);
    expect(hookRanIn()).toBe(repo);
  });

  it("keeps an item when the hooks folder is missing in the main checkout", async () => {
    const item = unpushed();
    git(repo, "config", "core.hooksPath", ".husky/_");
    await expectNothingPublished(item, /hooks folder .* is missing/);
  });

  it("keeps an item when only its worktree has a pre-push hook", async () => {
    const first = unpushed();
    hook(first.wt, ".githooks/pre-push", REFUSE);
    const sha = commit(first.wt, {});
    const target = `agentbus/${first.id}-${sha.slice(0, 7)}`;
    git(repo, "config", "core.hooksPath", ".githooks");
    hook(repo, ".githooks/pre-commit", "exit 0");
    await expectNothingPublished(
      { ...first, sha, target },
      /only the item's worktree has a pre-push hook/,
    );
  });

  it("keeps an item of a bare repository with a relative hooks path", async () => {
    const item = unpushed();
    git(repo, "config", "core.bare", "true");
    git(repo, "config", "core.hooksPath", ".husky/_");
    hook(repo, ".husky/_/pre-push", REFUSE);
    await expectNothingPublished(item, /hooks folder .* is missing/);
  });

  it("publishes an item of a bare repository without hooks", async () => {
    const item = unpushed();
    git(repo, "config", "core.bare", "true");
    await expectPublished(item);
  });
});
