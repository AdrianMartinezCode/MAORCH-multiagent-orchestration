import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { diskTime } from "../src/adapters/out/git/sweep-items.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { restoreSaved } from "../src/adapters/out/git/sweep-saved.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// How the sweep tells when a branch was last written: by the last entry of its
// reflog, not by the reflog file's mtime, which `git reflog expire` (run by
// `git gc`) renews for every branch.

const DAY = 24 * 60 * 60 * 1000;
/** Whole seconds, which a reflog entry and `utimes` both hold exactly. */
const daysAgo = (days: number) =>
  Math.floor((Date.now() - days * DAY) / 1000) * 1000;

let root: string;
let origin: string;
let repo: string;
let agents: string;
let trees: string;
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
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-age-")));
  origin = join(root, "origin.git");
  repo = join(root, "repo");
  agents = join(root, "agents");
  trees = join(root, "worktrees");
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
  vi.useRealTimers();
  vi.unstubAllEnvs();
  store.close();
  rmSync(root, { recursive: true, force: true });
});

const gh: Gh = async (args) =>
  JSON.stringify(args[0] === "repo" ? { isPrivate: true } : []);

const plan = () =>
  planSweep({
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    gh,
    fetch: true,
    readProcesses: noProcesses,
  });

const apply = (planned: Awaited<ReturnType<typeof plan>>) =>
  applySweep(
    {
      ...sweepPorts(store),
      gh,
      filesDir: join(root, "files"),
      report: new FsSweepReportRepository(root),
      readProcesses: noProcesses,
    },
    planned,
  );

const commonDir = () => join(repo, ".git");
const reflogFile = (branch: string) =>
  join(commonDir(), "logs", "refs", "heads", branch);
const looseRef = (branch: string) => join(commonDir(), "refs", "heads", branch);

const setMtime = (path: string, at: number) =>
  utimesSync(path, new Date(at), new Date(at));

/** The time in the last entry of a branch's reflog, epoch ms. */
function lastEntryTime(branch: string): number {
  const line = readFileSync(reflogFile(branch), "utf8")
    .trim()
    .split("\n")
    .at(-1);
  return Number(/ (\d+) [+-]\d{4}(\t|$)/.exec(line ?? "")?.[1]) * 1000;
}

/**
 * A completed task and its worktree, with one commit that is on the remote
 * default branch, all of it done at `at`: the task, the commit, the reflog
 * entries and the mtimes of the folder, the loose ref and the reflog.
 */
function merged(at: number) {
  const date = new Date(at).toISOString();
  vi.stubEnv("GIT_COMMITTER_DATE", date);
  vi.stubEnv("GIT_AUTHOR_DATE", date);
  vi.useFakeTimers({ toFake: ["Date"], now: at });
  const { id } = seedTask(store.tasks, {
    agent: "res",
    requestedBy: "human",
    input: "do it",
    workspace: repo,
  });
  moveTask(store.tasks, id, "working");
  moveTask(store.tasks, id, "completed");
  const wt = ensureWorktree("res", repo, trees, `task:${id}`);
  const sha = commit(wt, { [`${id}.txt`]: "work\n" });
  git(wt, "push", "-q", "origin", "HEAD:main");
  vi.useRealTimers();
  vi.unstubAllEnvs();
  const folder = `res@task@${id}`;
  const branch = `agent/${folder}`;
  for (const path of [wt, looseRef(branch), reflogFile(branch)]) {
    setMtime(path, at);
  }
  return { wt, sha, folder, branch };
}

/** Leaves the branch with no worktree, so no file of a folder is recent. */
const dropWorktree = (wt: string) => git(repo, "worktree", "remove", wt);

/**
 * Moves the branch now, to a commit made at `at`, and packs the refs: only the
 * reflog says when it moved.
 */
function moveNow(branch: string, at: number) {
  vi.stubEnv("GIT_COMMITTER_DATE", new Date(at).toISOString());
  const sha = git(repo, "commit-tree", "main^{tree}", "-p", "main", "-m", "x");
  vi.unstubAllEnvs();
  git(repo, "update-ref", `refs/heads/${branch}`, sha);
  git(repo, "pack-refs", "--all");
}

/** The reflog file was rewritten just now, its last entry was not. */
function expectRewritten(branch: string, at: number) {
  expect(Date.now() - statSync(reflogFile(branch)).mtimeMs).toBeLessThan(
    60_000,
  );
  expect(lastEntryTime(branch)).toBe(at);
}

const itemOf = async (folder: string) =>
  (await plan()).items.find((i) => i.folder === folder);

describe("the sweep's age of a branch", () => {
  it("does not hold a branch last moved 10 days ago after git gc rewrote its reflog", async () => {
    const at = daysAgo(10);
    const item = merged(at);
    git(repo, "gc", "-q");
    expectRewritten(item.branch, at);
    // gc may have packed the ref.
    if (existsSync(looseRef(item.branch))) setMtime(looseRef(item.branch), at);
    setMtime(item.wt, at);

    const planned = await itemOf(item.folder);

    expect(planned?.path).toBe(item.wt);
    expect(planned?.held).toBeNull();
  });

  it("does not hold it at the last check before removal when the reflog was expired after the plan", async () => {
    const at = daysAgo(10);
    const item = merged(at);
    dropWorktree(item.wt);
    const planned = await plan();
    expect(planned.items).toMatchObject([
      { folder: item.folder, held: null, action: "remove" },
    ]);
    git(repo, "reflog", "expire", "--all");
    expectRewritten(item.branch, at);

    const { entries } = await apply(planned);

    expect(entries.find((e) => e.folder === item.folder)).toMatchObject({
      action: "removed",
      deleted: { branch: { name: item.branch, sha: item.sha } },
    });
  });

  // The accepted limit: nothing left to read, so the file's mtime counts.
  it("holds a branch whose reflog entries have all expired", async () => {
    const at = daysAgo(120);
    const item = merged(at);
    dropWorktree(item.wt);
    git(repo, "reflog", "expire", "--all");
    expect(readFileSync(reflogFile(item.branch), "utf8")).toBe("");

    expect((await itemOf(item.folder))?.held).toBe(
      "its branch or folder was written less than 3 days ago",
    );
  });

  it("holds a branch moved just now whose folder is old", async () => {
    const item = merged(daysAgo(10));
    const before = daysAgo(0);
    moveNow(item.branch, daysAgo(10));
    setMtime(item.wt, daysAgo(10));

    expect(diskTime(commonDir(), item.wt, item.branch)).toBeGreaterThanOrEqual(
      before,
    );
  });

  it("holds a branch moved just now whose folder is gone", async () => {
    const item = merged(daysAgo(10));
    dropWorktree(item.wt);
    const before = daysAgo(0);
    moveNow(item.branch, daysAgo(10));

    expect(diskTime(commonDir(), item.wt, item.branch)).toBeGreaterThanOrEqual(
      before,
    );
    expect((await itemOf(item.folder))?.held).toBe(
      "its branch or folder was written less than 3 days ago",
    );
  });

  it("holds a restored branch as just written when only its reflog says so", async () => {
    const item = merged(daysAgo(10));
    dropWorktree(item.wt);
    const { entries } = await apply(await plan());
    expect(entries).toMatchObject([{ action: "removed" }]);
    expect((await restoreSaved([repo], item.branch)).ok).toBe(true);
    git(repo, "pack-refs", "--all");
    expect(existsSync(looseRef(item.branch))).toBe(false);

    expect((await itemOf(item.folder))?.held).toBe(
      "its branch or folder was written less than 3 days ago",
    );
  });
});

describe("diskTime", () => {
  const BRANCH = "agent/x";
  const OLD = "0".repeat(40);

  /** A reflog line with no newline; `rest` follows the two shas. */
  const entry = (rest: string) => `${OLD} ${OLD} ${rest}`;

  /** The branch's reflog alone: no loose ref and no folder to count. */
  function reflog(text: string) {
    write(commonDir(), join("logs", "refs", "heads", BRANCH), text);
  }

  const read = () => diskTime(commonDir(), null, BRANCH);

  const at = daysAgo(10);
  const stamp = `${at / 1000}`;

  it.each([
    ["a plain entry", `t <t@t> ${stamp} +0000\tcommit: work`],
    ["a negative time zone", `t <t@t> ${stamp} -0330\tcommit: work`],
    ["no message", `t <t@t> ${stamp} +0000`],
    [
      "digits and > in the name",
      `Agent 007 > 1999999999 +0100 <a9@example.invalid> ${stamp} +0000\tcommit: work`,
    ],
    [
      "a time and > in the message",
      `t <t@t> ${stamp} +0000\treset: moving to a> 1999999999 +0000`,
    ],
    [
      "tabs in the message",
      `t <t@t> ${stamp} +0000\tcommit: a\t<b@c> 1999999999 +0000\tend`,
    ],
  ])("takes the time of the reflog's last entry with %s", (_, line) => {
    const first = entry(`t <t@t> ${at / 1000 - 1000} +0000\tbranch: Created`);
    reflog(`${first}\n${entry(line)}\n`);

    expect(read()).toBe(at);
  });

  it("counts 0 for a branch with no reflog", () => {
    expect(read()).toBe(0);
  });

  it.each([
    ["is empty", ""],
    [
      "ends in a line that does not parse",
      `${entry("t <t@t> 1000000000 +0000\tok")}\nbroken\n`,
    ],
    [
      "ends in a cut line",
      `${entry("t <t@t> 1000000000 +0000\tok")}\n${entry("t <t@t> 17")}`,
    ],
    [
      "has a time only in the message of its last line",
      `${entry("t <t@t>\tmoved> 1000000000 +0000")}\n`,
    ],
  ])("takes the file's mtime when the reflog %s", (_, text) => {
    reflog(text);
    setMtime(reflogFile(BRANCH), at);

    expect(read()).toBe(at);
  });

  // Root reads a file of any mode.
  it.skipIf(process.getuid?.() === 0)(
    "takes the file's mtime when the reflog cannot be read",
    () => {
      reflog(`${entry("t <t@t> 1000000000 +0000\tok")}\n`);
      setMtime(reflogFile(BRANCH), at);
      chmodSync(reflogFile(BRANCH), 0o000);

      expect(read()).toBe(at);
    },
  );
});
