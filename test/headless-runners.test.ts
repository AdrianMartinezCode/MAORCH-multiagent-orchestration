// What the three headless runners do when a turn does not end well.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freePort, listenLocal } from "../src/adapters/in/http/start.ts";
import type { QueryFn } from "../src/adapters/out/claude/claude-sdk.runner.ts";
import { loadAgents } from "../src/adapters/out/definitions/agents.ts";
import { EventBus } from "../src/adapters/out/memory/event-bus.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../src/adapters/out/system/ids.ts";
import type { AgentRunner } from "../src/core/engine/agent.runner.ts";
import type { CommitTurnPort } from "../src/core/engine/commit-turn/commit-turn.port.ts";
import { OpenTurnRegistry } from "../src/core/engine/open-turn.registry.ts";
import type { ReleaseTurnCommand } from "../src/core/engine/release-turn/release-turn.command.ts";
import type { ReleaseTurnPort } from "../src/core/engine/release-turn/release-turn.port.ts";
import { RunningTurnRegistry } from "../src/core/engine/running-turn.registry.ts";
import type { TurnOutcome } from "../src/core/turn/domain/model/turn.ts";
import { dispatcherProcess } from "../src/main/engine.module.ts";
import {
  antigravityRunnerModule,
  claudeCliRunnerModule,
  claudeSdkRunnerModule,
} from "../src/main/headless-runners.module.ts";
import { systemClock } from "./clock.ts";
import { gitRepo } from "./git.ts";
import { prolog } from "./prolog.ts";
import { createApp } from "./support/app.ts";
import { enqueue } from "./support/messages.ts";
import { seedTask } from "./support/seed-task.ts";
import { approvalApi, cancelThread, taskPorts } from "./support/tasks.ts";
import { withToolUse } from "./support/tool-calls.ts";

const FAKE_CLAUDE = join(import.meta.dirname, "fixtures", "fake-claude.mjs");
const FAKE_AGY = join(import.meta.dirname, "fixtures", "fake-agy.mjs");

let root: string;
let agentsDir: string;
let store: SqliteDatabase;
let turns: OpenTurnRegistry;
let bus: EventBus;
let server: { close: () => Promise<void> };
let port: number;
let recordFile: string;

const writeAgent = (id: string, frontmatter: string) => {
  mkdirSync(join(agentsDir, id), { recursive: true });
  writeFileSync(
    join(agentsDir, id, "agent.md"),
    `---\n${frontmatter}\n---\nPrompt.\n`,
  );
};

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "headless-runners-test-"));
  gitRepo(join(root, "repo"));
  mkdirSync(join(root, "home"));
  agentsDir = join(root, "agents");
  writeAgent("coder", "route: claude-code\nworkspace: repo");
  writeAgent("planner", "model: default\ncan_message: [coder]");
  store = new SqliteDatabase(join(root, "agents.db"));
  turns = new OpenTurnRegistry(systemIds);
  bus = new EventBus();
  port = await freePort();
  const app = createApp({
    ids: systemIds,
    clock: systemClock,
    store,
    agentsDir,
    token: "page",
    port,
    events: bus,
    turns,
    ...prolog(agentsDir),
  });
  server = await listenLocal(app, port);
  recordFile = join(root, "record.jsonl");
});

afterEach(async () => {
  await server.close();
  store.close();
  rmSync(root, { recursive: true, force: true });
});

// Only lines that already end with a newline are complete.
const records = (): Record<string, unknown>[] => {
  if (!existsSync(recordFile)) return [];
  const text = readFileSync(recordFile, "utf8");
  return text
    .slice(0, text.lastIndexOf("\n") + 1)
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l));
};

/** The turn token each spawn of a fake was given. */
const spawnTokens = () =>
  records().flatMap((r) => (r.argv ? [String(r.token)] : []));

const send = (thread = "t1") =>
  enqueue(store, {
    thread,
    from: "planner",
    to: "coder",
    kind: "tell",
    body: "fix it",
    hops: 1,
  });

const sendTask = () => {
  const task = seedTask(store.tasks, {
    agent: "coder",
    requestedBy: "human",
    input: "build it",
  });
  const msg = enqueue(store, {
    thread: task.thread,
    from: "human",
    to: "coder",
    kind: "task",
    body: "build it",
    hops: 0,
  });
  return { msg, cost: () => store.tasks.get(task.id)?.costUsd };
};

const brokenCommit: CommitTurnPort = {
  execute: () => {
    throw new Error("commit boom");
  },
};

/** The real release port, keeping each command it was given. */
function watchedRelease() {
  const released: ReleaseTurnCommand[] = [];
  const real = taskPorts(store, bus).releaseTurn;
  const releaseTurn: ReleaseTurnPort = {
    execute: (command) => {
      released.push(command);
      return real.execute(command);
    },
  };
  return { released, releaseTurn };
}

type Ports = { commitTurn?: CommitTurnPort; releaseTurn?: ReleaseTurnPort };

const ports = (over: Ports) => ({ ...taskPorts(store, bus), ...over });

function dispatch(
  runners: Record<string, AgentRunner>,
  cancels?: RunningTurnRegistry,
) {
  const outcomes: TurnOutcome[] = [];
  const dispatcher = dispatcherProcess({
    clock: systemClock,
    store,
    tasks: taskPorts(store, bus),
    agents: (id) => loadAgents(agentsDir).find((a) => a.id === id),
    runners,
    gate: prolog(agentsDir).gate,
    events: bus,
    onTurn: (o) => outcomes.push(o),
    ...(cancels && { cancels }),
  });
  return { dispatcher, outcomes };
}

const cancel = (cancels: RunningTurnRegistry) =>
  cancelThread({ store, tasks: taskPorts(store, bus), cancels }, "t1");

const expectClosed = (token: string | undefined) => {
  expect(token).toBeTruthy();
  expect(turns.get(token)).toBeUndefined();
  expect(turns.size).toBe(0);
};

describe("ClaudeCliRunner, a turn that does not end well", () => {
  function setup(
    script: Record<string, unknown>,
    over: Ports = {},
    cancels?: RunningTurnRegistry,
  ) {
    const { "claude-cli": runner } = claudeCliRunnerModule(
      {
        store,
        turns,
        clock: systemClock,
        events: bus,
        tasks: ports(over),
      },
      {
        port,
        worktreesDir: join(root, "worktrees"),
        bin: FAKE_CLAUDE,
        env: {
          ...process.env,
          FAKE_CLAUDE: JSON.stringify({ record: recordFile, ...script }),
        },
      },
    );
    return dispatch({ "claude-cli": runner }, cancels);
  }

  it("charges the task and releases the message with the error when the commit throws", async () => {
    const { dispatcher } = setup({}, { commitTurn: brokenCommit });
    const { msg, cost } = sendTask();
    await dispatcher.runOnce();
    expect(store.get(msg.id)).toMatchObject({
      status: "queued",
      lastError: "commit boom",
    });
    expect(cost()).toBeCloseTo(0.01);
  });

  const refusal = JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    result: "",
    stop_reason: "refusal",
    session_id: "sess-1",
  });

  it.each([
    ["done", {}, {}, "done"],
    ["released", { result: "error" }, {}, "released"],
    ["refused", { steps: [{ raw: refusal }], result: "none" }, {}, "failed"],
    ["a throw", {}, { commitTurn: brokenCommit }, "released"],
  ])("closes the turn's token after %s", async (_, script, over, status) => {
    const { dispatcher, outcomes } = setup(script, over);
    send();
    await dispatcher.runOnce();
    expect(outcomes[0]).toMatchObject({ status });
    expectClosed(spawnTokens()[0]);
  });

  it("releases a cancelled run as not timed out", async () => {
    const cancels = new RunningTurnRegistry(systemClock);
    const { released, releaseTurn } = watchedRelease();
    const { dispatcher } = setup(
      { steps: [{ sleep: 30_000 }] },
      { releaseTurn },
      cancels,
    );
    send();
    const running = dispatcher.runOnce();
    await vi.waitFor(() => expect(spawnTokens()).toHaveLength(1), 10_000);
    await cancel(cancels);
    await running;
    expect(released).toHaveLength(1);
    expect(released[0]?.timedOut).not.toBe(true);
  });
});

describe("ClaudeSdkRunner, a turn that does not end well", () => {
  beforeEach(() => {
    writeAgent(
      "coder",
      "route: claude-code\nrunner: sdk\nworkspace: repo\nmodel: sonnet",
    );
  });

  const init = {
    type: "system",
    subtype: "init",
    session_id: "sess-1",
    mcp_servers: [{ name: "agentbus", status: "connected" }],
  } as unknown as SDKMessage;

  const result = (extra: Record<string, unknown> = {}) =>
    ({
      type: "result",
      subtype: "success",
      is_error: false,
      result: "Done.",
      session_id: "sess-1",
      total_cost_usd: 0.25,
      modelUsage: {},
      ...extra,
    }) as unknown as SDKMessage;

  function setup(
    script: (opts: Options) => AsyncIterable<SDKMessage>,
    over: Ports = {},
    cancels?: RunningTurnRegistry,
  ) {
    const calls: Options[] = [];
    const query = ((params: { options: Options }) => {
      calls.push(params.options);
      return script(params.options);
    }) as unknown as QueryFn;
    const { "claude-sdk": runner } = claudeSdkRunnerModule(
      withToolUse({
        store,
        turns,
        clock: systemClock,
        gate: prolog(agentsDir).gate,
        approvals: approvalApi({ store }),
        tasks: ports(over),
      }),
      { port, worktreesDir: join(root, "worktrees"), query },
    );
    return { ...dispatch({ "claude-sdk": runner }, cancels), calls };
  }

  const succeeds = async function* () {
    yield init;
    yield result();
  };

  const token = (opts: Options | undefined) => opts?.env?.AGENT_TURN_TOKEN;

  it("charges the task and releases the message with the error when the commit throws", async () => {
    const { dispatcher } = setup(succeeds, { commitTurn: brokenCommit });
    const { msg, cost } = sendTask();
    await dispatcher.runOnce();
    expect(store.get(msg.id)).toMatchObject({
      status: "queued",
      lastError: "commit boom",
    });
    expect(cost()).toBeCloseTo(0.25);
  });

  it("clears a lost session and releases the message", async () => {
    let lost = false;
    const error = "No conversation found with session ID: sess-1";
    const { dispatcher, calls } = setup(async function* () {
      if (!lost) {
        yield* succeeds();
        return;
      }
      yield result({
        subtype: "error_during_execution",
        is_error: true,
        errors: [error],
      });
    });
    send();
    await dispatcher.runOnce();
    expect(store.sessions.find("coder", "t1")?.id).toBe("sess-1");

    lost = true;
    const second = send();
    await dispatcher.runOnce();
    expect(calls[1]?.resume).toBe("sess-1");
    expect(store.sessions.find("coder", "t1")).toBeNull();
    expect(store.get(second.id)).toMatchObject({
      status: "queued",
      lastError: error,
    });
  });

  it.each([
    ["done", {}, "done"],
    ["a failure", { commitTurn: brokenCommit }, "released"],
  ])("closes the turn's token after %s", async (_, over, status) => {
    const { dispatcher, calls, outcomes } = setup(succeeds, over);
    send();
    await dispatcher.runOnce();
    expect(outcomes[0]).toMatchObject({ status });
    expectClosed(token(calls[0]));
  });

  it("releases a cancelled run as not timed out", async () => {
    const cancels = new RunningTurnRegistry(systemClock);
    const { released, releaseTurn } = watchedRelease();
    const { dispatcher, calls } = setup(
      async function* (opts) {
        yield init;
        await new Promise((resolve) =>
          opts.abortController?.signal.addEventListener("abort", resolve),
        );
      },
      { releaseTurn },
      cancels,
    );
    send();
    const running = dispatcher.runOnce();
    await vi.waitFor(() => expect(calls).toHaveLength(1), 10_000);
    await cancel(cancels);
    await running;
    expect(released).toHaveLength(1);
    expect(released[0]?.timedOut).toBe(false);
  });
});

describe("AntigravityRunner, a turn that does not end well", () => {
  beforeEach(() => {
    writeAgent(
      "coder",
      "runner: antigravity-cli\nmodel: gemini-3-pro\nworkspace: repo",
    );
  });

  function runner(script: Record<string, unknown>, over: Ports = {}) {
    return antigravityRunnerModule(
      {
        store,
        turns,
        clock: systemClock,
        events: bus,
        tasks: ports(over),
      },
      {
        port,
        worktreesDir: join(root, "worktrees"),
        bin: FAKE_AGY,
        home: join(root, "home"),
        env: {
          ...process.env,
          FAKE_AGY: JSON.stringify({ record: recordFile, ...script }),
        },
      },
    )["antigravity-cli"];
  }

  const setup = (
    script: Record<string, unknown>,
    over: Ports = {},
    cancels?: RunningTurnRegistry,
  ) => dispatch({ "antigravity-cli": runner(script, over) }, cancels);

  it("releases the message with the error and charges nothing when the commit throws", async () => {
    const { dispatcher } = setup({}, { commitTurn: brokenCommit });
    const { msg, cost } = sendTask();
    await dispatcher.runOnce();
    expect(store.get(msg.id)).toMatchObject({
      status: "queued",
      lastError: "commit boom",
    });
    expect(cost()).toBe(0);
  });

  it.each([
    ["done", {}, "done"],
    ["a failure", { result: "error" }, "released"],
  ])("closes the turn's token after %s", async (_, script, status) => {
    const { dispatcher, outcomes } = setup(script);
    send();
    await dispatcher.runOnce();
    expect(outcomes[0]).toMatchObject({ status });
    expectClosed(spawnTokens()[0]);
  });

  it("releases instead of failing a permanent failure of a message it no longer claims", async () => {
    const config = join(root, "home", ".gemini", "config");
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "hooks.json"), "{}");
    const { released, releaseTurn } = watchedRelease();
    const fail = vi.spyOn(store, "fail");
    const msg = send();
    const agent = loadAgents(agentsDir).find((a) => a.id === "coder");
    if (!agent) throw new Error("no coder");
    await runner({}, { releaseTurn }).deliver(msg, agent);
    expect(fail).not.toHaveBeenCalled();
    expect(released).toHaveLength(1);
    expect(released[0]?.error).toContain("refusing to start agy");
    expect(store.get(msg.id)?.status).toBe("queued");
  });

  it("releases a cancelled run as not timed out", async () => {
    const cancels = new RunningTurnRegistry(systemClock);
    const { released, releaseTurn } = watchedRelease();
    const { dispatcher } = setup(
      { steps: [{ sleep: 30_000 }] },
      { releaseTurn },
      cancels,
    );
    send();
    const running = dispatcher.runOnce();
    await vi.waitFor(() => expect(spawnTokens()).toHaveLength(1), 10_000);
    await cancel(cancels);
    await running;
    expect(released).toHaveLength(1);
    expect(released[0]?.timedOut).not.toBe(true);
  });
});
