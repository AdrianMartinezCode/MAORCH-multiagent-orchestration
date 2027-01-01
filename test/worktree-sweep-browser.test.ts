import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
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
import type { SweepEntry } from "../src/core/worktree/domain/model/sweep-report.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// A worktree's `data/browser/` (screenshots) moves to the files folder, so that
// it does not keep the worktree.

const DAY = 24 * 60 * 60 * 1000;
const REMOVE_LIMIT_MS = 1500;
// Longer than the slow removal below, so that a missing limit fails on an
// assertion and not on the test's own timeout.
const SLOW_TEST_MS = 45_000;
const PNG = "data/browser/a.png";

let root: string;
let origin: string;
let repo: string;
let agents: string;
let trees: string;
let files: string;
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
  changes: Record<string, string>,
  message = "work",
): string {
  for (const [path, text] of Object.entries(changes)) write(cwd, path, text);
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", message, "--allow-empty");
  return git(cwd, "rev-parse", "HEAD");
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-browser-")));
  origin = join(root, "origin.git");
  repo = join(root, "repo");
  agents = join(root, "agents");
  trees = join(root, "worktrees");
  files = join(root, "files");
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
  commit(repo, { "a.txt": "hello\n", ".gitignore": "data/\n" }, "init");
  git(repo, "push", "-q", "origin", "main");
  write(
    agents,
    "res/agent.md",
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

const gh: Gh = async (args) =>
  JSON.stringify(args[0] === "repo" ? { isPrivate: true } : []);

const now = () => Date.now() + 30 * DAY;

const plan = () =>
  planSweep({
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: trees,
    gh,
    fetch: true,
    now,
    readProcesses: noProcesses,
  });

/** Plans and applies, with the removal limit of the test when given. */
async function sweep(removeTimeoutMs?: number) {
  return applySweep(
    {
      ...sweepPorts(store),
      gh,
      filesDir: files,
      report: new FsSweepReportRepository(root),
      now,
      readProcesses: noProcesses,
      ...(removeTimeoutMs !== undefined && { removeTimeoutMs }),
    },
    await plan(),
  );
}

/** A done, merged worktree with a screenshot in `data/browser/`. */
function merged({ screenshot = true } = {}) {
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
  if (screenshot) write(wt, PNG, "png\n");
  const folder = `res@task@${id}`;
  return { wt, folder, branch: `agent/${folder}` };
}

const itemOf = async (folder: string) =>
  (await plan()).items.find((i) => i.folder === folder);

/**
 * Puts a `git` first on PATH that runs `body` instead of `worktree remove`,
 * with `$target` the folder; everything else goes to the real git.
 */
function fakeRemove(body: string) {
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
exec "${real}" "$@"
`,
  );
  chmodSync(join(bin, "git"), 0o755);
  process.env.PATH = `${bin}:${process.env.PATH}`;
}

function entryOf(entries: SweepEntry[], folder: string): SweepEntry {
  const entry = entries.find((e) => e.folder === folder);
  if (!entry) throw new Error(`no entry ${folder}`);
  return entry;
}

describe("the sweep and data/browser/", () => {
  it("plans to remove a worktree that only holds data/browser/", async () => {
    const item = merged();

    expect(await itemOf(item.folder)).toMatchObject({
      action: "remove",
      moveRuns: true,
    });
  });

  it("moves data/browser/ to the files folder and removes the worktree", async () => {
    const item = merged();

    const { entries } = await sweep();

    const entry = entryOf(entries, item.folder);
    expect(entry.action).toBe("removed");
    expect(existsSync(item.wt)).toBe(false);
    expect(readFileSync(join(files, item.folder, PNG), "utf8")).toBe("png\n");
    expect(entry.movedTo).toBe(join(files, item.folder));
  });

  it.each([
    ["data/other.db", "data/other.db"],
    ["data/__pycache__/x", "data/__pycache__"],
    ["data/build/x", "data/build"],
  ])("keeps a worktree with %s beside data/browser/", async (path, named) => {
    const item = merged();
    write(item.wt, path, "x\n");

    const planned = await itemOf(item.folder);

    expect(planned?.action).toBe("keep");
    expect(planned?.reason).toContain(named);
    expect(planned?.reason).not.toContain("data/browser");
  });

  it("keeps a worktree whose data/browser is a symlink", async () => {
    const item = merged({ screenshot: false });
    write(root, "elsewhere/a.png", "png\n");
    mkdirSync(join(item.wt, "data"));
    symlinkSync(join(root, "elsewhere"), join(item.wt, "data/browser"));

    expect((await itemOf(item.folder))?.action).toBe("keep");
  });

  it("puts data/browser/ back when git refuses the removal", async () => {
    const item = merged();
    fakeRemove(`  echo "fatal: refused" >&2
  exit 128`);

    const { entries } = await sweep();

    expect(entryOf(entries, item.folder)).toMatchObject({
      action: "kept",
      reason: expect.stringMatching(/refused/),
    });
    expect(readFileSync(join(item.wt, PNG), "utf8")).toBe("png\n");
  });

  it(
    "puts data/browser/ back when the removal is cut short",
    async () => {
      const item = merged();
      fakeRemove(`  rm -f "$target/.git" "$target/a.txt"
  exec sleep 30`);

      const { entries } = await sweep(REMOVE_LIMIT_MS);

      expect(entryOf(entries, item.folder)).toMatchObject({
        action: "kept",
        reason: expect.stringMatching(/cut short/),
      });
      expect(readFileSync(join(item.wt, PNG), "utf8")).toBe("png\n");
    },
    SLOW_TEST_MS,
  );

  it("never overwrites an earlier data/browser/ in the files folder", async () => {
    const item = merged();
    write(join(files, item.folder), PNG, "earlier\n");

    const { entries } = await sweep();

    const second = join(files, `${item.folder}-2`);
    expect(entryOf(entries, item.folder).movedTo).toBe(second);
    expect(readFileSync(join(second, PNG), "utf8")).toBe("png\n");
    expect(readFileSync(join(files, item.folder, PNG), "utf8")).toBe(
      "earlier\n",
    );
  });
});
