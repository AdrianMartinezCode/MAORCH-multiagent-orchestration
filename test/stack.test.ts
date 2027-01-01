import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeModel,
  type FakeScript,
} from "../src/adapters/out/fake/fake-model.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { TurnOutcome } from "../src/core/turn/domain/model/turn.ts";
import { type Stack, startStack } from "../src/main/stack.ts";
import { gitRepo } from "./git.ts";
import { lastToolResult } from "./harness.ts";
import { RULES_DIR } from "./prolog.ts";
import { enqueue } from "./support/messages.ts";
import { seedTask } from "./support/seed-task.ts";

const FAKE = join(import.meta.dirname, "fixtures", "fake-claude.mjs");

let root: string;
let store: SqliteDatabase;
let stack: Stack | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "stack-test-"));
  gitRepo(join(root, "data", "sandbox"));
  for (const [id, md] of [
    [
      "coder",
      "route: claude-code\nworkspace: data/sandbox\ncan_message: [planner]\nbash: [ls]",
    ],
    ["planner", "model: default\ncan_message: [coder]"],
  ]) {
    mkdirSync(join(root, "agents", id as string), { recursive: true });
    writeFileSync(
      join(root, "agents", id as string, "agent.md"),
      `---\n${md}\n---\nPrompt.\n`,
    );
  }
  store = new SqliteDatabase(join(root, "data", "agents.db"));
});

afterEach(async () => {
  await stack?.close();
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe("startStack (serve wiring)", () => {
  it("claims with the kinds and task limits the agent files have now", async () => {
    const file = join(root, "agents", "coder", "agent.md");
    const original = readFileSync(file, "utf8");
    const claim = vi.spyOn(store, "claimNext");
    stack = await startStack({
      store,
      agentsDir: join(root, "agents"),
      rulesDir: RULES_DIR,
      port: 0,
      models: { get: () => new FakeModel([]) },
    });

    await stack.dispatcher.runUntilIdle();
    expect(claim.mock.lastCall?.[1]).toMatchObject({
      instantiated: [],
      taskLimits: {},
    });

    writeFileSync(
      file,
      original.replace(
        "---\n",
        "---\nkind: instantiated\nmax_concurrent_tasks: 2\n",
      ),
    );
    await stack.dispatcher.runUntilIdle();
    expect(claim.mock.lastCall?.[1]).toMatchObject({
      instantiated: ["coder"],
      taskLimits: { coder: 2 },
    });
  });

  it("names the task's branch when its turn times out twice", async () => {
    const worktrees = join(root, "data", "worktrees");
    const task = seedTask(store.tasks, {
      agent: "coder",
      requestedBy: "human",
      input: "fix a.txt",
    });
    execFileSync(
      "git",
      [
        "-c",
        "user.email=t@t",
        "-c",
        "user.name=t",
        "commit",
        "-qm",
        "half done",
        "--allow-empty",
      ],
      {
        cwd: ensureWorktree("coder", join(root, "data", "sandbox"), worktrees),
        stdio: "pipe",
      },
    );
    stack = await startStack({
      store,
      agentsDir: join(root, "agents"),
      rulesDir: RULES_DIR,
      port: 0,
      models: { get: () => new FakeModel([]) },
      claude: {
        bin: FAKE,
        env: {
          ...process.env,
          FAKE_CLAUDE: JSON.stringify({ steps: [{ sleep: 60_000 }] }),
        },
        timeoutMs: 1_000,
      },
    });
    enqueue(store, {
      thread: task.thread,
      from: "human",
      to: "coder",
      kind: "task",
      body: "fix a.txt",
      hops: 0,
    });

    await stack.dispatcher.runUntilIdle();

    const error = store.tasks.get(task.id)?.error;
    expect(error).toMatch(/^timed out twice: /);
    expect(error).toMatch(
      /\nBranch agent\/coder has 1 commit its base does not have:\n- \w+ half done$/,
    );
  });

  it("runs planner → coder (fake claude via /gate and /mcp) → planner end to end", async () => {
    const worktree = join(root, "data", "worktrees", "coder");
    const planner = new FakeModel([
      [FakeModel.toolCall("send_message", { to: "coder", body: "fix a.txt" })],
      [FakeModel.text("Delegated.")],
      [FakeModel.text("Final: fixed")],
    ]);
    const outcomes: TurnOutcome[] = [];
    stack = await startStack({
      store,
      agentsDir: join(root, "agents"),
      rulesDir: RULES_DIR,
      port: 0,
      models: { get: () => planner },
      onTurn: (o) => outcomes.push(o),
      claude: {
        bin: FAKE,
        env: {
          ...process.env,
          FAKE_CLAUDE: JSON.stringify({
            steps: [
              {
                gate: {
                  tool: "Edit",
                  input: { file_path: join(worktree, "a.txt") },
                },
              },
              { gate: { tool: "Bash", input: { command: "rm -rf x" } } },
              {
                mcp: {
                  tool: "send_message",
                  args: { to: "planner", body: "fixed a.txt" },
                },
              },
            ],
            write: { path: join(worktree, "a.txt"), content: "fixed\n" },
            text: "Done.",
          }),
        },
      },
    });

    const res = await fetch(`http://127.0.0.1:${stack.port}/api/agents`, {
      headers: { authorization: `Bearer ${stack.token}` },
    });
    expect(await res.json()).toContainEqual(
      expect.objectContaining({
        id: "coder",
        route: "claude-code",
        reaches: ["planner"],
      }),
    );

    enqueue(store, {
      thread: "t1",
      from: "human",
      to: "planner",
      kind: "tell",
      body: "please fix a.txt",
      hops: 0,
    });
    const { stopped } = await stack.dispatcher.runUntilIdle();

    expect(stopped).toBe("idle");
    expect(outcomes.map((o) => [o.message.to, o.status])).toEqual([
      ["planner", "done"],
      ["coder", "done"],
      ["planner", "done"],
    ]);
    const log = store.logReader.read({ thread: "t1" });
    const messages = log.flatMap((r) =>
      r.type === "message" ? [[r.message.from, r.message.to]] : [],
    );
    expect(messages).toEqual([
      ["human", "planner"],
      ["planner", "coder"],
      ["coder", "planner"],
    ]);
    const audits = log.flatMap((r) =>
      r.type === "audit" ? [[r.entry.action, r.entry.decision]] : [],
    );
    expect(audits).toEqual(
      expect.arrayContaining([
        ["tool:Edit", "allow"],
        ["tool:Bash", "deny"],
      ]),
    );
    expect(store.sessions.find("coder", "t1")).toBeTruthy();
  });

  it("decides with the Prolog rules: a denied send names can_message/2", async () => {
    stack = await startStack({
      store,
      agentsDir: join(root, "agents"),
      rulesDir: RULES_DIR,
      port: 0,
      models: {
        get: () =>
          new FakeModel([
            [FakeModel.toolCall("send_message", { to: "writer", body: "x" })],
            [FakeModel.text("Could not.")],
          ]),
      },
    });
    enqueue(store, {
      thread: "t3",
      from: "human",
      to: "planner",
      kind: "tell",
      body: "tell writer",
      hops: 0,
    });
    await stack.dispatcher.runOnce();
    const audits = store.logReader
      .read({ thread: "t3" })
      .flatMap((r) => (r.type === "audit" ? [r.entry] : []));
    expect(audits).toContainEqual(
      expect.objectContaining({ decision: "deny", rule: "can_message/2" }),
    );
  });

  it("loads config/events.json: a webhook wakes an agent, bad entries warn", async () => {
    mkdirSync(join(root, "config"));
    writeFileSync(
      join(root, "config", "events.json"),
      JSON.stringify({
        webhooks: {
          ci: { to: "planner", secretEnv: "CI_SECRET" },
          off: { to: "planner", secretEnv: "UNSET_SECRET" },
        },
        schedules: { tick: { to: "planner", every: "1m", body: "tick" } },
      }),
    );
    const warnings: string[] = [];
    stack = await startStack({
      store,
      agentsDir: join(root, "agents"),
      rulesDir: RULES_DIR,
      port: 0,
      env: { CI_SECRET: "s3cret" },
      warn: (line) => warnings.push(line),
      models: { get: () => new FakeModel([[FakeModel.text("seen")]]) },
    });
    expect(warnings).toEqual([
      expect.stringContaining(
        "webhooks.off skipped: environment variable UNSET_SECRET is not set",
      ),
    ]);
    const res = await fetch(`http://127.0.0.1:${stack.port}/hooks/ci`, {
      method: "POST",
      headers: { authorization: "Bearer s3cret" },
      body: "build failed",
    });
    expect(res.status).toBe(202);
    const { id } = (await res.json()) as { id: string };
    await stack.dispatcher.runOnce();
    expect(store.get(id)).toMatchObject({ from: "source:ci", status: "done" });

    const now = new Date();
    expect(stack.fireSchedules(now)).toBe(0); // first sight starts the clock
    expect(stack.fireSchedules(new Date(now.getTime() + 60_000))).toBe(1);
  });

  it("in a webhook thread, a hand-off to Claude asks; approving lets the retry through", async () => {
    mkdirSync(join(root, "config"));
    writeFileSync(
      join(root, "config", "events.json"),
      JSON.stringify({ webhooks: { ci: { to: "planner", secretEnv: "S" } } }),
    );
    // planner hands every message to coder, then stops.
    const planner: FakeScript = (req) =>
      lastToolResult(req.messages)
        ? [FakeModel.text("done")]
        : [FakeModel.toolCall("send_message", { to: "coder", body: "fix CI" })];
    stack = await startStack({
      store,
      agentsDir: join(root, "agents"),
      rulesDir: RULES_DIR,
      port: 0,
      env: { S: "s3cret" },
      models: { get: () => new FakeModel(planner) },
    });
    const base = `http://127.0.0.1:${stack.port}`;
    const page = {
      authorization: `Bearer ${stack.token}`,
      "content-type": "application/json",
    };
    await fetch(`${base}/hooks/ci`, {
      method: "POST",
      headers: { authorization: "Bearer s3cret" },
      body: "CI failed",
    });
    await stack.dispatcher.runOnce();

    const toCoder = () =>
      store.logReader
        .read()
        .filter((r) => r.type === "message" && r.message.to === "coder");
    const pending = (await (
      await fetch(`${base}/api/approvals`, { headers: page })
    ).json()) as {
      id: string;
      rule: string;
    }[];
    expect(pending).toEqual([
      expect.objectContaining({
        rule: "tainted_thread/1",
        action: "send_message",
      }),
    ]);
    expect(toCoder()).toEqual([]);

    await fetch(`${base}/api/approvals/${pending[0]?.id}`, {
      method: "POST",
      headers: page,
      body: JSON.stringify({ approve: true }),
    });
    await stack.dispatcher.runOnce(); // planner gets "Approved" and retries
    expect(toCoder()).toHaveLength(1);
    const audits = store.logReader
      .read()
      .flatMap((r) => (r.type === "audit" ? [r.entry.rule] : []));
    expect(audits).toEqual(["tainted_thread/1", "approved/0"]);
  });

  it.each([
    ["send_message", { to: "coder", body: "fix CI" }],
    ["create_task", { agent: "coder", input: "fix CI" }],
  ])("queues %s to Claude in a schedule thread", async (tool, args) => {
    writeFileSync(
      join(root, "agents", "coder", "agent.md"),
      "---\nroute: claude-code\nworkspace: data/sandbox\ncan_message: [planner]\naccepts_tasks_from: [planner]\n---\nPrompt.\n",
    );
    mkdirSync(join(root, "config"));
    writeFileSync(
      join(root, "config", "events.json"),
      JSON.stringify({
        schedules: { tick: { to: "planner", every: "1m", body: "tick" } },
      }),
    );
    const planner: FakeScript = (req) =>
      lastToolResult(req.messages)
        ? [FakeModel.text("done")]
        : [FakeModel.toolCall(tool, args)];
    stack = await startStack({
      store,
      agentsDir: join(root, "agents"),
      rulesDir: RULES_DIR,
      port: 0,
      models: { get: () => new FakeModel(planner) },
    });
    const now = new Date();
    stack.fireSchedules(now);
    expect(stack.fireSchedules(new Date(now.getTime() + 60_000))).toBe(1);
    await stack.dispatcher.runOnce();

    const pending = await fetch(
      `http://127.0.0.1:${stack.port}/api/approvals`,
      { headers: { authorization: `Bearer ${stack.token}` } },
    );
    expect(await pending.json()).toEqual([]);
    const toCoder = store.logReader
      .read()
      .flatMap((r) =>
        r.type === "message" && r.message.to === "coder" ? [r.message] : [],
      );
    expect(toCoder).toHaveLength(1);
    expect(store.get(toCoder[0]?.id as string)?.status).toBe("queued");
  });

  it("taints a webhook's thread and not that of a schedule with its name", async () => {
    mkdirSync(join(root, "config"));
    writeFileSync(
      join(root, "config", "events.json"),
      JSON.stringify({
        webhooks: { ci: { to: "planner", secretEnv: "S" } },
        schedules: { ci: { to: "planner", every: "1m", body: "tick" } },
      }),
    );
    stack = await startStack({
      store,
      agentsDir: join(root, "agents"),
      rulesDir: RULES_DIR,
      port: 0,
      env: { S: "s3cret" },
      models: { get: () => new FakeModel([[FakeModel.text("seen")]]) },
    });
    await fetch(`http://127.0.0.1:${stack.port}/hooks/ci`, {
      method: "POST",
      headers: { authorization: "Bearer s3cret" },
      body: "CI failed",
    });
    const now = new Date();
    stack.fireSchedules(now);
    stack.fireSchedules(new Date(now.getTime() + 60_000));

    const tainted = store.logReader
      .read()
      .flatMap((r) =>
        r.type === "message"
          ? [[r.message.from, store.threadTainted(r.message.thread)]]
          : [],
      );
    expect(tainted).toEqual([
      ["source:ci", true],
      ["schedule:ci", false],
    ]);
  });

  it("finds an agent folder added while it runs", async () => {
    stack = await startStack({
      store,
      agentsDir: join(root, "agents"),
      rulesDir: RULES_DIR,
      port: 0,
      models: { get: () => new FakeModel([[FakeModel.text("Hi.")]]) },
    });
    mkdirSync(join(root, "agents", "helper"));
    writeFileSync(
      join(root, "agents", "helper", "agent.md"),
      "---\nmodel: default\n---\nPrompt.\n",
    );
    const msg = enqueue(store, {
      thread: "t2",
      from: "human",
      to: "helper",
      kind: "tell",
      body: "hi",
      hops: 0,
    });
    await stack.dispatcher.runOnce();
    expect(store.get(msg.id)?.status).toBe("done");
  });
});
