import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { FsAgentFolderReader } from "../../../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { EventBus } from "../../../src/adapters/out/memory/event-bus.ts";
import { RegistryToolOfferReader } from "../../../src/adapters/out/registry/registry-tool-offer.reader.ts";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import {
  RunToolCallCommand,
  type ToolScope,
} from "../../../src/core/engine/run-tool-call/run-tool-call.command.ts";
import { RunToolCallUseCase } from "../../../src/core/engine/run-tool-call/run-tool-call.use-case.ts";
import { newEffects } from "../../../src/core/engine/run-tool-call/turn-effects.ts";
import type { ToolPath } from "../../../src/core/engine/tool-call/interceptor.ts";
import type { AuditEntry } from "../../../src/core/gate/domain/model/audit-entry.ts";
import type { AuditLog } from "../../../src/core/gate/ports/out/audit.log.ts";
import type { ToolCall } from "../../../src/core/turn/domain/model/tool-call.ts";
import { systemClock } from "../../clock.ts";
import { hostPorts } from "../../ports.ts";
import { prolog } from "../../prolog.ts";
import { fsProject, projectDeps } from "../../support/agents.ts";
import { enqueue } from "../../support/messages.ts";
import { approvalApi, featuresApi, taskApi } from "../../support/tasks.ts";

// A planner that may message the writer but not the editor.
const chain = () => {
  const root = mkdtempSync(join(tmpdir(), "run-tool-call-"));
  const agentsDir = join(root, "agents");
  const edges = { planner: "writer", writer: "planner", editor: "" };
  for (const [id, canMessage] of Object.entries(edges)) {
    mkdirSync(join(agentsDir, id), { recursive: true });
    writeFileSync(
      join(agentsDir, id, "agent.md"),
      `---\nmodel: m\ncan_message: [${canMessage}]\n---\nYou are ${id}.\n`,
    );
  }
  const store = new SqliteDatabase(join(root, "agents.db"));
  onTestFinished(() => {
    store.close();
    rmSync(root, { recursive: true, force: true });
  });
  const gate = prolog(agentsDir).gate;
  const decide = vi.spyOn(gate, "decide");
  const events = new EventBus();
  const published: Parameters<Parameters<EventBus["subscribe"]>[0]>[0][] = [];
  events.subscribe((e) => {
    published.push(e);
  });
  const project = fsProject(agentsDir);
  const effects = newEffects();
  const written: AuditEntry[] = [];
  // How many messages were held when each row was written: none, before execute.
  const sentWhenWritten: number[] = [];
  const auditLog: Pick<AuditLog, "audit"> = {
    audit: (entry) => {
      written.push(entry);
      sentWhenWritten.push(effects.outgoing.length);
    },
  };
  const useCase = new RunToolCallUseCase({
    toolOffers: new RegistryToolOfferReader(store),
    auditLog,
    gate,
    events,
    clock: systemClock,
    ...hostPorts,
    features: featuresApi({ store, project }),
    ...projectDeps(project),
    approvals: approvalApi({ store, events }),
    tasks: taskApi({
      store,
      gate,
      project,
      events,
      clock: systemClock,
      ...hostPorts,
    }),
  });
  const agent = new FsAgentFolderReader({
    dir: join(agentsDir, "planner"),
    memoryRoot: join(root, "data", "memory"),
  });
  const trigger = enqueue(store, {
    thread: "t1",
    from: "human",
    to: "planner",
    kind: "tell",
    body: "go",
    hops: 0,
  });
  const scope: ToolScope = {
    trigger,
    spec: agent.load(),
    agent,
    tools: new Map(),
    thread: { id: "t1", hops: 0, turns: 0 },
  };
  const run = (call: ToolCall, path?: ToolPath) =>
    useCase.execute(new RunToolCallCommand(call, effects, scope, path));
  return {
    run,
    effects,
    decide,
    published,
    trigger,
    written,
    sentWhenWritten,
  };
};

const send = (to: string): ToolCall => ({
  id: "c1",
  name: "send_message",
  args: { to, body: "hello" },
});

it("holds an allowed call's effects and announces its result", async () => {
  const { run, effects, published, trigger } = chain();
  const call = send("writer");

  const result = await run(call);

  expect(result).not.toMatch(/^(error|denied)/i);
  expect(effects.toolCalls).toEqual([call]);
  expect(effects.steps).toEqual([
    {
      kind: "tool_call",
      name: "send_message",
      args: call.args,
      result,
      decision: expect.anything(),
    },
  ]);
  expect(effects.audit).toHaveLength(1);
  expect(effects.outgoing).toEqual([
    expect.objectContaining({ to: "writer", body: "hello" }),
  ]);
  const [entry] = effects.audit;
  expect(published.filter((e) => e.type === "tool_result")).toEqual([
    {
      type: "tool_result",
      at: expect.any(String),
      agent: "planner",
      messageId: trigger.id,
      call,
      result,
      decision: expect.anything(),
      audit: { action: entry?.action, args: entry?.args },
    },
  ]);
});

it("answers an invalid call with its error without asking the gate", async () => {
  const { run, effects, decide } = chain();
  const call = { ...send("writer"), invalid: "arguments are not JSON" };

  const result = await run(call);

  expect(result).toBe("error: arguments are not JSON");
  expect(effects.steps).toEqual([
    { kind: "tool_call", name: "send_message", args: call.args, result },
  ]);
  expect(effects.audit).toEqual([]);
  expect(decide).not.toHaveBeenCalled();
});

it("sends nothing for a denied call and audits it", async () => {
  const { run, effects } = chain();

  await run(send("editor"));

  expect(effects.outgoing).toEqual([]);
  expect(effects.audit).toHaveLength(1);
});

it("writes an allowed agentbus call's audit at once, not with the commit", async () => {
  const { run, effects, published, trigger, written, sentWhenWritten } =
    chain();

  await run(send("writer"), "agentbus");

  expect(written).toEqual([
    expect.objectContaining({
      agent: "planner",
      decision: "allow",
      messageId: trigger.id,
    }),
  ]);
  expect(sentWhenWritten).toEqual([0]);
  expect(effects.outgoing).toHaveLength(1);
  expect(effects.audit).toEqual([]);
  const [entry] = written;
  expect(published.filter((e) => e.type === "tool_result")).toEqual([
    expect.objectContaining({
      audit: { action: entry?.action, args: entry?.args },
    }),
  ]);
});

it("writes a denied agentbus call's audit at once, not with the commit", async () => {
  const { run, effects, published, written } = chain();

  await run(send("editor"), "agentbus");

  expect(written).toEqual([expect.objectContaining({ decision: "deny" })]);
  expect(effects.outgoing).toEqual([]);
  expect(effects.audit).toEqual([]);
  const [entry] = written;
  expect(published.filter((e) => e.type === "tool_result")).toEqual([
    expect.objectContaining({
      audit: { action: entry?.action, args: entry?.args },
    }),
  ]);
});

it("leaves the audit log alone on the default native path", async () => {
  const { run, effects, written } = chain();

  await run(send("writer"));

  expect(effects.audit).toHaveLength(1);
  expect(written).toEqual([]);
});
