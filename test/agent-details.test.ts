import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FsAgentFolderReader as Agent } from "../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { FakeModel } from "../src/adapters/out/fake/fake-model.ts";
import { EventBus } from "../src/adapters/out/memory/event-bus.ts";
import { systemIds } from "../src/adapters/out/system/ids.ts";
import type { TurnMetrics } from "../src/core/turn/domain/model/turn-metrics.ts";
import { nativeRunnerModule } from "../src/main/engine.module.ts";
import { systemClock } from "./clock.ts";
import { crashOnNextCommit, Harness, send, text } from "./harness.ts";
import { hostPorts } from "./ports.ts";
import { prolog, RULES_DIR } from "./prolog.ts";
import { fsProject, projectDeps } from "./support/agents.ts";
import { createApp } from "./support/app.ts";
import { requestApproval } from "./support/seed-approval.ts";
import { approvalApi, taskApi } from "./support/tasks.ts";
import { withToolCalls } from "./support/tool-calls.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
});
afterEach(() => h.cleanup());

const ALLOW_SEND = { decision: "allow", rule: "can_message/2" };

describe("turn steps", () => {
  it("a native turn stores its model calls and tool calls, and they survive a restart", async () => {
    const { runner } = h.setup({
      planner: [
        [text("Asking writer."), send("writer", "draft it")],
        [text("Done.")],
      ],
    });
    const trigger = h.fromHuman("planner", "write a haiku");
    await runner.runOnce();
    h.reopen();
    expect(h.store.turns.steps(trigger.id)).toEqual([
      {
        kind: "model_call",
        round: 1,
        text: "Asking writer.",
        calls: ["send_message"],
      },
      {
        kind: "tool_call",
        name: "send_message",
        args: { to: "writer", body: "draft it" },
        result: expect.stringContaining("writer"),
        decision: ALLOW_SEND,
      },
      { kind: "model_call", round: 2, text: "Done." },
    ]);
  });

  it("a turn that does not commit stores no steps", async () => {
    h.writeAgent("planner", ["writer"]);
    h.writeAgent("writer", []);
    const trigger = h.fromHuman("planner", "hi");
    const gate = prolog(join(h.root, "agents")).gate;
    const project = fsProject(join(h.root, "agents"));
    const clock = systemClock;
    // One store for the runner and its commit, as `main` wires them.
    const store = crashOnNextCommit(h.store);
    const deps = {
      clock,
      store,
      gate,
      ...hostPorts,
      project,
      approvals: approvalApi({ store: h.store }),
      tasks: taskApi({
        store,
        gate,
        project,
        clock,
        ...hostPorts,
      }),
      ...projectDeps(project),
      models: {
        get: () => new FakeModel([[send("writer", "x")], [text("ok")]]),
      },
    };
    const { native } = nativeRunnerModule(withToolCalls(deps));
    await expect(
      native.deliver(
        trigger,
        new Agent({ dir: join(h.root, "agents", "planner") }),
      ),
    ).resolves.toMatchObject({ error: "crash before commit" });
    expect(h.store.turns.steps(trigger.id)).toEqual([]);
  });
});

describe("GET /api/agents/:id", () => {
  const get = async (id: string) => {
    const app = createApp({
      ids: systemIds,
      clock: systemClock,
      store: h.store,
      agentsDir: join(h.root, "agents"),
      token: "t",
      port: 7777,
      rulesDir: RULES_DIR,
      ...prolog(join(h.root, "agents")),
    });
    return app.request(`http://127.0.0.1:7777/api/agents/${id}`, {
      headers: { authorization: "Bearer t" },
    });
  };

  it("shows a running turn's latest metrics and drops it when it finishes (ADR 0053)", async () => {
    const events = new EventBus();
    const app = createApp({
      ids: systemIds,
      clock: systemClock,
      store: h.store,
      agentsDir: join(h.root, "agents"),
      token: "t",
      port: 7777,
      rulesDir: RULES_DIR,
      events,
      ...prolog(join(h.root, "agents")),
    });
    const live = async () => {
      const res = await app.request(
        "http://127.0.0.1:7777/api/agents/planner",
        {
          headers: { authorization: "Bearer t" },
        },
      );
      return ((await res.json()) as { live: unknown[] }).live;
    };
    h.setup({ planner: [] });
    const msg = h.fromHuman("planner", "go");
    events.publish({ type: "turn_started", agent: "planner", message: msg });
    const metrics = {
      inputTokens: 5,
      cachedTokens: 0,
      outputTokens: 1,
      durationMs: 9,
    };
    events.publish({
      type: "turn_metrics",
      agent: "planner",
      messageId: msg.id,
      metrics,
    });
    expect(await live()).toEqual([
      { messageId: msg.id, agent: "planner", thread: msg.thread, metrics },
    ]);
    events.publish({
      type: "turn_finished",
      agent: "planner",
      messageId: msg.id,
      status: "done",
      output: "",
    });
    expect(await live()).toEqual([]);
  });

  it("returns the definition, rules, sessions, pending work and recent turns", async () => {
    const { runner } = h.setup({
      planner: [[send("writer", "draft it")], [text("Done.")]],
    });
    const first = h.fromHuman("planner", "write a haiku");
    await runner.runOnce();
    const queued = h.fromHuman("planner", "and another", "t2");
    h.store.sessions.save("planner", "t1", { id: "s-1", promptHash: "h" });
    requestApproval(h.store.approvals, {
      agent: "planner",
      thread: "t2",
      messageId: queued.id,
      action: "send_message",
      args: { to: "writer" },
      key: "k",
      rule: "tainted_thread/1",
    });

    const res = await get("planner");
    expect(res.status).toBe(200);
    // biome-ignore lint/suspicious/noExplicitAny: a JSON body checked field by field
    const body = (await res.json()) as Record<string, any>;
    expect(body.definition.frontmatter).toMatchObject({
      id: "planner",
      route: "provider",
      canMessage: ["writer"],
    });
    expect(body.definition.frontmatter).not.toHaveProperty("dir");
    expect(body.definition.systemPrompt).toBe("You are planner.");
    expect(body.definition.soul).toBe("");
    expect(body.definition.user).toBe("");
    expect(body.definition.frontmatter).not.toHaveProperty("user");
    expect(body.rules.facts).toEqual([
      "agent(planner)",
      "route(planner, provider)",
      "kind(planner, static)",
      "can_message(planner, writer)",
    ]);
    expect(body.rules.reaches).toEqual(["writer"]);
    expect(body.rules.files).toEqual(
      expect.arrayContaining([
        "core/gate.pl",
        "core/limits.pl",
        "core/reach.pl",
      ]),
    );
    expect(body.sessions).toEqual([
      {
        thread: "t1",
        sessionId: "s-1",
        promptHash: "h",
        updatedAt: expect.any(String),
      },
    ]);
    expect(body.pending.map((m: { body: string }) => m.body)).toEqual([
      "and another",
    ]);
    expect(body.approvals).toEqual([
      expect.objectContaining({ rule: "tainted_thread/1" }),
    ]);
    expect(body.turns).toHaveLength(1);
    expect(body.turns[0]).toMatchObject({
      messageId: first.id,
      thread: "t1",
      from: "human",
      trigger: "write a haiku",
      output: "Done.",
      stepCount: 3,
      audit: [
        expect.objectContaining({ action: "send_message", decision: "allow" }),
      ],
    });
    expect(body.turns[0]).not.toHaveProperty("steps");
  });

  it("is 404 for an unknown agent", async () => {
    h.writeAgent("planner", []);
    expect((await get("ghost")).status).toBe(404);
  });

  describe("the JSON shape of the agent's activity", () => {
    const T0 = "2030-01-01T00:00:00.000Z";
    const T1 = "2030-01-02T00:00:00.000Z";
    const T2 = "2030-01-03T00:00:00.000Z";
    const at = (iso: string) => vi.setSystemTime(new Date(iso));

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      at(T0);
      h.writeAgent("planner", []);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const activity = async () => {
      const body: {
        sessions: { thread: string }[];
        pending: { id: string }[];
        turns: { messageId: string }[];
      } = await (await get("planner")).json();
      return body;
    };

    /** A message the planner got, delivered and answered. */
    const turn = (body: string, metrics?: TurnMetrics) => {
      const msg = h.fromHuman("planner", body);
      h.store.claimNext("planner");
      h.store.complete(msg.id);
      h.store.turns.save(
        {
          messageId: msg.id,
          agent: "planner",
          outputText: "ok",
          toolCalls: [],
          ...(metrics && { metrics }),
        },
        [],
      );
      return msg;
    };

    it("ends the response with workflows, sessions, pending and turns", async () => {
      expect(Object.keys(await activity()).slice(-4)).toEqual([
        "workflows",
        "sessions",
        "pending",
        "turns",
      ]);
    });

    it("lists sessions newest first, with their keys in order", async () => {
      at(T1);
      h.store.sessions.save("planner", "newer", {
        id: "s-2",
        promptHash: null,
      });
      at(T0);
      h.store.sessions.save("planner", "older", { id: "s-1", promptHash: "h" });

      const { sessions } = await activity();

      expect(sessions.map((s) => s.thread)).toEqual(["newer", "older"]);
      expect(Object.keys(sessions[0] ?? {})).toEqual([
        "thread",
        "sessionId",
        "promptHash",
        "updatedAt",
      ]);
    });

    it("lists pending messages in queue order, with their keys in order", async () => {
      h.store.enqueue({
        id: "z-first",
        thread: "t1",
        from: "human",
        to: "planner",
        kind: "task",
        body: "one",
        hops: 0,
        createdAt: T2,
        replyTo: "r",
        cause: "c",
        team: "dev",
      });
      const second = h.fromHuman("planner", "two", "t2");
      h.store.claimNext("planner");
      h.store.release("z-first", "boom");

      const { pending } = await activity();

      expect(pending.map((m) => m.id)).toEqual(["z-first", second.id]);
      expect(Object.keys(pending[0] ?? {})).toEqual([
        "id",
        "thread",
        "from",
        "to",
        "kind",
        "body",
        "hops",
        "createdAt",
        "replyTo",
        "cause",
        "team",
        "status",
        "attempts",
        "lastError",
        "attemptErrors",
      ]);
    });

    it("lists turns newest first, with their keys in order and metrics only when present", async () => {
      at(T1);
      const newer = turn("newer", {
        inputTokens: 5,
        cachedTokens: 0,
        outputTokens: 1,
        durationMs: 9,
      });
      at(T0);
      const older = turn("older");

      const { turns } = await activity();

      const keys = [
        "messageId",
        "thread",
        "from",
        "trigger",
        "output",
        "at",
        "stepCount",
        "audit",
      ];
      expect(turns.map((t) => t.messageId)).toEqual([newer.id, older.id]);
      expect(Object.keys(turns[0] ?? {})).toEqual([...keys, "metrics"]);
      expect(Object.keys(turns[1] ?? {})).toEqual(keys);
    });
  });

  describe("turn steps without the page loading them all", () => {
    const getPath = async (path: string) => {
      const app = createApp({
        ids: systemIds,
        clock: systemClock,
        store: h.store,
        agentsDir: join(h.root, "agents"),
        token: "t",
        port: 7777,
        rulesDir: RULES_DIR,
        ...prolog(join(h.root, "agents")),
      });
      return app.request(`http://127.0.0.1:7777${path}`, {
        headers: { authorization: "Bearer t" },
      });
    };

    it("counts a turn's steps in the agent details", async () => {
      const { runner } = h.setup({
        planner: [[send("writer", "draft it")], [text("Done.")]],
      });
      h.fromHuman("planner", "write a haiku");
      await runner.runOnce();
      // biome-ignore lint/suspicious/noExplicitAny: a JSON body checked field by field
      const body = (await (await getPath("/api/agents/planner")).json()) as any;
      expect(body.turns[0].stepCount).toBe(3);
    });

    it("serves the steps of one turn of the agent", async () => {
      const { runner } = h.setup({
        planner: [[send("writer", "draft it")], [text("Done.")]],
      });
      const first = h.fromHuman("planner", "write a haiku");
      await runner.runOnce();
      const res = await getPath(`/api/agents/planner/turns/${first.id}/steps`);
      expect(res.status).toBe(200);
      const steps = await res.json();
      expect(steps).toHaveLength(3);
      expect(steps).toEqual(h.store.turns.steps(first.id));
    });

    it("answers an unknown turn with its error body", async () => {
      h.writeAgent("planner", []);
      const res = await getPath("/api/agents/planner/turns/nope/steps");
      expect(res.status).toBe(404);
      expect(await res.text()).toBe('{"error":"no such turn of this agent"}');
    });

    it("is 404 for another agent's turn and for an unknown message", async () => {
      const { runner } = h.setup({
        planner: [[send("writer", "draft it")], [text("Done.")]],
      });
      const first = h.fromHuman("planner", "write a haiku");
      await runner.runOnce();
      expect(
        (await getPath(`/api/agents/writer/turns/${first.id}/steps`)).status,
      ).toBe(404);
      expect(
        (await getPath("/api/agents/planner/turns/nope/steps")).status,
      ).toBe(404);
      expect(
        (await getPath(`/api/agents/ghost/turns/${first.id}/steps`)).status,
      ).toBe(404);
    });
  });
});
