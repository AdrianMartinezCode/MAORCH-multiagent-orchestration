import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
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
import {
  ensureWorktree,
  repairRemovals,
} from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// Restoring tracked files after a removal: a file is restored only when its
// whole content is back.

const DAY = 24 * 60 * 60 * 1000;
const REMOVE_LIMIT_MS = 1500;
const SLOW_TEST_MS = 45_000;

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
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-restore-")));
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
  process.env.PATH = oldPath;
  const called = existsSync(marker);
  store.close();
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
  return { wt, folder, id, thread: `task:${id}` };
}

const realGit = () =>
  execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();

/**
 * Puts a `git` first on PATH that runs `body` instead of `worktree remove`,
 * with `$target` the folder; everything else goes to the real git, unless
 * `others` takes it first.
 */
function fakeRemove(body: string, others = "") {
  const real = realGit();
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

/**
 * A `checkout-index` that leaves `a.txt` short where it wrote it (under its
 * `--prefix`, or in the current folder) and then exits with `code`.
 */
const shortCheckout = (code: number) => `if [ "$1" = checkout-index ]; then
  "${realGit()}" "$@"
  prefix=
  for arg; do
    case "$arg" in --prefix=*) prefix="\${arg#--prefix=}" ;; esac
  done
  if [ -f "\${prefix}a.txt" ]; then printf hel > "\${prefix}a.txt"; fi
  exit ${code}
fi`;

const markerOf = (folder: string) => join(trees, `.removing-${folder}.json`);

/** The marker a dead process left of its removal of the item. */
function mark(item: { wt: string; folder: string }) {
  const removal = {
    pid: 0,
    repo: join(repo, ".git"),
    path: item.wt,
    moves: [],
  };
  writeFileSync(markerOf(item.folder), JSON.stringify(removal));
}

/** The temporary checkout folders left next to the worktrees. */
const leftovers = () =>
  readdirSync(trees).filter((name) => name.startsWith(".restore-"));

/** With the short checkout still on PATH: nothing counts as restored. */
function expectNotRestored(item: ReturnType<typeof merged>) {
  expect(existsSync(markerOf(item.folder))).toBe(true);
  expect(existsSync(join(item.wt, "a.txt"))).toBe(false);
  expect(() => ensureWorktree("res", repo, trees, item.thread)).toThrow();
  expect(existsSync(join(item.wt, "a.txt"))).toBe(false);
  expect(leftovers()).toEqual([]);
}

/** Without the shim, a repair restores the whole file. */
function expectRepairedLater(item: ReturnType<typeof merged>) {
  repairRemovals(trees);
  expect(readFileSync(join(item.wt, "a.txt"), "utf8")).toBe("hello\n");
  expect(existsSync(markerOf(item.folder))).toBe(false);
  expect(ensureWorktree("res", repo, trees, item.thread)).toBe(item.wt);
}

const SHORT_CHECKOUTS = [
  { outcome: "fails", code: 128 },
  { outcome: "reports success", code: 0 },
];

describe("applySweep cut-short removal with a checkout that writes short", () => {
  it.each(SHORT_CHECKOUTS)(
    "keeps the item half removed when a checkout that $outcome leaves a file short",
    async ({ code }) => {
      const item = merged();
      const path = process.env.PATH;
      slowRemove(shortCheckout(code));

      const { entries } = await sweep(REMOVE_LIMIT_MS);

      const entry = entries.find((e) => e.folder === item.folder);
      expect(entry?.action).toBe("kept");
      expect(entry?.reason).toMatch(/half removed/);
      expect(entry?.reason).toContain(item.wt);
      expectNotRestored(item);

      process.env.PATH = path;
      expectRepairedLater(item);
    },
    SLOW_TEST_MS,
  );
});

describe("repair of a dead process's removal", () => {
  it.each(SHORT_CHECKOUTS)(
    "keeps the marker when a checkout that $outcome leaves a file short",
    ({ code }) => {
      const item = merged();
      rmSync(join(item.wt, "a.txt"));
      mark(item);
      const path = process.env.PATH;
      fakeRemove("  :", shortCheckout(code));

      repairRemovals(trees);
      expectNotRestored(item);

      process.env.PATH = path;
      expectRepairedLater(item);
    },
  );

  it("restores a missing file and leaves an edited tracked file as it is", () => {
    const item = merged();
    write(item.wt, `${item.id}.txt`, "edited\n");
    rmSync(join(item.wt, "a.txt"));
    mark(item);

    repairRemovals(trees);

    expect(readFileSync(join(item.wt, `${item.id}.txt`), "utf8")).toBe(
      "edited\n",
    );
    expectRepairedLater(item);
  });

  it("repairs a worktree whose .git file was left empty", () => {
    const item = merged();
    write(item.wt, ".git", "");
    rmSync(join(item.wt, "a.txt"));
    mark(item);

    repairRemovals(trees);

    expect(existsSync(markerOf(item.folder))).toBe(false);
    expect(readFileSync(join(item.wt, "a.txt"), "utf8")).toBe("hello\n");
    expect(git(item.wt, "status", "--porcelain")).toBe("");
  });

  it("restores a symlink, an executable and a nested file as they were", () => {
    symlinkSync("a.txt", join(repo, "link"));
    write(repo, "run.sh", "#!/bin/sh\n");
    chmodSync(join(repo, "run.sh"), 0o755);
    commit(repo, { "dir/sub/f.txt": "nested\n" });
    git(repo, "push", "-q", "origin", "main");
    const item = merged();
    for (const name of ["link", "run.sh", "dir"]) {
      rmSync(join(item.wt, name), { recursive: true });
    }
    mark(item);

    repairRemovals(trees);

    expect(lstatSync(join(item.wt, "link")).isSymbolicLink()).toBe(true);
    expect(readlinkSync(join(item.wt, "link"))).toBe("a.txt");
    expect(lstatSync(join(item.wt, "run.sh")).mode & 0o100).toBe(0o100);
    expect(readFileSync(join(item.wt, "run.sh"), "utf8")).toBe("#!/bin/sh\n");
    expect(readFileSync(join(item.wt, "dir/sub/f.txt"), "utf8")).toBe(
      "nested\n",
    );
    expect(git(item.wt, "status", "--porcelain")).toBe("");
    expect(existsSync(markerOf(item.folder))).toBe(false);
    expect(leftovers()).toEqual([]);
  });

  it("accepts files that line endings or a filter change on checkout", () => {
    git(repo, "config", "filter.up.clean", "tr A-Z a-z");
    git(repo, "config", "filter.up.smudge", "tr a-z A-Z");
    commit(repo, {
      ".gitattributes": "crlf.txt text eol=crlf\nup.txt filter=up\n",
      "crlf.txt": "one\ntwo\n",
      "up.txt": "low\n",
    });
    git(repo, "push", "-q", "origin", "main");
    const item = merged();
    // `.gitattributes` too: a removal may delete it with the files it rules.
    for (const name of [".gitattributes", "crlf.txt", "up.txt"]) {
      rmSync(join(item.wt, name));
    }
    mark(item);

    repairRemovals(trees);

    expect(readFileSync(join(item.wt, "crlf.txt"), "utf8")).toBe(
      "one\r\ntwo\r\n",
    );
    expect(readFileSync(join(item.wt, "up.txt"), "utf8")).toBe("LOW\n");
    expect(existsSync(markerOf(item.folder))).toBe(false);
  });

  it("writes nothing through a symlink that replaced a tracked folder", () => {
    commit(repo, { "dir/sub/f.txt": "nested\n" });
    git(repo, "push", "-q", "origin", "main");
    const item = merged();
    const outside = join(root, "outside");
    mkdirSync(outside);
    rmSync(join(item.wt, "dir"), { recursive: true });
    symlinkSync(outside, join(item.wt, "dir"));
    mark(item);

    repairRemovals(trees);

    expect(readdirSync(outside)).toEqual([]);
    expect(existsSync(markerOf(item.folder))).toBe(true);
    expect(leftovers()).toEqual([]);
  });
});
