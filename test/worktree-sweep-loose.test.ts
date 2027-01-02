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
import { FsAgentRepository } from "../src/adapters/out/definitions/fs-agent.repository.ts";
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { fsProject, type TestProject } from "./support/agents.ts";
import { enqueue } from "./support/messages.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// Local `agent/` branches without the `<agent>@<thread>` form. One named
// `agent/<agent>-...` or `agent/<agent>/...` is swept; `agent/<agent>` is the
// agent's own reused branch, and any other name is left alone.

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
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-loose-")));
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
  base = commit(repo, { "a.txt": "hello\n" }, "init");
  git(repo, "push", "-q", "origin", "main");
  agent("res", "kind: instantiated\n");
  agent("builder", "kind: instantiated\n");
  agent("coder");
  store = new SqliteDatabase(join(root, "agents.db"));
  // The sweep finds the repository through a stored task.
  complete(
    seedTask(store.tasks, {
      agent: "res",
      requestedBy: "human",
      input: "do it",
      workspace: repo,
    }).id,
  );
});
afterEach(() => {
  process.env.PATH = oldPath;
  const called = existsSync(marker);
  store.close();
  rmSync(root, { recursive: true, force: true });
  expect(called).toBe(false);
});

/** The agents of the folder and one a plugin brings. */
function project(): TestProject {
  const folder = fsProject(agents);
  const repository = new FsAgentRepository(folder.agentsDir);
  const all = repository.all.bind(repository);
  repository.all = (workspace) => {
    const found = all(workspace);
    const coder = repository.find("coder");
    return coder ? [...found, { ...coder, id: "video.editor" }] : found;
  };
  return { ...folder, agents: repository };
}

function complete(id: string) {
  moveTask(store.tasks, id, "working");
  moveTask(store.tasks, id, "completed");
}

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

/** A `gh` with no pull requests yet; `pr create` adds to them. */
function fakeGh(isPrivate = true) {
  const prs: object[] = [];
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

const later = () => Date.now() + 30 * DAY;

const plan = (gh: Gh, now = later) =>
  planSweep({
    ...sweepPorts(store),
    specs: () => project().agents.all(),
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
      now: later,
      readProcesses: noProcesses,
    },
    planned,
  );

const itemOf = (planned: Awaited<ReturnType<typeof plan>>, folder: string) =>
  planned.items.find((i) => i.folder === folder);

const hasBranch = (name: string) => git(repo, "branch", "--list", name) !== "";

const originHeads = () =>
  git(origin, "for-each-ref", "--format=%(refname:short)", "refs/heads").split(
    "\n",
  );

/** A branch with one commit that is on no remote. */
function unpushedBranch(name: string): string {
  git(repo, "checkout", "-q", "-b", name);
  const sha = commit(repo, { "new.txt": "work\n" });
  git(repo, "checkout", "-q", "main");
  return sha;
}

/** A completed task with one unpushed commit that `other` holds too. */
function unpushedAlsoOn(other: string) {
  const id = seedTask(store.tasks, {
    agent: "res",
    requestedBy: "human",
    input: "do it",
    workspace: repo,
  }).id;
  complete(id);
  const wt = ensureWorktree("res", repo, trees, `task:${id}`);
  const sha = commit(wt, { [`${id}.txt`]: "work\n" });
  git(repo, "branch", other, sha);
  return { folder: `res@task@${id}`, sha };
}

describe("the sweep and loose agent branches", () => {
  it.each(["builder-old-fix", "builder/docs", "video.editor-old"])(
    "removes agent/%s when it is on the default branch and old",
    async (name) => {
      git(repo, "branch", `agent/${name}`, base);
      const { gh } = fakeGh();

      const planned = await plan(gh);

      expect(itemOf(planned, name)).toMatchObject({
        path: null,
        action: "remove",
      });
      await apply(planned, gh);
      expect(hasBranch(`agent/${name}`)).toBe(false);
    },
  );

  it.each(["builder-old-fix", "builder/docs"])(
    "holds agent/%s within the grace period",
    async (name) => {
      git(repo, "branch", `agent/${name}`, base);

      const planned = await plan(fakeGh().gh, () => Date.now() + DAY);

      expect(itemOf(planned, name)).toMatchObject({
        action: "keep",
        reason: expect.stringMatching(/^held: /),
      });
    },
  );

  it.each(["coder", "video.editor", "hex-phase-4"])(
    "leaves agent/%s alone",
    async (name) => {
      git(repo, "branch", `agent/${name}`, base);
      const { gh } = fakeGh();

      const planned = await plan(gh);

      expect(itemOf(planned, name)).toBeUndefined();
      await apply(planned, gh);
      expect(hasBranch(`agent/${name}`)).toBe(true);
    },
  );

  it("pushes an unpushed loose branch of a private repository", async () => {
    const sha = unpushedBranch("agent/builder-new");
    const target = `agentbus/builder-new-${sha.slice(0, 7)}`;
    const { gh, created } = fakeGh();

    const planned = await plan(gh);

    expect(itemOf(planned, "builder-new")?.action).toBe("push-pr");
    await apply(planned, gh);
    expect(originHeads()).toContain(target);
    expect(git(origin, "rev-parse", `refs/heads/${target}`)).toBe(sha);
    expect(created).toHaveLength(1);
    expect(created[0]).toContain(target);
  });

  it("names the branch, not a thread, in a loose branch's PR body", async () => {
    unpushedBranch("agent/builder-new");
    const { gh, created } = fakeGh();

    await apply(await plan(gh), gh);

    expect(created).toHaveLength(1);
    const lines = created[0]?.join("\n").split("\n");
    expect(lines).toContain("- Branch: agent/builder-new");
    expect(lines?.filter((l) => l.startsWith("- Thread:"))).toEqual([]);
  });

  it("says a held commit of unknown origin is or may be a bug hunt's", async () => {
    const item = unpushedAlsoOn("agent/builder-x");

    const planned = await plan(fakeGh(false).gh);

    expect(itemOf(planned, item.folder)?.reason).toContain(
      `holds commit ${item.sha.slice(0, 7)}, which is or may be a bug hunt's: kept off a repository not confirmed private`,
    );
  });

  it("keeps an unpushed loose branch off a public repository", async () => {
    unpushedBranch("agent/builder-new");
    const { gh, created } = fakeGh(false);

    const planned = await plan(gh);

    expect(itemOf(planned, "builder-new")).toMatchObject({
      action: "keep",
      reason: expect.stringMatching(/bug hunt/i),
    });
    await apply(planned, gh);
    expect(originHeads()).toEqual(["main"]);
    expect(created).toEqual([]);
  });

  it("keeps a loose branch off a public repository when a thread has its name", async () => {
    unpushedBranch("agent/builder-xyz");
    const { id } = enqueue(store, {
      thread: "builder-xyz",
      from: "coder",
      to: "res",
      kind: "tell",
      body: "hello",
      hops: 0,
    });
    store.claimNext();
    store.complete(id);
    const { gh, created } = fakeGh(false);

    const planned = await plan(gh);

    expect(itemOf(planned, "builder-xyz")).toMatchObject({
      action: "keep",
      reason: expect.stringMatching(/bug hunt/i),
    });
    await apply(planned, gh);
    expect(originHeads()).toEqual(["main"]);
    expect(created).toEqual([]);
  });

  it.each(["agent/builder-x", "agent/hex-phase-4", "agent/coder"])(
    "publishes no task commit that %s holds too on a public repository",
    async (other) => {
      const item = unpushedAlsoOn(other);
      const { gh, created } = fakeGh(false);

      const planned = await plan(gh);

      expect(itemOf(planned, item.folder)?.action).toBe("keep");
      await apply(planned, gh);
      expect(originHeads()).toEqual(["main"]);
      expect(created).toEqual([]);
    },
  );

  it("does not take a loose branch for one of your local branches", async () => {
    const item = unpushedAlsoOn("agent/builder-x");
    const { gh, created } = fakeGh();

    const planned = await plan(gh);

    const found = itemOf(planned, item.folder);
    expect(found?.reason).not.toContain("in your local branch");
    expect(["wait", "push-pr"]).toContain(found?.action);
    await apply(planned, gh);
    expect(created).toHaveLength(1);
  });

  it("plans a loose branch named with regex characters", async () => {
    git(repo, "branch", "agent/builder-(x", base);

    const planned = await plan(fakeGh().gh);

    expect(itemOf(planned, "builder-(x")?.action).toBe("remove");
  });

  it("holds a loose branch that an open task names", async () => {
    git(repo, "branch", "agent/builder-old-fix", base);
    const open = seedTask(store.tasks, {
      agent: "res",
      requestedBy: "human",
      input: "look at builder-old-fix",
    }).id;

    const planned = await plan(fakeGh().gh);

    expect(itemOf(planned, "builder-old-fix")).toMatchObject({
      action: "keep",
      reason: `held: open task ${open} names builder-old-fix`,
    });
  });
});
