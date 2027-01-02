// Adapters that read a plugin's agents through the agent repository, not the
// core `agents/` folder alone (ADR 0154): the metrics rows, an agent's details,
// the worktree instances and the CLI's `send`. Plugin agents are
// `<plugin>.<name>`; the fixture is `test/fixtures/plugins/audio`.

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../src/adapters/out/system/ids.ts";
import type { MetricsResult } from "../src/core/metrics/domain/model/metrics-rollup.ts";
import type { PluginRoot } from "../src/core/plugin/domain/model/plugin-root.ts";
import { FsPluginEntryRepository } from "../src/features/plugins/adapters/out/fs/fs-plugin-entry.repository.ts";
import { main } from "../src/main/cli-main.ts";
import { systemClock } from "./clock.ts";
import { gitRepo } from "./git.ts";
import { pluginRepo, tempHome } from "./plugins-repo.ts";
import { prolog } from "./prolog.ts";
import { fsProject } from "./support/agents.ts";
import { createApp } from "./support/app.ts";
import { enqueue } from "./support/messages.ts";
import { storeOldPlan } from "./support/plans.ts";
import { seedTask } from "./support/seed-task.ts";
import { syncPluginShapes } from "./support/tasks.ts";
import { listInstances } from "./support/worktrees.ts";

const FIXTURE = join(
  import.meta.dirname,
  "fixtures",
  "plugins",
  "audio",
  ".agentbus",
);
const BASE = "http://127.0.0.1:7777";

let root: string;
let store: SqliteDatabase;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "plugin-agents-adapters-"));
  store = new SqliteDatabase(":memory:");
});

afterEach(() => {
  vi.useRealTimers();
  store.close();
  rmSync(root, { recursive: true, force: true });
});

/**
 * A copy of the audio plugin as `<root>/audio-repo/.agentbus`, and its root;
 * `git` makes the repo a git repo with one commit, to make worktrees from.
 */
function audioRepo(opts: { git?: boolean } = {}): {
  repo: string;
  plugin: PluginRoot;
} {
  const repo = join(root, "audio-repo");
  if (opts.git) gitRepo(repo);
  else mkdirSync(repo, { recursive: true });
  cpSync(FIXTURE, join(repo, ".agentbus"), { recursive: true });
  return {
    repo,
    plugin: {
      definitionsDir: join(repo, ".agentbus"),
      repoDir: repo,
      serverRoot: root,
    },
  };
}

/** The server's `agents/` folder, empty: only the plugin has agents. */
function coreAgents(): string {
  const agentsDir = join(root, "agents");
  mkdirSync(agentsDir, { recursive: true });
  return agentsDir;
}

/** An app whose definitions know `plugin`, and a getter for its JSON. */
function appWith(plugin: PluginRoot) {
  const agentsDir = coreAgents();
  const app = createApp({
    ids: systemIds,
    clock: systemClock,
    store,
    agentsDir,
    token: "test-token",
    port: 7777,
    project: fsProject(agentsDir, [plugin]),
    ...prolog(agentsDir),
  });
  return async <T>(path: string): Promise<T> =>
    (await (
      await app.request(`${BASE}${path}`, {
        headers: { authorization: "Bearer test-token" },
      })
    ).json()) as T;
}

describe("GET /api/metrics?by=agent", () => {
  it("gives a plugin agent's row the model it is configured with", async () => {
    const { plugin } = audioRepo();
    const get = appWith(plugin);
    const msg = enqueue(store, {
      thread: "t1",
      from: "human",
      to: "audio.mixer",
      kind: "tell",
      body: "Hi",
      hops: 0,
    });
    store.claimNext(msg.to);
    store.turns.save(
      {
        messageId: msg.id,
        agent: msg.to,
        outputText: "ok",
        toolCalls: [],
        metrics: {
          inputTokens: 1,
          cachedTokens: 0,
          outputTokens: 1,
          durationMs: 10,
        },
      },
      [],
    );
    store.complete(msg.id);
    const { rows } = await get<MetricsResult>("/api/metrics?by=agent");
    expect(rows.find((r) => r.key === "audio.mixer")?.configured).toBe(
      "sonnet",
    );
  });
});

describe("GET /api/agents/:id workflows", () => {
  type Details = { workflows: string[] };

  it("lists the workflows its team attaches to a plugin agent", async () => {
    const { plugin } = audioRepo();
    syncPluginShapes(store, fsProject(coreAgents(), [plugin]), [plugin]);
    const get = appWith(plugin);
    expect((await get<Details>("/api/agents/audio.mixer")).workflows).toEqual([
      "audio.change",
    ]);
  });

  it("lists the workflows attached to the agent itself", async () => {
    const { plugin, repo } = audioRepo();
    writeFileSync(
      join(repo, ".agentbus", "agents", "reviewer", "agent.md"),
      "---\nname: Reviewer\nrunner: claude-sdk\nmodel: sonnet\nworkspace: .\nworkflows: [change]\n---\nYou review.\n",
    );
    syncPluginShapes(store, fsProject(coreAgents(), [plugin]), [plugin]);
    const get = appWith(plugin);
    expect(
      (await get<Details>("/api/agents/audio.reviewer")).workflows,
    ).toEqual(["audio.change"]);
  });

  it("finds a plugin agent's team when its agent.md does not load", async () => {
    const { plugin, repo } = audioRepo();
    writeFileSync(
      join(repo, ".agentbus", "agents", "reviewer", "agent.md"),
      "---\nrunner: nonsense\n---\nBroken.\n",
    );
    syncPluginShapes(store, fsProject(coreAgents(), [plugin]), [plugin]);
    const get = appWith(plugin);
    const details = await get<Details & { definition: { error?: string } }>(
      "/api/agents/audio.reviewer",
    );
    expect(details.definition.error).toBeDefined();
    expect(details.workflows).toEqual(["audio.change"]);
  });
});

describe("listInstances of a plugin agent's worktrees", () => {
  const worktreesDir = () => join(root, "data", "worktrees");
  const instances = (plugin: PluginRoot) => {
    const agentsDir = coreAgents();
    return listInstances({
      store,
      specs: fsProject(agentsDir, [plugin]).agents.all(),
      worktreesDir: worktreesDir(),
    });
  };

  it("resolves the workspace of a clean idle worktree", async () => {
    const { repo, plugin } = audioRepo({ git: true });
    ensureWorktree("audio.mixer", repo, worktreesDir(), "idle");
    const [found, ...more] = await instances(plugin);
    expect(more).toEqual([]);
    expect(found).toMatchObject({
      agent: "audio.mixer",
      workspace: repo,
      ahead: 0,
      dirty: false,
      pending: 0,
      kept: false,
    });
  });

  it("still keeps one with uncommitted changes, pending work or commits ahead", async () => {
    const { repo, plugin } = audioRepo({ git: true });
    for (const t of ["dirty", "busy", "ahead"]) {
      ensureWorktree("audio.mixer", repo, worktreesDir(), t);
    }
    writeFileSync(join(worktreesDir(), "audio.mixer@dirty", "x.txt"), "x\n");
    enqueue(store, {
      thread: "busy",
      from: "human",
      to: "audio.mixer",
      kind: "tell",
      body: "q",
      hops: 0,
    });
    const ahead = join(worktreesDir(), "audio.mixer@ahead");
    writeFileSync(join(ahead, "b.txt"), "work\n");
    execFileSync("git", ["add", "."], { cwd: ahead });
    execFileSync(
      "git",
      ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "work"],
      { cwd: ahead },
    );
    const by = Object.fromEntries(
      (await instances(plugin)).map((i) => [
        i.thread,
        [i.dirty, i.pending, i.ahead],
      ]),
    );
    expect(by).toEqual({
      dirty: [true, 0, 0],
      busy: [false, 1, 0],
      ahead: [false, 0, 1],
    });
  });

  it("gives workspace null to an agent whose definition does not load", async () => {
    const { repo, plugin } = audioRepo({ git: true });
    writeFileSync(
      join(repo, ".agentbus", "agents", "reviewer", "agent.md"),
      "---\nrunner: nonsense\n---\nBroken.\n",
    );
    ensureWorktree("audio.reviewer", repo, worktreesDir(), "idle");
    const [found] = await instances(plugin);
    expect(found).toMatchObject({
      agent: "audio.reviewer",
      workspace: null,
      ahead: null,
    });
  });
});

describe("pnpm cli with a registered plugin", () => {
  let home: { home: string; drop: () => void };
  let savedHome: string | undefined;

  beforeEach(() => {
    home = tempHome();
    savedHome = process.env.HOME;
    process.env.HOME = home.home;
    mkdirSync(join(root, "data"), { recursive: true });
    const helper = join(coreAgents(), "helper");
    mkdirSync(helper, { recursive: true });
    writeFileSync(join(helper, "agent.md"), "---\nmodel: m1\n---\nHelp.\n");
  });

  afterEach(() => {
    if (savedHome === undefined) delete process.env.HOME;
    else process.env.HOME = savedHome;
    home.drop();
  });

  /** Registers the audio plugin in the registry file next to the database. */
  const register = () => {
    const repo = pluginRepo(home.home);
    new FsPluginEntryRepository(join(root, "data", "plugins.json")).write([
      {
        id: "audio",
        path: repo,
        enabled: true,
        trustedHash: "",
        workspaces: [repo],
        addedAt: "2026-12-18T00:00:00.000Z",
      },
    ]);
    return repo;
  };

  async function cli(...args: string[]) {
    const out: string[] = [];
    const err: string[] = [];
    const code = await main(
      [
        ...args,
        "--db",
        join(root, "data", "agents.db"),
        "--agents",
        join(root, "agents"),
      ],
      { out: (l) => out.push(l), err: (l) => err.push(l) },
    );
    return { code, out, err };
  }

  const send = (to: string) => cli("send", to, "hello");

  it("accepts an agent of a registered plugin", async () => {
    register();
    const { code, out, err } = await send("audio.mixer");
    expect(err).toEqual([]);
    expect(code).toBe(0);
    expect(out[0]).toMatch(/ {2}thread t-/);
  });

  it("rejects an agent the registered plugin does not have", async () => {
    register();
    const { code, err } = await send("audio.nobody");
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("unknown agent 'audio.nobody'");
  });

  it("works without a registry file: core's agents in, plugin agents out", async () => {
    expect((await send("helper")).code).toBe(0);
    const { code, err } = await send("audio.mixer");
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("unknown agent 'audio.mixer'");
  });

  it("lists the plugin's workflows, and who names them, in `workflows`", async () => {
    const repoDir = register();
    const db = new SqliteDatabase(join(root, "data", "agents.db"));
    const plugin = {
      definitionsDir: join(repoDir, ".agentbus"),
      repoDir,
      serverRoot: root,
    };
    syncPluginShapes(db, fsProject(coreAgents(), [plugin]), [plugin]);
    db.close();
    const { code, out } = await cli("workflows", "--json");
    expect(code).toBe(0);
    const { workflows, unresolved } = JSON.parse(out.join("\n"));
    expect(workflows).toContainEqual(
      expect.objectContaining({
        name: "audio.change",
        attachedBy: ["team:audio.dev"],
      }),
    );
    expect(unresolved).toEqual([]);
  });

  it("keeps core working, with one warning, when the registry file is corrupt", async () => {
    writeFileSync(join(root, "data", "plugins.json"), "{");
    const team = join(root, "teams", "dev");
    mkdirSync(team, { recursive: true });
    writeFileSync(
      join(team, "team.md"),
      "---\nname: Dev\ndescription: Builds\nlead: helper\nmembers: [helper]\n---\nRoute.\n",
    );
    const workflows = await cli("workflows", "--json");
    expect(workflows.code).toBe(0);
    expect(workflows.err).toHaveLength(1);
    const sent = await send("team:dev");
    expect(sent.code).toBe(0);
    expect(sent.err).toHaveLength(1);
    expect(sent.out[0]).toMatch(/ {2}thread t-/);
    const plugin = await send("audio.mixer");
    expect(plugin.code).toBe(1);
    expect(plugin.err.join("\n")).toContain("unknown agent 'audio.mixer'");
  });

  it("shows who did a step of a plugin's stored plan, with no folder", async () => {
    const path = join(root, "data", "agents.db");
    const db = new SqliteDatabase(path);
    const task = seedTask(db.tasks, {
      agent: "audio.mixer",
      requestedBy: "human",
      input: "Workflow: audio.flow\n\nAdd a filter",
    });
    seedTask(db.tasks, {
      agent: "audio.reviewer",
      requestedBy: "audio.mixer",
      parentTaskId: task.id,
      input: "Workflow: audio.flow, step: build\n\nBuild it",
    });
    db.close();
    const step = { template: "build", dependsOn: [], acceptance: [] };
    storeOldPlan(path, {
      taskId: task.id,
      workflow: "audio.flow",
      approval: "not-required",
      revisions: [
        {
          size: "small",
          rationale: "Because.",
          risks: [],
          by: "audio.mixer",
          steps: [
            { ...step, id: "build", title: "Build it" },
            { ...step, id: "check", title: "Check it" },
          ],
        },
      ],
    });
    const { code, out } = await cli("plan", task.id);
    expect(code).toBe(0);
    expect(out.join("\n")).toMatch(/build {2}\w+ {2}agent audio\.reviewer/);
    expect(out.join("\n")).toContain("check  pending  agent not named");
  });
});
