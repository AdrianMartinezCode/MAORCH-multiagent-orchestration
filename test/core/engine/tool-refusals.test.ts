import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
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
import type { AuditEntry } from "../../../src/core/gate/domain/model/audit-entry.ts";
import { RefusedError } from "../../../src/core/shared/refused.error.ts";
import type { ToolCall } from "../../../src/core/turn/domain/model/tool-call.ts";
import { registry } from "../../../src/features/registry.ts";
import { systemClock } from "../../clock.ts";
import { hostPorts } from "../../ports.ts";
import { prolog } from "../../prolog.ts";
import { fsProject, projectDeps } from "../../support/agents.ts";
import { enqueue } from "../../support/messages.ts";
import { approvalApi, featuresApi, taskApi } from "../../support/tasks.ts";

// A planner that may message the writer; calls go through agentbus, so the
// audit row is written at once.
const chain = () => {
  const root = mkdtempSync(join(tmpdir(), "tool-refusals-"));
  const agentsDir = join(root, "agents");
  const edges = { planner: "writer", writer: "planner" };
  for (const [id, canMessage] of Object.entries(edges)) {
    mkdirSync(join(agentsDir, id), { recursive: true });
    writeFileSync(
      join(agentsDir, id, "agent.md"),
      `---\nmodel: m\ncan_message: [${canMessage}]\naccepts_tasks_from: ["*"]\n---\nYou are ${id}.\n`,
    );
  }
  const store = new SqliteDatabase(join(root, "agents.db"));
  onTestFinished(() => {
    store.close();
    rmSync(root, { recursive: true, force: true });
  });
  const gate = prolog(agentsDir).gate;
  const events = new EventBus();
  const project = fsProject(agentsDir);
  const effects = newEffects();
  const written: AuditEntry[] = [];
  const useCase = new RunToolCallUseCase({
    toolOffers: new RegistryToolOfferReader(store),
    auditLog: {
      audit: (entry) => {
        written.push(entry);
      },
    },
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
  const run = (call: ToolCall) =>
    useCase.execute(new RunToolCallCommand(call, effects, scope, "agentbus"));
  return { run, effects, written };
};

const createTask: ToolCall = {
  id: "c1",
  name: "create_task",
  args: { agent: "writer", input: "do it" },
};
// Not offered to the planner, which reads no adaptive workflow.
const getPlan: ToolCall = {
  id: "c1",
  name: "get_plan",
  args: { workflow: "w" },
};

type Method = "execute" | "prepare" | "toAction";

/** Makes one method of a registry tool act as `impl` for this test. */
function replace(name: string, method: Method, impl: () => unknown) {
  const tool = registry.tools.get(name);
  if (!tool) throw new Error(`no tool ${name}`);
  // `get_plan` is retired, which answers before it is parsed: here it stands
  // for a tool that is only not offered, as it was.
  const { retired } = tool;
  delete tool.retired;
  onTestFinished(() => {
    if (retired) tool.retired = retired;
  });
  const spy = vi.spyOn(tool as Required<typeof tool>, method);
  spy.mockImplementation(impl as never);
  onTestFinished(() => spy.mockRestore());
  return spy;
}

const refuse = () => {
  throw new RefusedError("no such thing", "invalid");
};

/** What a call left behind, without what differs between two runs. */
const left = ({ effects, written }: ReturnType<typeof chain>) =>
  JSON.parse(
    JSON.stringify({ effects, written }, (key, value) =>
      ["id", "at", "messageId", "durationMs"].includes(key) ? null : value,
    ),
  );

describe("a DomainError from a feature tool", () => {
  it("ends an execute as the tool's error text, decided and audited as a returned one", async () => {
    const returned = chain();
    const thrown = chain();
    const spy = replace("create_task", "execute", () => "error: no such thing");
    const expected = await returned.run(createTask);
    spy.mockImplementation(refuse);

    const result = await thrown.run(createTask);

    expect(expected).toBe("error: no such thing");
    expect(returned.written).toEqual([
      expect.objectContaining({ decision: "allow" }),
    ]);
    expect(result).toBe(expected);
    expect(left(thrown)).toEqual(left(returned));
  });

  it.each([
    ["prepare", "prepare", createTask],
    ["toAction of an offered tool", "toAction", createTask],
    ["toAction of a tool not offered to the agent", "toAction", getPlan],
  ] as const)(
    "ends a call as its error text from %s",
    async (_case, method, call) => {
      const { run, effects } = chain();
      replace(call.name, method, refuse);

      const result = await run(call);

      expect(result).toBe("error: no such thing");
      expect(effects.steps).toEqual([
        expect.objectContaining({ name: call.name, result }),
      ]);
      expect(effects.outgoing).toEqual([]);
    },
  );
});

describe("any other error from a feature tool", () => {
  it.each([
    ["execute", "execute", createTask],
    ["prepare", "prepare", createTask],
    ["toAction of an offered tool", "toAction", createTask],
    ["toAction of a tool not offered to the agent", "toAction", getPlan],
  ] as const)("escapes the call from %s", async (_case, method, call) => {
    const { run } = chain();
    replace(call.name, method, () => {
      throw new TypeError("broken");
    });

    await expect(run(call)).rejects.toThrow(new TypeError("broken"));
  });
});
