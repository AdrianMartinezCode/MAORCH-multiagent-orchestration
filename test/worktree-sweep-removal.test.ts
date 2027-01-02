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
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { REMOVE_TIMEOUT_MS } from "../src/adapters/out/git/sweep-remove.ts";
import {
  ensureWorktree,
  repairRemovals,
} from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";
import { wireFeatures } from "../src/main/features.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// A `git worktree remove` that is cut short or fails half way
// (docs/plan/worktree-sweep/gaps.md, fix 7).

// The setup file has loaded the sweep already, without this file's mocks.
vi.hoisted(() => vi.resetModules());
wireFeatures();

// Renames that fail on purpose; all of them work while the fields are empty.
const broken = vi.hoisted(() => ({
  /** The second rename of something out of this folder fails. */
  asideFrom: "",
  asideCount: 0,
  /** Every rename back out of this folder fails. */
  backFrom: "",
}));

const refusedRename = () =>
  Object.assign(new Error("EACCES: rename refused by the test"), {
    code: "EACCES",
  });

vi.mock("node:fs", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs")>();
  return {
    ...real,
    renameSync: (from: string, to: string) => {
      if (broken.backFrom && from.startsWith(`${broken.backFrom}/`)) {
        throw refusedRename();
      }
      real.renameSync(from, to);
    },
  };
});

vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...real,
    rename: async (from: string, to: string) => {
      const aside = broken.asideFrom && from.startsWith(`${broken.asideFrom}/`);
      if (aside && ++broken.asideCount === 2) throw refusedRename();
      await real.rename(from, to);
    },
  };
});

const DAY = 24 * 60 * 60 * 1000;
const REMOVE_LIMIT_MS = 1500;
// Longer than the slow removal below, so that a missing limit fails on an
// assertion and not on the test's own timeout.
const SLOW_TEST_MS = 45_000;

let root: string;
let origin: string;
let repo: string;
let agents: string;
let trees: string;
let store: SqliteDatabase;
let marker: string;
let oldPath: string | undefined;
let readOnly: string[];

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
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-removal-")));
  origin = join(root, "origin.git");
  repo = join(root, "repo");
  agents = join(root, "agents");
  trees = join(root, "worktrees");
  readOnly = [];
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
  commit(
    repo,
    { "a.txt": "hello\n", ".gitignore": ".env\nnode_modules/\n" },
    "init",
  );
  git(repo, "push", "-q", "origin", "main");
  agent("res", "kind: instantiated\n");
  store = new SqliteDatabase(join(root, "agents.db"));
});
afterEach(() => {
  Object.assign(broken, { asideFrom: "", asideCount: 0, backFrom: "" });
  process.env.PATH = oldPath;
  const called = existsSync(marker);
  store.close();
  for (const dir of readOnly) chmodSync(dir, 0o700);
  rmSync(root, { recursive: true, force: true });
  expect(called).toBe(false);
});

const gh: Gh = async (args) =>
  JSON.stringify(args[0] === "repo" ? { isPrivate: true } : []);

const now = () => Date.now() + 30 * DAY;

/** Plans and applies, with the removal limit of the test when given. */
async function sweep(removeTimeoutMs?: number) {
  const planned = await planSweep({
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    gh,
    fetch: true,
    now,
    readProcesses: noProcesses,
  });
  return applySweep(
    {
      ...sweepPorts(store),
      gh,
      filesDir: join(root, "files"),
      report: new FsSweepReportRepository(root),
      now,
      readProcesses: noProcesses,
      ...(removeTimeoutMs !== undefined && { removeTimeoutMs }),
    },
    planned,
  );
}

/** A done worktree, merged, with an ignored file under node_modules. */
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
  commit(wt, { [`${id}.txt`]: "work\n" });
  git(wt, "push", "-q", "origin", "HEAD:main");
  write(wt, "node_modules/dep/index.js", "x\n");
  const folder = `res@task@${id}`;
  return { wt, folder, branch: `agent/${folder}` };
}

/**
 * Puts a `git` first on PATH that runs `body` instead of `worktree remove`,
 * with `$target` the folder; everything else goes to the real git, unless
 * `others` takes it first.
 */
function fakeRemove(body: string, others = "") {
  const real = execFileSync("sh", ["-c", "command -v git"], {
    encoding: "utf8",
  }).trim();
  const bin = join(root, "shim");
  write(
    bin,
    "git",
    `#!/bin/sh
if [ "$1" = worktree ] && [ "$2" = remove ]; then
  for target; do :; done
${body}
fi
${others}
exec "${real}" "$@"
`,
  );
  chmodSync(join(bin, "git"), 0o755);
  process.env.PATH = `${bin}:${process.env.PATH}`;
}

/** Deletes some of the folder and then hangs until it is killed. */
const slowRemove = (others = "") =>
  fakeRemove(
    `  rm -f "$target/.git" "$target/a.txt" "$target/node_modules/dep/index.js"
  exec sleep 30`,
    others,
  );

const hasBranch = (name: string) => git(repo, "branch", "--list", name) !== "";

function entryOf(entries: SweepEntry[], folder: string): SweepEntry {
  const entry = entries.find((e) => e.folder === folder);
  if (!entry) throw new Error(`no entry ${folder}`);
  return entry;
}

describe("applySweep removal that does not finish", () => {
  it("gives a removal at least five minutes", () => {
    expect(REMOVE_TIMEOUT_MS).toBeGreaterThanOrEqual(5 * 60_000);
  });

  it(
    "restores a worktree whose removal was cut short and removes it later",
    async () => {
      const item = merged();
      const path = process.env.PATH;
      slowRemove();

      const report = await sweep(REMOVE_LIMIT_MS);

      expect(entryOf(report.entries, item.folder)).toMatchObject({
        action: "kept",
        reason: expect.stringMatching(/cut short/),
      });
      expect(report.totals.removed).toBe(0);
      expect(existsSync(join(item.wt, ".git"))).toBe(true);
      expect(existsSync(join(item.wt, "a.txt"))).toBe(true);
      expect(git(item.wt, "status", "--porcelain")).toBe("");
      expect(hasBranch(item.branch)).toBe(true);

      process.env.PATH = path;
      const later = await sweep();
      expect(entryOf(later.entries, item.folder).action).toBe("removed");
      expect(existsSync(item.wt)).toBe(false);
    },
    SLOW_TEST_MS,
  );

  it(
    "puts runs/ back into a worktree whose removal was cut short",
    async () => {
      const item = merged();
      write(item.wt, "runs/1/log.txt", "log\n");
      slowRemove();

      const { entries } = await sweep(REMOVE_LIMIT_MS);

      expect(entryOf(entries, item.folder).action).toBe("kept");
      expect(readFileSync(join(item.wt, "runs/1/log.txt"), "utf8")).toBe(
        "log\n",
      );
    },
    SLOW_TEST_MS,
  );

  it("reports a worktree that git left half removed", async () => {
    const item = merged();
    const locked = join(item.wt, "node_modules", "dep");
    chmodSync(locked, 0o500);
    readOnly.push(locked);
    write(item.wt, "runs/1/log.txt", "log\n");

    const report = await sweep();

    const entry = entryOf(report.entries, item.folder);
    expect(entry.action).toBe("kept");
    // Not put back into a folder that is no worktree; the report says where.
    expect(
      readFileSync(join(entry.movedTo ?? "", "runs/1/log.txt"), "utf8"),
    ).toBe("log\n");
    expect(entry.reason).toMatch(/half removed/);
    expect(entry.reason).toContain(item.wt);
    expect(report.totals.removed).toBe(0);
    expect(hasBranch(item.branch)).toBe(true);
    // What was saved before the removal began is named.
    expect(entry.saved?.[0]).toMatch(/^refs\/agentbus\/swept\//);
  });

  it("restores nothing when the removal fails without being cut short", async () => {
    const item = merged();
    fakeRemove(`  rm -f "$target/a.txt"
  echo "fatal: refused" >&2
  exit 128`);

    const { entries } = await sweep(REMOVE_LIMIT_MS);

    expect(entryOf(entries, item.folder).action).toBe("kept");
    expect(existsSync(join(item.wt, "a.txt"))).toBe(false);
  });
});

/** The marker of a removal of `folder`, or null when there is none. */
function removalOf(folder: string): { pid: number; moves: string[][] } | null {
  const path = join(trees, `.removing-${folder}.json`);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
}

/** A merged worktree whose ignored `runs/` is moved aside as a whole folder. */
function mergedWithRuns() {
  write(repo, ".git/info/exclude", "runs/\n");
  const item = merged();
  write(item.wt, "runs/1/log.txt", "log\n");
  const files = join(root, "files", item.folder);
  const moves = [[join(item.wt, "runs"), join(files, "runs")]];
  return { ...item, files, moves };
}

/** A removal that git refuses, leaving a folder nothing can be moved into. */
function refuseAndLock(wt: string) {
  readOnly.push(wt);
  fakeRemove(`  chmod 500 "$target"
  echo "fatal: refused" >&2
  exit 128`);
}

describe("applySweep when what was moved aside cannot be moved back", () => {
  it("keeps the marker and says where the files are", async () => {
    const item = mergedWithRuns();
    refuseAndLock(item.wt);

    const { entries } = await sweep(REMOVE_LIMIT_MS);

    const entry = entryOf(entries, item.folder);
    expect(entry.action).toBe("kept");
    expect(entry.movedTo).toBe(item.files);
    expect(readFileSync(join(item.files, "runs/1/log.txt"), "utf8")).toBe(
      "log\n",
    );
    expect(entry.reason).toMatch(/moved back/);
    expect(entry.reason).toContain(item.files);
    // No running writer, so that a repair may take it over.
    expect(removalOf(item.folder)).toMatchObject({
      pid: 0,
      moves: item.moves,
    });

    chmodSync(item.wt, 0o700);
    repairRemovals(trees);
    expect(readFileSync(join(item.wt, "runs/1/log.txt"), "utf8")).toBe("log\n");
    expect(removalOf(item.folder)).toBeNull();
  });

  it("keeps the marker when the move back is refused", async () => {
    const item = mergedWithRuns();
    fakeRemove(`  mkdir -p "$target/runs/1"
  echo "other" > "$target/runs/1/log.txt"
  echo "fatal: refused" >&2
  exit 128`);

    const { entries } = await sweep(REMOVE_LIMIT_MS);

    const entry = entryOf(entries, item.folder);
    expect(entry.action).toBe("kept");
    expect(entry.movedTo).toBe(item.files);
    expect(entry.reason).toMatch(/moved back/);
    expect(removalOf(item.folder)?.moves).toEqual(item.moves);
  });

  it("keeps an item whose earlier removal is not yet undone", async () => {
    const item = mergedWithRuns();
    const path = process.env.PATH;
    refuseAndLock(item.wt);
    await sweep(REMOVE_LIMIT_MS);
    process.env.PATH = path;

    const later = await sweep();

    const entry = entryOf(later.entries, item.folder);
    expect(entry.action).toBe("kept");
    expect(entry.reason).toMatch(/earlier removal/);
    expect(removalOf(item.folder)?.moves).toEqual(item.moves);
  });

  it("keeps the marker when moving aside fails and so does the undo", async () => {
    // `data/` is tracked, so that git lists `data/browser/` on its own.
    write(repo, ".git/info/exclude", "data/browser/\n");
    commit(repo, { "data/keep.txt": "k\n" });
    git(repo, "push", "-q", "origin", "main");
    const item = mergedWithRuns();
    write(repo, ".git/info/exclude", "runs/\ndata/browser/\n");
    write(item.wt, "data/browser/shot.png", "png\n");
    broken.asideFrom = item.wt;
    broken.backFrom = join(root, "files");

    const { entries } = await sweep();

    const entry = entryOf(entries, item.folder);
    expect(entry.action).toBe("kept");
    expect(entry.movedTo).toBe(item.files);
    const moves = removalOf(item.folder)?.moves;
    expect(moves).toHaveLength(2);
    expect(moves).toEqual(
      expect.arrayContaining([
        ...item.moves,
        [join(item.wt, "data/browser"), join(item.files, "data/browser")],
      ]),
    );
  });
});

describe("applySweep cut-short removal with tracked files to restore", () => {
  it(
    "keeps the marker when the tracked files cannot be restored",
    async () => {
      const item = mergedWithRuns();
      const thread = `task:${item.folder.replace("res@task@", "")}`;
      const path = process.env.PATH;
      // As on a full disk.
      slowRemove(`if [ "$1" = checkout-index ]; then
  echo "fatal: No space left on device" >&2
  exit 128
fi`);

      const { entries } = await sweep(REMOVE_LIMIT_MS);

      const entry = entryOf(entries, item.folder);
      expect(entry.action).toBe("kept");
      expect(entry.reason).toMatch(/half removed/);
      expect(entry.movedTo).toBe(item.files);
      expect(removalOf(item.folder)).toMatchObject({
        pid: 0,
        moves: item.moves,
      });
      expect(() => ensureWorktree("res", repo, trees, thread)).toThrow();

      process.env.PATH = path;
      repairRemovals(trees);
      expect(existsSync(join(item.wt, "a.txt"))).toBe(true);
      expect(readFileSync(join(item.wt, "runs/1/log.txt"), "utf8")).toBe(
        "log\n",
      );
      expect(removalOf(item.folder)).toBeNull();
    },
    SLOW_TEST_MS,
  );

  it(
    "restores a worktree whose tracked file was edited during the removal",
    async () => {
      const item = mergedWithRuns();
      const edited = `${item.folder.replace("res@task@", "")}.txt`;
      fakeRemove(`  echo edited > "$target/${edited}"
  rm -f "$target/.git" "$target/a.txt"
  exec sleep 30`);

      const { entries } = await sweep(REMOVE_LIMIT_MS);

      const entry = entryOf(entries, item.folder);
      expect(entry.action).toBe("kept");
      expect(entry.reason).not.toMatch(/half removed/);
      expect(entry.reason).toMatch(/cut short/);
      expect(entry.movedTo).toBeUndefined();
      expect(readFileSync(join(item.wt, edited), "utf8")).toBe("edited\n");
      expect(existsSync(join(item.wt, "a.txt"))).toBe(true);
      expect(readFileSync(join(item.wt, "runs/1/log.txt"), "utf8")).toBe(
        "log\n",
      );
      expect(removalOf(item.folder)).toBeNull();
    },
    SLOW_TEST_MS,
  );
});
