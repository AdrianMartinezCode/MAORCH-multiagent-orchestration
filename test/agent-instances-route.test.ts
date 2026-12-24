import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listInstances } from "../src/adapters/claude/instances.ts";
import { fsDefinitions } from "../src/adapters/definitions/definitions.ts";
import { ensureWorktree } from "../src/adapters/git/worktree.ts";
import { SqliteStore } from "../src/adapters/sqlite/sqlite-store.ts";
import type { InstanceInfo } from "../src/contract/views.ts";
import { type Stack, startStack } from "../src/main/stack.ts";
import { gitRepo } from "./git.ts";
import { RULES_DIR } from "./prolog.ts";

// `GET /api/agents/:id/instances`: the agent's worktrees, computed apart from
// the details so the drawer opens without waiting for git.

let root: string;
let repo: string;
let agentsDir: string;
let worktreesDir: string;
let store: SqliteStore;
let stack: Stack;
const originalPath = process.env.PATH;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
  }).trim();

const wt = (thread: string) => join(worktreesDir, `coder@${thread}`);

/** An instance worktree of `coder` for `thread`, on its own branch. */
const addWorktree = (thread: string) =>
  ensureWorktree("coder", repo, worktreesDir, thread);

const get = (path: string) =>
  fetch(`http://127.0.0.1:${stack.port}${path}`, {
    headers: { authorization: `Bearer ${stack.token}` },
  });

const instancesBody = async () =>
  (await (await get("/api/agents/coder/instances")).json()) as InstanceInfo[];

/** The sync listing of the same agent, as the route shows it. */
const syncListing = () =>
  listInstances({
    store,
    definitions: fsDefinitions(agentsDir),
    worktreesDir,
    agent: "coder",
  }).map(({ path: _, workspace: __, ...rest }) => rest);

/**
 * Puts a `git` first in PATH that logs its arguments, one line per process,
 * then runs the real one. Returns the log's lines and a way to empty it.
 */
function shimGit(
  opts: {
    /** Shell run before the real git: a `sleep`, or `exit 1` for one subcommand. */
    before?: string;
  } = {},
) {
  const real = execFileSync("sh", ["-c", "command -v git"], {
    encoding: "utf8",
  }).trim();
  const bin = join(root, "shim");
  const log = join(root, "git.log");
  const running = join(root, "git.running");
  mkdirSync(bin, { recursive: true });
  writeFileSync(log, "");
  writeFileSync(running, "");
  // "+" when a process starts and "-" when it ends: the most of them at once.
  writeFileSync(
    join(bin, "git"),
    `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nprintf '+\\n' >> '${running}'\n${opts.before ?? ""}\n'${real}' "$@"\nrc=$?\nprintf -- '-\\n' >> '${running}'\nexit $rc\n`,
  );
  chmodSync(join(bin, "git"), 0o755);
  process.env.PATH = `${bin}:${originalPath}`;
  return {
    lines: () =>
      readFileSync(log, "utf8")
        .split("\n")
        .filter((l) => l !== ""),
    clear: () => writeFileSync(log, ""),
    mostAtOnce: () => {
      let now = 0;
      let most = 0;
      for (const mark of readFileSync(running, "utf8").split("\n")) {
        if (mark === "+") most = Math.max(most, ++now);
        if (mark === "-") now--;
      }
      return most;
    },
  };
}

const forEachRef = (lines: string[]) =>
  lines.filter((l) => /(^| )for-each-ref( |$)/.test(l));

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "instances-route-")));
  repo = gitRepo(join(root, "repo"));
  agentsDir = join(root, "agents");
  worktreesDir = join(root, "data", "worktrees");
  mkdirSync(join(agentsDir, "coder"), { recursive: true });
  writeFileSync(
    join(agentsDir, "coder", "agent.md"),
    "---\nroute: claude-code\nmodel: sonnet\nworkspace: repo\nkind: instantiated\n---\nYou are coder.\n",
  );
  store = new SqliteStore(join(root, "agents.db"));
  stack = await startStack({
    store,
    agentsDir,
    rulesDir: RULES_DIR,
    port: 0,
    models: () => {
      throw new Error("no model calls in this test");
    },
    claude: { worktreesDir },
  });
});

afterEach(async () => {
  process.env.PATH = originalPath;
  await stack.close();
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe("GET /api/agents/:id/instances", () => {
  it("lists what the sync listing lists, without path and workspace, in its order", async () => {
    addWorktree("clean");
    addWorktree("dirty");
    writeFileSync(join(wt("dirty"), "new.txt"), "untracked\n");
    addWorktree("ahead");
    git(wt("ahead"), "commit", "--allow-empty", "-qm", "work");
    // A branch deleted after its worktree was made: ahead is unknown.
    addWorktree("gone");
    git(wt("gone"), "checkout", "--detach", "-q");
    git(repo, "branch", "-D", "agent/coder@gone");
    // A folder that is no worktree at all: git cannot read it.
    mkdirSync(wt("plain"), { recursive: true });

    const expected = syncListing();
    const by = (thread: string) => expected.find((i) => i.thread === thread);
    expect(expected).toHaveLength(5);
    expect(by("dirty")?.dirty).toBe(true);
    expect(by("clean")?.dirty).toBe(false);
    expect(by("ahead")?.ahead).toBe(1);
    expect(by("gone")?.ahead).toBeNull();

    const res = await get("/api/agents/coder/instances");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual(expected);
    for (const item of body as Record<string, unknown>[]) {
      expect(item).not.toHaveProperty("path");
      expect(item).not.toHaveProperty("workspace");
    }
  });

  it("answers an empty array for an agent without worktrees", async () => {
    const res = await get("/api/agents/coder/instances");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it("spawns no git process for the agent details, and some for the instances", async () => {
    addWorktree("one");
    addWorktree("two");
    const shim = shimGit();

    const details = await get("/api/agents/coder");
    expect(details.status).toBe(200);
    expect(shim.lines()).toEqual([]);

    const instances = await get("/api/agents/coder/instances");
    expect(instances.status).toBe(200);
    expect(shim.lines().length).toBeGreaterThan(0);
  });

  it("runs one computation for requests that arrive while it runs", async () => {
    addWorktree("one");
    addWorktree("two");
    const shim = shimGit();

    const alone = await instancesBody();
    expect(alone).toHaveLength(2);
    const single = forEachRef(shim.lines()).length;
    expect(single).toBe(1);

    shim.clear();
    const [a, b] = await Promise.all([instancesBody(), instancesBody()]);
    expect(a).toEqual(b);
    expect(a).toEqual(alone);
    expect(forEachRef(shim.lines()).length).toBe(single);
  });

  it("asks git once per repo for the needed branches only, without a rev-list per worktree", async () => {
    addWorktree("one");
    addWorktree("two");
    addWorktree("three");
    git(repo, "branch", "unrelated-branch");
    const shim = shimGit();

    const body = await instancesBody();
    expect(body.map((i) => i.ahead)).toEqual([0, 0, 0]);

    const lines = shim.lines();
    const refs = forEachRef(lines);
    expect(refs).toHaveLength(1);
    expect(refs[0]).toContain("ahead-behind:HEAD");
    for (const t of ["one", "two", "three"]) {
      expect(refs[0]).toContain(`agent/coder@${t}`);
    }
    expect(refs[0]).not.toContain("unrelated-branch");
    expect(lines.filter((l) => l.includes("rev-list"))).toEqual([]);
  });

  it("runs at most four git processes at once, however many worktrees there are", async () => {
    for (let i = 0; i < 12; i++) addWorktree(`w${i}`);
    const shim = shimGit({ before: "sleep 0.05" });

    expect(await instancesBody()).toHaveLength(12);
    // 12 status calls and one for-each-ref were asked; they queued behind four.
    expect(shim.lines().length).toBe(13);
    expect(shim.mostAtOnce()).toBe(4);
  });

  it("falls back to one rev-list per worktree when for-each-ref fails", async () => {
    addWorktree("one");
    addWorktree("two");
    git(wt("two"), "commit", "--allow-empty", "-qm", "work");
    git(wt("one"), "checkout", "--detach", "-q");
    git(repo, "branch", "-D", "agent/coder@one");
    const expected = syncListing();
    expect(expected.map((i) => i.ahead).sort()).toEqual([1, null]);
    const shim = shimGit({
      before: 'case "$*" in *for-each-ref*) exit 1;; esac',
    });

    expect(await instancesBody()).toEqual(expected);
    expect(shim.lines().filter((l) => l.includes("rev-list"))).toHaveLength(2);
  });

  it("answers 404 with an error for an unknown agent", async () => {
    const res = await get("/api/agents/ghost/instances");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });
});
