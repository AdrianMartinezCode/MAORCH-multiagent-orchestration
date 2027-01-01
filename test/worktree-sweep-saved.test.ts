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
import {
  expireSaved,
  listSaved,
  restoreSaved,
  saveCommit,
} from "../src/adapters/out/git/sweep-saved.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// The commits the sweep removes are saved under refs/agentbus/swept, expire
// after 30 days and can be restored.

const DAY = 24 * 60 * 60 * 1000;
const SWEPT = "refs/agentbus/swept";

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

/** Runs git in the repo as if at `date`, for commit and tagger dates. */
const gitAt = (date: string, ...args: string[]) =>
  execFileSync("git", args, {
    cwd: repo,
    stdio: "pipe",
    encoding: "utf8",
    env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date },
  }).trim();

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

/** A commit of the repo's tree that no branch holds. */
const loose = (message: string) =>
  git(repo, "commit-tree", `${base}^{tree}`, "-p", base, "-m", message);

function agent(name: string, extra = "") {
  write(
    agents,
    join(name, "agent.md"),
    `---\nroute: claude-code\nworkspace: repo\n${extra}---\nRead.\n`,
  );
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-saved-")));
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

/** Its content is on main by another commit; its own is only on its branch. */
function squashed() {
  const item = done();
  const file = `${item.id}.txt`;
  const sha = commit(item.wt, { [file]: "work\n" });
  commit(repo, { [file]: "work\n" }, "squashed");
  git(repo, "push", "-q", "origin", "main");
  return { ...item, sha };
}

const hasBranch = (name: string) => git(repo, "branch", "--list", name) !== "";
const tip = (ref: string) => git(repo, "rev-parse", `${ref}^{commit}`);
const refs = (cwd: string, under: string) =>
  git(cwd, "for-each-ref", "--format=%(refname)", under)
    .split("\n")
    .filter(Boolean);

const day = (at: number) => new Date(at).toISOString().slice(0, 10);
const refName = (at: number, name: string, sha: string) =>
  `${SWEPT}/${day(at)}/${name.replaceAll("%", "%25").replaceAll("/", "%2F")}/${sha}`;

/** Saves `sha` as the deleted branch `name`. */
const saveBranch = (name: string, sha: string, at = now()) =>
  saveCommit(
    repo,
    { name, folder: "some-folder", path: null, sha, detached: false },
    at,
  );

function gc() {
  git(repo, "reflog", "expire", "--expire=now", "--all");
  git(repo, "gc", "-q", "--prune=now");
}

const exists = (sha: string) => git(repo, "cat-file", "-t", sha);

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

describe("applySweep saves what it removes", () => {
  it("saves the tip of a merged branch it removes, past a gc", async () => {
    const item = merged();
    const { entries } = await apply(await plan());
    const entry = entryOf(entries, item.folder);
    expect(entry.action).toBe("removed");
    expect(hasBranch(item.branch)).toBe(false);
    const ref = refName(now(), item.branch, item.sha);
    expect(entry.saved).toEqual([ref]);
    expect(git(repo, "cat-file", "-t", ref)).toBe("tag");
    expect(tip(ref)).toBe(item.sha);
    expect(await listSaved(repo)).toEqual([
      {
        ref,
        sha: item.sha,
        savedAt: expect.any(Number),
        name: item.branch,
        folder: item.folder,
        path: item.wt,
        detached: false,
      },
    ]);
    gc();
    expect(exists(item.sha)).toBe("commit");
  });

  it("keeps the original commit of squash-landed work past a gc", async () => {
    const item = squashed();
    const { entries } = await apply(await plan());
    const entry = entryOf(entries, item.folder);
    expect(entry.action).toBe("removed");
    expect(entry.saved).toEqual([refName(now(), item.branch, item.sha)]);
    gc();
    expect(exists(item.sha)).toBe("commit");
  });

  it("saves the HEAD of a detached worktree under its folder name", async () => {
    const item = done();
    git(item.wt, "checkout", "-q", "--detach");
    const sha = commit(item.wt, { "d.txt": "detached\n" });
    git(item.wt, "push", "-q", "origin", "HEAD:main");
    const { entries } = await apply(await plan());
    const entry = entryOf(entries, item.folder);
    expect(entry.action).toBe("removed");
    const ref = refName(now(), item.folder, sha);
    expect(entry.saved).toContain(ref);
    expect(tip(ref)).toBe(sha);
    expect(await listSaved(repo)).toContainEqual(
      expect.objectContaining({
        ref,
        name: item.folder,
        path: item.wt,
        detached: true,
      }),
    );
  });

  it("does not count a saved ref as a branch or remote holding the commit", async () => {
    const item = done();
    const sha = commit(item.wt, { "u.txt": "unpushed\n" });
    await saveBranch("agent/gone", sha);
    const judged = async () => {
      const planned = await plan();
      const found = planned.items.find((i) => i.folder === item.folder);
      return { action: found?.action, tips: found?.tips };
    };
    expect(refs(repo, SWEPT)).toHaveLength(1);
    const withRef = await judged();
    for (const ref of refs(repo, SWEPT)) git(repo, "update-ref", "-d", ref);
    expect(withRef).toEqual(await judged());
    expect(withRef.action).toBe("push-pr");
  });

  it("never sends a saved ref to the remote", async () => {
    const gone = merged();
    const unpushed = done();
    commit(unpushed.wt, { "u.txt": "unpushed\n" });
    const { gh } = fakeGh();
    const { entries } = await apply(await plan(gh), gh);
    expect(entryOf(entries, gone.folder).saved).toHaveLength(1);
    expect(entryOf(entries, unpushed.folder).action).toBe("pr-opened");
    expect(refs(origin, "refs/agentbus")).toEqual([]);
  });

  it("keeps the folder and branch when the ref cannot be written", async () => {
    const item = merged();
    // A ref of this name leaves no room for any ref under it.
    git(repo, "update-ref", SWEPT, base);
    await expect(saveBranch("agent/x", item.sha)).rejects.toThrow();
    const { entries } = await apply(await plan());
    expectKept(item, entries);
  });

  it("keeps the folder and branch when the ref reads back another commit", async () => {
    const item = merged();
    const ref = refName(now(), item.branch, item.sha);
    git(repo, "update-ref", ref, base);
    const { entries } = await apply(await plan());
    expectKept(item, entries);
    expect(git(repo, "rev-parse", ref)).toBe(base);
  });

  it("expires old saved commits at the end of a sweep", async () => {
    merged();
    const old = await saveBranch("agent/old", loose("old"), now() - 31 * DAY);
    const young = await saveBranch("agent/new", loose("new"), now() - 29 * DAY);
    await apply(await plan());
    const left = refs(repo, SWEPT);
    expect(left).not.toContain(old);
    expect(left).toContain(young);
  });
});

describe("saveCommit", () => {
  it("keeps both commits saved under one name on one day", async () => {
    const [one, two] = [loose("one"), loose("two")];
    const at = now();
    const first = await saveBranch("agent/a", one, at);
    const second = await saveBranch("agent/a", two, at);
    expect([first, second]).toEqual([
      refName(at, "agent/a", one),
      refName(at, "agent/a", two),
    ]);
    expect([tip(first), tip(second)]).toEqual([one, two]);
  });

  it("saves names that would collide as ref paths", async () => {
    const sha = loose("one");
    const at = now();
    const names = ["agent/a", "agent/a/b", "a%2Fb", "a/b"];
    const saved: string[] = [];
    for (const name of names) saved.push(await saveBranch(name, sha, at));
    expect(saved).toEqual(names.map((name) => refName(at, name, sha)));
    expect((await listSaved(repo)).map((s) => s.name).sort()).toEqual(
      [...names].sort(),
    );
  });
});

describe("expireSaved", () => {
  it("deletes only commits saved more than 30 days ago", async () => {
    const at = now();
    const old = await saveBranch("agent/old", loose("old"), at - 31 * DAY);
    const young = await saveBranch("agent/new", loose("new"), at - 29 * DAY);
    expect(await expireSaved(repo, at)).toEqual([old]);
    expect(refs(repo, SWEPT)).toEqual([young]);
  });

  it("judges age by when a commit was saved, not by its date", async () => {
    const at = Date.now();
    const oldCommit = gitAt(
      "2020-01-01T00:00:00Z",
      "commit-tree",
      `${base}^{tree}`,
      "-m",
      "ancient",
    );
    const savedToday = await saveBranch("agent/old-commit", oldCommit, at);
    const savedLongAgo = await saveBranch(
      "agent/new-commit",
      loose("fresh"),
      at - 31 * DAY,
    );
    expect(await expireSaved(repo, at)).toEqual([savedLongAgo]);
    expect(refs(repo, SWEPT)).toEqual([savedToday]);
  });

  it("never lists or deletes a ref the sweep did not write", async () => {
    const date = "2020-01-01T00:00:00Z";
    gitAt(date, "tag", "-a", "theirs", "-m", "theirs", base);
    const tag = git(repo, "rev-parse", "refs/tags/theirs");
    git(repo, "update-ref", `${SWEPT}/2020-01-01/plain/${base}`, base);
    git(repo, "update-ref", `${SWEPT}/2020-01-01/theirs/${base}`, tag);
    git(repo, "update-ref", "refs/agentbus/other", tag);
    const before = refs(repo, "refs");
    expect(await listSaved(repo)).toEqual([]);
    expect(await expireSaved(repo, now())).toEqual([]);
    expect(refs(repo, "refs")).toEqual(before);
  });
});

describe("restoreSaved", () => {
  /** A squash-landed item, removed by a sweep. */
  async function removed() {
    const item = squashed();
    const { entries } = await apply(await plan());
    expect(entryOf(entries, item.folder).action).toBe("removed");
    return item;
  }

  it("puts a removed branch back and says how to get its worktree", async () => {
    const item = await removed();
    const result = await restoreSaved([repo], item.branch);
    expect(result.ok).toBe(true);
    expect(tip(`refs/heads/${item.branch}`)).toBe(item.sha);
    const said = result.lines.join("\n");
    expect(said).toContain("worktree add");
    expect(said).toContain(item.wt);
    expect(said).toContain(item.branch);
  });

  it("says a branch already at the saved commit is there", async () => {
    const item = await removed();
    await restoreSaved([repo], item.branch);
    const again = await restoreSaved([repo], item.branch);
    expect(again.ok).toBe(true);
    expect(again.lines.join("\n")).toMatch(/already/i);
  });

  it("never overwrites a branch that is at another commit", async () => {
    const item = await removed();
    git(repo, "branch", item.branch, base);
    const result = await restoreSaved([repo], item.branch);
    expect(result.ok).toBe(false);
    expect(tip(`refs/heads/${item.branch}`)).toBe(base);
    const said = result.lines.join("\n");
    expect(said).toContain(refName(now(), item.branch, item.sha));
    expect(said).toMatch(/git .*branch /);
  });

  it("restores a detached HEAD as the agent/ branch of its folder", async () => {
    const sha = loose("detached");
    const folder = "res@task@gone";
    const path = join(trees, folder);
    await saveCommit(
      repo,
      { name: folder, folder, path, sha, detached: true },
      now(),
    );
    const result = await restoreSaved([repo], folder);
    expect(result.ok).toBe(true);
    expect(tip(`refs/heads/agent/${folder}`)).toBe(sha);
    const said = result.lines.join("\n");
    expect(said).toContain("worktree add");
    expect(said).toContain(path);
  });

  it("restores the newest commit of a name and lists the others", async () => {
    const [older, newer] = [loose("older"), loose("newer")];
    const other = await saveBranch("agent/twice", older, now() - 2 * DAY);
    await saveBranch("agent/twice", newer, now() - DAY);
    const result = await restoreSaved([repo], "agent/twice");
    expect(result.ok).toBe(true);
    expect(tip("refs/heads/agent/twice")).toBe(newer);
    expect(result.lines.join("\n")).toContain(other);
  });

  it("restores the commit of a full ref", async () => {
    const [older, newer] = [loose("older"), loose("newer")];
    const ref = await saveBranch("agent/twice", older, now() - 2 * DAY);
    await saveBranch("agent/twice", newer, now() - DAY);
    const result = await restoreSaved([repo], ref);
    expect(result.ok).toBe(true);
    expect(tip("refs/heads/agent/twice")).toBe(older);
  });

  it("fails on a name nothing was saved by", async () => {
    const result = await restoreSaved([repo], "agent/never");
    expect(result.ok).toBe(false);
    expect(hasBranch("agent/never")).toBe(false);
  });
});
