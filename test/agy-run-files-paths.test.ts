// No Bash path may reach data/antigravity, where agy's run files hold the turn
// token: not by `..`, not by a glob, not from a worktree inside data/. Both
// gates, POST /gate and POST /gate/antigravity.
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsAgent as Agent } from "../src/adapters/definitions/agents.ts";
import { createApp } from "../src/adapters/http/app.ts";
import { EventBus } from "../src/adapters/memory/event-bus.ts";
import { SqliteStore } from "../src/adapters/sqlite/sqlite-store.ts";
import { systemIds } from "../src/adapters/system/ids.ts";
import { TurnRegistry } from "../src/core/app/turns.ts";
import { systemClock } from "./clock.ts";
import { prolog } from "./prolog.ts";

const PORT = 7777;
const BASE = `http://127.0.0.1:${PORT}`;
const FIELDS = "workspace: repo\nbash: [ls, git status]";

let root: string;
let wt: string;
let store: SqliteStore;
let turns: TurnRegistry;
let app: Hono;
let dirs: { coder: string; agy: string };

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "agy-run-files-test-")));
  wt = join(root, "data", "worktrees", "w");
  const config = join(root, "data", "antigravity", "builder", ".agents");
  mkdirSync(config, { recursive: true });
  writeFileSync(join(config, "mcp_config.json"), "{}\n");
  for (const base of [wt, root]) {
    for (const dir of ["src/data", "src/antigravity", "test/fixtures/data"]) {
      mkdirSync(join(base, dir), { recursive: true });
    }
  }
  store = new SqliteStore(join(root, "agents.db"));
  const agentsDir = join(root, "agents");
  const define = (name: string, frontmatter: string) => {
    const dir = join(agentsDir, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "agent.md"), `---\n${frontmatter}\n---\nCode.\n`);
    return dir;
  };
  define("planner", "route: claude-code");
  dirs = {
    coder: define("coder", `route: claude-code\n${FIELDS}`),
    agy: define(
      "agy",
      `runner: antigravity-cli\nmodel: gemini-3-pro\n${FIELDS}`,
    ),
  };
  turns = new TurnRegistry(systemIds);
  app = createApp({
    ids: systemIds,
    clock: systemClock,
    store,
    agentsDir,
    token: "page-token",
    port: PORT,
    events: new EventBus(),
    turns,
    ...prolog(agentsDir),
  });
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

const open = (to: keyof typeof dirs, workdir: string) =>
  turns.open({
    agent: new Agent({ dir: dirs[to] }),
    message: store.enqueue({
      thread: "t1",
      from: "planner",
      to,
      kind: "tell",
      body: "fix it",
      hops: 1,
    }),
    workdir,
  });

const post = (url: string, token: string, body: unknown) =>
  app.request(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });

/** POST /gate: coder's Bash call from `workdir`. */
const claudeBash = async (line: string, workdir: string) => {
  const res = await post(`${BASE}/gate`, open("coder", workdir).token, {
    tool_name: "Bash",
    tool_input: { command: line },
    tool_use_id: "t1",
  });
  const out = (await res.json()) as {
    hookSpecificOutput: { permissionDecision: string };
  };
  return out.hookSpecificOutput.permissionDecision;
};

/** POST /gate/antigravity: agy's run_command from `workdir`. */
const agyBash = async (line: string, workdir: string) => {
  const { token } = open("agy", workdir);
  const res = await post(`${BASE}/gate/antigravity`, token, {
    toolCall: {
      id: "t1",
      name: "run_command",
      args: { CommandLine: line, WaitMsBeforeAsync: 500 },
    },
    conversationId: "c",
    rootConversationId: "c",
    cwd: workdir,
  });
  return ((await res.json()) as { decision: string }).decision;
};

const audits = (agent: string) =>
  store
    .log()
    .flatMap((r) => (r.type === "audit" ? [r.entry] : []))
    .filter((e) => e.agent === agent);

const decided = (decision: string, rule: string) => [
  expect.objectContaining({ decision, rule }),
];

describe("Bash paths to data/antigravity", () => {
  it.each([
    "ls ../../antigravity/builder/.agents/mcp_config.json",
    "ls ../../antigravity",
    "ls ./../.././antigravity/x",
    "ls data/worktrees/../antigravity/x",
    "ls data/antigr*/x",
    "ls ../../antigr*",
    "ls ../../*/builder",
    "ls ../../*",
    "ls ../../../data/antigrav?ty",
    "ls ../../[a]ntigravity",
    "ls ../../antigr{a,}vity/x",
    "ls ../../$X/builder",
    "ls --file=../../antigr*",
    "ls -f../../antigr*",
    "ls <tmproot>/data/antigr*",
    "git status ../antigravity",
  ])("denies coder, in a worktree: %s", async (line) => {
    expect(await claudeBash(line.replace("<tmproot>", root), wt)).toBe("deny");
    expect(audits("coder")).toEqual(decided("deny", "secret_path/1"));
  });

  it.each([
    "ls ../../antigravity",
    "ls ../../antigr*",
    "git status ../antigravity",
  ])("denies agy, in a worktree: %s", async (line) => {
    expect(await agyBash(line, wt)).toBe("deny");
    expect(audits("agy")).toEqual(decided("deny", "secret_path/1"));
  });

  it.each(["ls data/antigr*/x", "ls */antigravity", "ls da*/antigr*"])(
    "denies coder, at the repo root: %s",
    async (line) => {
      expect(await claudeBash(line, root)).toBe("deny");
      expect(audits("coder")).toEqual(decided("deny", "secret_path/1"));
    },
  );

  it.each([
    "ls src/*",
    "ls src/*/*.ts",
    "ls *.ts",
    "ls ../w/src",
    "ls ../../worktrees/w",
    "ls src/data/x",
    "ls src/antigravity",
    // Text with spaces is no path to them, whatever `$`, braces or `*` it holds.
    'git status "costs $5 / $10"',
    'git status "use {a} / {b} here"',
  ])("still allows coder, in a worktree: %s", async (line) => {
    expect(await claudeBash(line, wt)).toBe("allow");
    expect(audits("coder")).toEqual(decided("allow", "bash_allowed/2"));
  });

  it.each(["ls src/*/*.ts", "ls test/fixtures/data/*"])(
    "still allows coder, at the repo root: %s",
    async (line) => {
      expect(await claudeBash(line, root)).toBe("allow");
      expect(audits("coder")).toEqual(decided("allow", "bash_allowed/2"));
    },
  );
});
