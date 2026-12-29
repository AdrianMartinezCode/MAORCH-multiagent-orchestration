import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SweepPlan } from "../src/adapters/git/sweep-plan.ts";
import { ensureWorktree } from "../src/adapters/git/worktree.ts";
import { SqliteStore } from "../src/adapters/sqlite/sqlite-store.ts";
import { main } from "../src/main/cli-main.ts";
import { gitRepo } from "./git.ts";

// `pnpm cli worktrees [--prune]` (ADR 0051).

let root: string;
let repo: string;
let agents: string;
let db: string;
let path: string | undefined;
const dir = () => join(root, "data", "worktrees");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "worktrees-cli-"));
  repo = gitRepo(join(root, "repo"));
  agents = join(root, "agents");
  mkdirSync(join(agents, "res"), { recursive: true });
  writeFileSync(
    join(agents, "res", "agent.md"),
    "---\nroute: claude-code\nworkspace: repo\nkind: instantiated\n---\nRead.\n",
  );
  db = join(root, "agents.db");
  for (const t of ["idle", "ahead", "busy", "dirty"]) {
    ensureWorktree("res", repo, dir(), t);
  }
  const wt = (t: string) => join(dir(), `res@${t}`);
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, stdio: "pipe" });
  writeFileSync(join(wt("ahead"), "b.txt"), "work\n");
  git(wt("ahead"), "add", ".");
  git(
    wt("ahead"),
    "-c",
    "user.email=t@t",
    "-c",
    "user.name=t",
    "commit",
    "-qm",
    "work",
  );
  writeFileSync(join(wt("dirty"), "a.txt"), "changed\n");
  const store = new SqliteStore(db);
  store.enqueue({
    thread: "busy",
    from: "human",
    to: "res",
    kind: "tell",
    body: "q",
    hops: 0,
  });
  store.close();
  // The CLI runs the real `gh`, so a fake one goes first on PATH.
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh\nif [ "$1" = "pr" ]; then echo '[]'; else echo '{"isPrivate":true}'; fi\n`,
    { mode: 0o755 },
  );
  path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
});
afterEach(() => {
  process.env.PATH = path;
  rmSync(root, { recursive: true, force: true });
});

async function cli(...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main([...args, "--db", db, "--agents", agents], {
    out: (l) => out.push(l),
    err: (l) => err.push(l),
  });
  return { code, out, err };
}

describe("worktrees", () => {
  const FOLDERS = ["res@ahead", "res@busy", "res@dirty", "res@idle"];
  const line = (folder: string) =>
    expect.stringMatching(new RegExp(`^${folder} {2}keep {2}\\S`));

  it("lists each item with its action and reason", async () => {
    const { code, out } = await cli("worktrees");
    expect(code).toBe(0);
    for (const folder of FOLDERS) expect(out).toContainEqual(line(folder));
  });

  it("counts each action in a totals line", async () => {
    const { out } = await cli("worktrees");
    const totals = out.find((l) => l.startsWith("totals:"));
    expect(totals).toBeDefined();
    for (const [action, n] of [
      ["remove", 0],
      ["open-pr", 0],
      ["push-pr", 0],
      ["wait", 0],
      ["keep", 4],
    ] as const) {
      expect(totals).toMatch(
        new RegExp(
          `(?<![\\w-])${action}[ :=]+${n}\\b|\\b${n} ${action}(?![\\w-])`,
        ),
      );
    }
  });

  it("prints the plan as one line of JSON with --json", async () => {
    const { code, out } = await cli("worktrees", "--json");
    expect(code).toBe(0);
    expect(out).toHaveLength(1);
    const plan = JSON.parse(out[0] as string) as SweepPlan;
    expect(plan.items.map((i) => i.folder).sort()).toEqual(FOLDERS);
    expect(plan.repos).toHaveLength(1);
    expect(plan.totals).toEqual({
      remove: 0,
      "open-pr": 0,
      "push-pr": 0,
      wait: 0,
      keep: 4,
    });
  });

  it("reads the worktrees folder given by --worktrees", async () => {
    const other = join(realpathSync(root), "other-trees");
    ensureWorktree("res", repo, other, "elsewhere");
    const { out } = await cli("worktrees", "--worktrees", other, "--json");
    const plan = JSON.parse(out[0] as string) as SweepPlan;
    expect(plan.items.find((i) => i.folder === "res@elsewhere")?.path).toBe(
      join(other, "res@elsewhere"),
    );
  });

  it("lists the plan without writing to the database", async () => {
    const state = () => ({
      bytes: readFileSync(db).toString("base64"),
      mtime: statSync(db).mtimeMs,
    });
    const before = state();
    const { out } = await cli("worktrees");
    expect(out).toContainEqual(expect.stringMatching(/^totals:/));
    expect(state()).toEqual(before);
  });

  it("fails on a database that does not exist, and does not create it", async () => {
    const missing = join(root, "missing.db");
    const code = await main(
      ["worktrees", "--db", missing, "--agents", agents],
      { out: () => {}, err: () => {} },
    );
    expect(code).toBe(1);
    expect(existsSync(missing)).toBe(false);
  });

  it("prunes only idle, clean worktrees with nothing ahead, and their branches", async () => {
    const { code, out } = await cli("worktrees", "--prune");
    expect(code).toBe(0);
    expect(out).toContain("removed  res@idle  (agent/res@idle)");
    expect(out.filter((l) => l.startsWith("kept"))).toHaveLength(3);
    expect(existsSync(join(dir(), "res@idle"))).toBe(false);
    for (const t of ["ahead", "busy", "dirty"]) {
      expect(existsSync(join(dir(), `res@${t}`))).toBe(true);
    }
    const branches = execFileSync("git", ["branch", "--list", "agent/*"], {
      cwd: repo,
      encoding: "utf8",
    });
    expect(branches).not.toContain("agent/res@idle");
    expect(branches).toContain("agent/res@ahead");
  });

  // A commit the agent/ branch does not hold, so only HEAD shows the work.
  function commitOffBranch(thread: string, ...leave: string[]) {
    ensureWorktree("res", repo, dir(), thread);
    const wt = join(dir(), `res@${thread}`);
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: wt, stdio: "pipe" });
    git(...leave);
    writeFileSync(join(wt, "c.txt"), "work\n");
    git("add", ".");
    git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "work");
    return wt;
  }

  it("lists and keeps a commit made on a detached HEAD", async () => {
    const wt = commitOffBranch("detached", "checkout", "--detach");
    expect((await cli("worktrees")).out).toContainEqual(line("res@detached"));
    await cli("worktrees", "--prune");
    expect(existsSync(wt)).toBe(true);
  });

  it("lists and keeps a commit made on a branch the worktree switched to", async () => {
    const wt = commitOffBranch("side", "switch", "-c", "side");
    expect((await cli("worktrees")).out).toContainEqual(line("res@side"));
    await cli("worktrees", "--prune");
    expect(existsSync(wt)).toBe(true);
  });
});
