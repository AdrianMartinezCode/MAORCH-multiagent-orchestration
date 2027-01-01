import { execFileSync, spawn, spawnSync } from "node:child_process";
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
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import type { ProcessScan } from "../src/adapters/out/git/sweep-in-use.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import {
  expireSaved,
  restoreSaved,
  saveCommit,
} from "../src/adapters/out/git/sweep-saved.ts";
import {
  ensureWorktree,
  markRemoving,
  repairRemovals,
} from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// Locks, removal markers, unfinished work, reflog-only commits and expiry.

const DAY = 24 * 60 * 60 * 1000;
const SWEPT = "refs/agentbus/swept";

let root: string;
let repo: string;
let agents: string;
let trees: string;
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
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-audit-")));
  const origin = join(root, "origin.git");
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
  base = commit(
    repo,
    { "a.txt": "hello\n", ".gitignore": ".env\nnode_modules/\ndist/\n" },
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

const gh: Gh = async (args) =>
  args[0] === "repo" ? JSON.stringify({ isPrivate: true }) : "[]";

const now = () => Date.now() + 30 * DAY;

/** Plans and applies. */
async function planAndApply({
  readProcesses = noProcesses,
  planScan = noProcesses,
  clock = now,
  between = () => {},
} = {}) {
  const planned = await planSweep({
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    gh,
    fetch: true,
    now: clock,
    readProcesses: planScan,
  });
  between();
  const report = await applySweep(
    {
      ...sweepPorts(store),
      gh,
      filesDir: join(root, "files"),
      report: new FsSweepReportRepository(root),
      now: clock,
      readProcesses,
    },
    planned,
  );
  return { planned, report };
}

async function sweep(
  readProcesses: () => Promise<ProcessScan> = noProcesses,
  clock = now,
): Promise<SweepEntry[]> {
  return (await planAndApply({ readProcesses, clock })).report.entries;
}

/** A completed task and its worktree. */
function done() {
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
}

/** A done worktree whose commit is on the remote default branch. */
function merged() {
  const item = done();
  const sha = commit(item.wt, { [`${item.id}.txt`]: "work\n" });
  git(item.wt, "push", "-q", "origin", "HEAD:main");
  return { ...item, sha };
}

const hasBranch = (name: string) => git(repo, "branch", "--list", name) !== "";
const tip = (ref: string) => git(repo, "rev-parse", `${ref}^{commit}`);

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

/** Loaded here, so that only the tests of the lock need the module. */
async function sweepLock() {
  const path = "../src/adapters/out/git/sweep-lock.ts";
  return (await import(/* @vite-ignore */ path)) as {
    lockSweep: (commonDir: string) => (() => void) | null;
  };
}

const markerOf = (folder: string) => join(trees, `.removing-${folder}.json`);

function mark(
  item: { wt: string; folder: string },
  pid: number,
  more: { started?: string | undefined; moves?: [string, string][] } = {},
) {
  const data = { pid, repo: join(repo, ".git"), path: item.wt, ...more };
  write(trees, `.removing-${item.folder}.json`, JSON.stringify(data));
}

const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid;

/** As an interrupted `git worktree remove` leaves it. */
function halfRemove(wt: string) {
  const tracked = git(wt, "ls-files").split("\n");
  for (const file of [...tracked, ".git"]) rmSync(join(wt, file));
}

describe("lockSweep", () => {
  it("is null while held, also in another process, until released", async () => {
    const { lockSweep } = await sweepLock();
    const dir = join(repo, ".git");
    const url = pathToFileURL(
      join(import.meta.dirname, "../src/adapters/out/git/sweep-lock.ts"),
    ).href;
    const elsewhere = () =>
      spawnSync(
        process.execPath,
        [
          "--experimental-strip-types",
          "--input-type=module",
          "-e",
          `const { lockSweep } = await import(${JSON.stringify(url)});
           process.stdout.write(lockSweep(${JSON.stringify(dir)}) ? "got" : "held");`,
        ],
        { encoding: "utf8" },
      ).stdout;
    const release = lockSweep(dir);
    expect(release).not.toBeNull();
    expect(lockSweep(dir)).toBeNull();
    expect(elsewhere()).toBe("held");
    release?.();
    expect(elsewhere()).toBe("got");
  });

  it("makes applySweep keep the repo's items while another sweep holds it", async () => {
    const { lockSweep } = await sweepLock();
    const item = merged();
    const release = lockSweep(join(repo, ".git"));
    try {
      const entries = await sweep();
      expectKept(item, entries);
      expect(entryOf(entries, item.folder).reason).toMatch(/another sweep/);
    } finally {
      release?.();
    }
    expect(entryOf(await sweep(), item.folder).action).toBe("removed");
  });
});

describe("removal markers", () => {
  it("makes ensureWorktree refuse a folder a live process is removing", () => {
    const item = done();
    mark(item, process.ppid);
    expect(() => ensureWorktree("res", repo, trees, `task:${item.id}`)).toThrow(
      /being removed/,
    );
  });

  it("keeps an uncommitted change under a marker a dead process left", () => {
    const item = done();
    writeFileSync(join(item.wt, "a.txt"), "edited by hand\n");
    mark(item, deadPid());

    expect(ensureWorktree("res", repo, trees, `task:${item.id}`)).toBe(item.wt);
    expect(readFileSync(join(item.wt, "a.txt"), "utf8")).toBe(
      "edited by hand\n",
    );
    expect(existsSync(markerOf(item.folder))).toBe(false);
  });

  it("makes ensureWorktree restore what a dead process half removed", () => {
    const item = done();
    halfRemove(item.wt);
    mark(item, deadPid());
    let path: string | undefined;
    expect(() => {
      path = ensureWorktree("res", repo, trees, `task:${item.id}`);
    }).not.toThrow();
    expect(path).toBe(item.wt);
    expect(readFileSync(join(item.wt, "a.txt"), "utf8")).toBe("hello\n");
    expect(git(item.wt, "status", "--porcelain")).toBe("");
    expect(existsSync(markerOf(item.folder))).toBe(false);
  });

  it("repairRemovals restores what a dead process half removed", async () => {
    const item = done();
    halfRemove(item.wt);
    mark(item, deadPid());
    await repairRemovals(trees);
    expect(existsSync(join(item.wt, ".git"))).toBe(true);
    expect(readFileSync(join(item.wt, "a.txt"), "utf8")).toBe("hello\n");
    expect(existsSync(markerOf(item.folder))).toBe(false);
  });

  it("repairRemovals leaves the marker of a live process", async () => {
    const item = done();
    halfRemove(item.wt);
    mark(item, process.ppid);
    await repairRemovals(trees);
    expect(existsSync(markerOf(item.folder))).toBe(true);
    expect(existsSync(join(item.wt, "a.txt"))).toBe(false);
  });

  it("repairRemovals drops a marker whose folder is gone", async () => {
    const item = done();
    rmSync(item.wt, { recursive: true });
    mark(item, deadPid());
    await repairRemovals(trees);
    expect(existsSync(markerOf(item.folder))).toBe(false);
  });

  it("has a marker while applySweep removes a worktree, and none after", async () => {
    const item = merged();
    let seen: unknown = null;
    const entries = await sweep(async () => {
      const path = markerOf(item.folder);
      if (existsSync(path)) seen = JSON.parse(readFileSync(path, "utf8"));
      return noProcesses();
    });
    expect(entryOf(entries, item.folder).action).toBe("removed");
    expect(seen).toMatchObject({
      pid: process.pid,
      started: expect.any(String),
      repo: join(repo, ".git"),
      path: item.wt,
    });
    expect(existsSync(markerOf(item.folder))).toBe(false);
  });

  /** A file of the worktree as `applySweep` leaves it once moved aside. */
  function movedOut(
    item: { wt: string; folder: string },
    file: string,
    text: string,
  ): [string, string] {
    const to = join(root, "files", item.folder);
    write(to, file, text);
    return [join(item.wt, file), join(to, file)];
  }

  const read = (path: string) => readFileSync(path, "utf8");

  it("lists the files moved aside in the marker when the worktree is removed", async () => {
    const item = merged();
    write(item.wt, "runs/x.txt", "log\n");
    const real = execFileSync("sh", ["-c", "command -v git"], {
      encoding: "utf8",
    }).trim();
    const copy = join(root, "marker-at-removal.json");
    // Copies the marker as `git worktree remove` starts.
    const script = [
      "#!/bin/sh",
      `[ "$1 $2" = "worktree remove" ] && cp "${markerOf(item.folder)}" "${copy}"`,
      `exec "${real}" "$@"`,
      "",
    ].join("\n");
    write(join(root, "guard"), "git", script);
    chmodSync(join(root, "guard", "git"), 0o755);

    expect(entryOf(await sweep(), item.folder).action).toBe("removed");

    const at = join(root, "files", item.folder, "runs", "x.txt");
    expect(JSON.parse(read(copy)).moves).toEqual([
      [join(item.wt, "runs", "x.txt"), at],
    ]);
  });

  it("repairRemovals moves back the files a dead process moved aside", async () => {
    const item = done();
    const move = movedOut(item, "runs/x.txt", "log\n");
    halfRemove(item.wt);
    mark(item, deadPid(), { moves: [move] });
    await repairRemovals(trees);
    const [from, at] = move;
    expect(existsSync(from)).toBe(true);
    expect(read(from)).toBe("log\n");
    expect(existsSync(at)).toBe(false);
    expect(read(join(item.wt, "a.txt"))).toBe("hello\n");
    expect(existsSync(markerOf(item.folder))).toBe(false);
  });

  it("repairRemovals never moves a file back over an existing one", async () => {
    const item = done();
    const taken = movedOut(item, "runs/x.txt", "old\n");
    const free = movedOut(item, "runs/y.txt", "free\n");
    write(item.wt, "runs/x.txt", "new\n");
    halfRemove(item.wt);
    mark(item, deadPid(), { moves: [taken, free] });
    await repairRemovals(trees);
    expect(read(taken[0])).toBe("new\n");
    expect(read(taken[1])).toBe("old\n");
    expect(existsSync(free[0])).toBe(true);
  });

  it("repairRemovals moves the missing files into a directory that is there again", async () => {
    const item = done();
    const to = join(root, "files", item.folder, "runs");
    write(to, "x.txt", "old\n");
    write(to, "y.txt", "missing\n");
    write(to, "deep/z.txt", "deeper\n");
    write(item.wt, "runs/x.txt", "new\n");
    halfRemove(item.wt);
    const from = join(item.wt, "runs");
    mark(item, deadPid(), { moves: [[from, to]] });
    await repairRemovals(trees);
    expect(existsSync(join(from, "y.txt"))).toBe(true);
    expect(read(join(from, "y.txt"))).toBe("missing\n");
    expect(read(join(from, "deep", "z.txt"))).toBe("deeper\n");
    expect(read(join(from, "x.txt"))).toBe("new\n");
    expect(read(join(to, "x.txt"))).toBe("old\n");
  });

  it("repairRemovals waits for a git that is still removing the worktree", async () => {
    const item = done();
    const move = movedOut(item, "runs/x.txt", "log\n");
    halfRemove(item.wt);
    mark(item, deadPid(), { moves: [move] });
    // As the `git worktree remove` a killed server left running.
    const left = spawn(
      process.execPath,
      ["-e", "setTimeout(()=>{},60000)", "--", "worktree", "remove", item.wt],
      { stdio: "ignore" },
    );
    try {
      await new Promise((resolve) => left.once("spawn", resolve));
      await repairRemovals(trees);
      expect(existsSync(markerOf(item.folder))).toBe(true);
      expect(existsSync(move[0])).toBe(false);
      expect(existsSync(move[1])).toBe(true);
    } finally {
      left.kill("SIGKILL");
    }
  });

  it("markRemoving writes when its process started", () => {
    const item = done();
    const release = markRemoving(item.folder, {
      repo: join(repo, ".git"),
      path: item.wt,
    });
    try {
      expect(JSON.parse(read(markerOf(item.folder))).started).toEqual(
        expect.any(String),
      );
    } finally {
      release();
    }
  });

  it.each<[string, () => number, string | undefined]>([
    [
      "a live pid that started at another time",
      () => process.ppid,
      "not the start of that process",
    ],
    [
      "this process's pid for a folder it is not removing",
      () => process.pid,
      undefined,
    ],
  ])(
    "repairRemovals takes as dead a marker with %s",
    async (_, pid, started) => {
      const item = done();
      halfRemove(item.wt);
      mark(item, pid(), { started });
      await repairRemovals(trees);
      expect(existsSync(markerOf(item.folder))).toBe(false);
      expect(existsSync(join(item.wt, "a.txt"))).toBe(true);
    },
  );
});

describe("a worktree whose folder is missing", () => {
  function expectRecordKept(
    item: { folder: string; branch: string },
    entries: SweepEntry[],
  ) {
    expect(entryOf(entries, item.folder).action).toBe("kept");
    expect(entryOf(entries, item.folder).reason).toMatch(/folder is missing/);
    expect(git(repo, "worktree", "list")).toContain(item.folder);
    expect(hasBranch(item.branch)).toBe(true);
  }

  it.each<[string, (wt: string) => void]>([
    ["on its branch", () => {}],
    ["with a detached HEAD", (wt) => git(wt, "checkout", "-q", "--detach")],
  ])("is not planned for removal and is kept, %s", async (_, make) => {
    const item = merged();
    make(item.wt);
    rmSync(item.wt, { recursive: true });
    const { planned, report } = await planAndApply();
    expect(
      planned.items.find((i) => i.folder === item.folder)?.action,
    ).not.toBe("remove");
    expectRecordKept(item, report.entries);
  });

  it("is kept when the folder goes after the plan", async () => {
    const item = merged();
    const { report } = await planAndApply({
      between: () => rmSync(item.wt, { recursive: true }),
    });
    expectRecordKept(item, report.entries);
  });
});

describe("what applySweep keeps and saves", () => {
  const gitDir = (wt: string) => git(wt, "rev-parse", "--absolute-git-dir");

  it.each<[string, RegExp, (wt: string) => void]>([
    [
      "an unfinished merge",
      /unfinished/,
      (wt) => write(gitDir(wt), "MERGE_HEAD", `${base}\n`),
    ],
    [
      "an unfinished cherry-pick",
      /unfinished/,
      (wt) => write(gitDir(wt), "CHERRY_PICK_HEAD", `${base}\n`),
    ],
    ["an unfinished bisect", /unfinished/, (wt) => git(wt, "bisect", "start")],
    [
      "a ref under refs/worktree/",
      /refs of its own/,
      (wt) => git(wt, "update-ref", "refs/worktree/mine", "HEAD"),
    ],
  ])("keeps a worktree with %s", async (_, reason, make) => {
    const item = merged();
    make(item.wt);
    const entries = await sweep();
    expectKept(item, entries);
    expect(entryOf(entries, item.folder).reason).toMatch(reason);
  });

  it("keeps a loose branch a stopped rebase --update-refs will move", async () => {
    const item = merged();
    git(repo, "worktree", "remove", item.wt);
    git(repo, "checkout", "-q", "-b", "top", item.branch);
    commit(repo, { "top.txt": "top\n" });
    expect(() =>
      git(repo, "rebase", "-q", "--update-refs", "-x", "false", base),
    ).toThrow();
    const refs = join(repo, ".git", "rebase-merge", "update-refs");
    expect(readFileSync(refs, "utf8")).toContain(`refs/heads/${item.branch}`);

    const entry = entryOf(await sweep(), item.folder);

    expect(entry.action).toBe("kept");
    expect(entry.reason).toMatch(/rebase or bisect is working on/);
    expect(hasBranch(item.branch)).toBe(true);
  });

  it("saves a commit that only the worktree's reflog holds", async () => {
    const item = merged();
    const dropped = commit(item.wt, { "d.txt": "dropped\n" });
    git(item.wt, "reset", "-q", "--hard", "HEAD~1");
    const entry = entryOf(await sweep(), item.folder);
    expect(entry.action).toBe("removed");
    expect((entry.saved ?? []).map(tip)).toContain(dropped);
    expect((await restoreSaved([repo], item.branch)).ok).toBe(true);
    expect(tip(`refs/heads/${item.branch}`)).toBe(item.sha);
  });

  it("saves an amended commit of a loose branch", async () => {
    const branch = "agent/res@t1";
    git(repo, "checkout", "-q", "-b", branch);
    const amended = commit(repo, { "w.txt": "one\n" });
    write(repo, "w.txt", "two\n");
    git(repo, "commit", "-qa", "--amend", "-m", "amended");
    const sha = git(repo, "rev-parse", "HEAD");
    git(repo, "push", "-q", "origin", "HEAD:main");
    git(repo, "checkout", "-q", "main");
    const entry = entryOf(await sweep(), "res@t1");
    expect(entry.action).toBe("removed");
    expect((entry.saved ?? []).map(tip)).toContain(amended);
    expect((await restoreSaved([repo], branch)).ok).toBe(true);
    expect(tip(`refs/heads/${branch}`)).toBe(sha);
  });

  it.each<[string, (wt: string) => void]>([
    ["an ignored dist/.env", (wt) => write(wt, "dist/.env", "SECRET=1\n")],
    [
      "a git repository inside ignored dist/",
      (wt) => {
        write(wt, "dist/x/f.txt", "mine\n");
        git(join(wt, "dist/x"), "init", "-q");
      },
    ],
  ])("keeps a worktree with %s", async (_, make) => {
    const item = merged();
    make(item.wt);
    expectKept(item, await sweep());
  });

  it.each<[string, () => void]>([
    [
      "rebasing",
      () => {
        // Stops after the first commit, with the rebase unfinished.
        expect(() =>
          git(repo, "rebase", "-q", "--exec", "false", base, "agent/res@t1"),
        ).toThrow();
      },
    ],
    [
      "bisecting",
      () => {
        git(repo, "checkout", "-q", "agent/res@t1");
        git(repo, "bisect", "start", "HEAD", base);
      },
    ],
  ])("keeps a loose branch another worktree is %s", async (_, start) => {
    git(repo, "checkout", "-q", "-b", "agent/res@t1");
    for (const n of [1, 2, 3]) commit(repo, { [`${n}.txt`]: "work\n" });
    git(repo, "push", "-q", "origin", "HEAD:main");
    git(repo, "checkout", "-q", "main");
    start();
    expect(git(repo, "branch", "--show-current")).toBe("");
    const entries = await sweep();
    expect(hasBranch("agent/res@t1")).toBe(true);
    expect(entryOf(entries, "res@t1").action).toBe("kept");
  });
});

/** Saves `sha` as the deleted branch `name`. */
const saveBranch = (name: string, sha: string, at: number) =>
  saveCommit(
    repo,
    { name, folder: "some-folder", path: null, sha, detached: false },
    at,
  );

describe("restoreSaved", () => {
  it("says that a restored agent/ branch may be swept again", async () => {
    await saveBranch("agent/back", loose("back"), now());
    const result = await restoreSaved([repo], "agent/back");
    expect(result.ok).toBe(true);
    expect(result.lines.join("\n")).toMatch(/swept again/);
  });

  it.each<[string, boolean]>([
    ["with a reflog", true],
    ["without a reflog", false],
  ])(
    "gives a known task's restored branch its grace period again, %s",
    async (_, reflog) => {
      git(repo, "config", "core.logAllRefUpdates", String(reflog));
      // The task and its commit are old: only the restore is recent.
      const past = Date.now() - 10 * DAY;
      vi.useFakeTimers({ toFake: ["Date"], now: past });
      const item = done();
      vi.useRealTimers();
      expect(Date.parse(store.tasks.get(item.id)?.updatedAt ?? "")).toBe(past);
      write(item.wt, "w.txt", "work\n");
      git(item.wt, "add", "-A");
      const date = new Date(past).toISOString();
      gitAt(date, "-C", item.wt, "commit", "-qm", "work");
      git(item.wt, "push", "-q", "origin", "HEAD:main");
      expect(entryOf(await sweep(), item.folder).action).toBe("removed");
      expect((await restoreSaved([repo], item.branch)).ok).toBe(true);
      const log = join(repo, ".git", "logs", "refs", "heads", item.branch);
      expect(existsSync(log)).toBe(reflog);

      await sweep(noProcesses, () => Date.now());
      expect(hasBranch(item.branch)).toBe(true);

      await sweep(noProcesses, () => Date.now() + 4 * DAY);
      expect(hasBranch(item.branch)).toBe(false);
    },
  );
});

describe("processes of other users", () => {
  it("counts those not inspected in the plan and the report", async () => {
    merged();
    const unread = async (): Promise<ProcessScan> => ({
      processes: [],
      blind: [],
      unread: 2,
    });
    const { planned, report } = await planAndApply({
      planScan: unread,
      readProcesses: unread,
    });
    expect(planned.unreadProcesses).toBe(2);
    expect(report.unreadProcesses).toBe(2);
  });
});

describe("expireSaved keeps a ref it cannot trust the date of", () => {
  const SAVED = Date.parse("2020-01-01T00:00:00Z");
  const commitAt = (date: string) =>
    gitAt(date, "commit-tree", `${base}^{tree}`, "-m", date);

  it.each<[string, () => Promise<string>]>([
    [
      "a tag with no usable tagger date",
      async () => {
        const sha = commitAt("2019-01-01T00:00:00Z");
        const body = { name: "agent/a", folder: "f", path: null };
        const tag = [
          `object ${sha}`,
          "type commit",
          "tag agentbus-swept",
          "tagger agentbus sweep <sweep@agentbus.invalid> never",
          "",
          JSON.stringify({ ...body, detached: false }),
          "",
        ].join("\n");
        const object = execFileSync(
          "git",
          ["hash-object", "-t", "tag", "-w", "--literally", "--stdin"],
          { cwd: repo, input: tag, encoding: "utf8" },
        ).trim();
        const ref = `${SWEPT}/2020-01-01/agent%2Fa/${sha}`;
        git(repo, "update-ref", ref, object);
        return ref;
      },
    ],
    [
      "a ref day that is not the tagger date's",
      async () => {
        const sha = commitAt("2019-01-01T00:00:00Z");
        const written = await saveBranch("agent/a", sha, SAVED);
        const ref = written.replace("2020-01-01", "2020-02-02");
        git(repo, "update-ref", ref, git(repo, "rev-parse", written));
        git(repo, "update-ref", "-d", written);
        return ref;
      },
    ],
  ])("%s", async (_, make) => {
    const ref = await make();
    expect(await expireSaved(repo, now())).toEqual([]);
    expect(git(repo, "for-each-ref", "--format=%(refname)", SWEPT)).toBe(ref);
  });
});
