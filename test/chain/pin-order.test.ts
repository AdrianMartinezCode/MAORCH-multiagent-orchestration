// What the tool-call chain does and in which order, pinned before it is
// refactored: the step lists, then the audit row against the published events.

import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
} from "vitest";
import { handleAgentbus } from "../../src/adapters/in/mcp/turn/server.ts";
import { FsAgentFolderReader as Agent } from "../../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { RegistryToolOfferReader } from "../../src/adapters/out/registry/registry-tool-offer.reader.ts";
import type { SqliteDatabase } from "../../src/adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../../src/adapters/out/system/ids.ts";
import { DecideToolUseCommand } from "../../src/core/engine/decide-tool-use/decide-tool-use.command.ts";
import { OpenTurnRegistry } from "../../src/core/engine/open-turn.registry.ts";
import { CORE_STEPS } from "../../src/core/engine/tool-call/core-steps.ts";
import { HOOK_STEPS } from "../../src/core/engine/tool-call/hook-steps.ts";
import { newEffectSink } from "../../src/core/engine/tool-call/tool-call-chain.ts";
import type { GateResult } from "../../src/core/gate/domain/model/gate-result.ts";
import type { EventPublisher } from "../../src/core/shared/event.publisher.ts";
import { toolCallModule } from "../../src/main/tool-call.module.ts";
import { systemClock } from "../clock.ts";
import { hostPorts } from "../ports.ts";
import { fsProject, projectDeps } from "../support/agents.ts";
import { installProbes } from "../support/probe-feature.ts";
import {
  approvalApi,
  featuresApi,
  taskApi,
  taskPorts,
} from "../support/tasks.ts";
import { withToolUse } from "../support/tool-calls.ts";
import { ALLOW, DENY, World } from "./world.ts";

const world = new World();
afterAll(() => world.cleanup());

describe("a tool offered by turn", () => {
  let probes: ReturnType<typeof installProbes>;
  beforeAll(() => {
    probes = installProbes();
  });
  afterAll(() => probes.remove());
  beforeEach(() => {
    probes.ran.length = 0;
  });

  /** An MCP client of the agentbus server of lead's turn in `thread`. */
  async function agentbusClient(thread: string) {
    const { gate, gateInputs } = world.scriptedGate(ALLOW);
    const project = fsProject(world.agentsDir);
    const tasks = taskApi({
      store: world.store,
      gate,
      project,
      clock: systemClock,
      ...hostPorts,
    });
    const deps = {
      tasks,
      ...toolCallModule({
        auditLog: world.store,
        tasks,
        gate,
        approvals: approvalApi({ store: world.store }),
        features: featuresApi({ store: world.store, project }),
        ...projectDeps(project),
        ids: hostPorts.ids,
        clock: systemClock,
        toolOffers: new RegistryToolOfferReader(world.store),
      }),
    };
    const turn = openTurn(thread);
    const client = new Client({ name: "test", version: "0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL("http://127.0.0.1/mcp"), {
        fetch: async (url, init) =>
          handleAgentbus(new Request(String(url), init), turn, deps),
      }),
    );
    onTestFinished(() => client.close());
    return { client, gateInputs };
  }

  const probeNames = async (thread: string) => {
    const { client } = await agentbusClient(thread);
    const { tools } = await client.listTools();
    return tools.map((t) => t.name).filter((n) => n.endsWith("_probe"));
  };

  it("is listed by agentbus only in a turn it is offered in", async () => {
    expect(await probeNames("offered-to-lead")).toEqual([
      "gated_probe",
      "plain_probe",
    ]);
    expect(await probeNames("t1")).toEqual(["plain_probe"]);
  });

  it("is unknown to an agentbus call in a turn it is not offered in", async () => {
    const { client, gateInputs } = await agentbusClient("t1");
    const call = async (name: string) =>
      (await client.callTool({ name, arguments: {} })).content;
    expect(await call("gated_probe")).toEqual([
      { type: "text", text: "error: unknown tool 'gated_probe'" },
    ]);
    expect(gateInputs).toEqual([]);
    expect(probes.ran).toEqual([]);
    expect(await call("plain_probe")).toEqual([
      { type: "text", text: "plain_probe ran" },
    ]);
  });

  it("is unknown to a native call, unless offered in the turn", async () => {
    const refused = await world.call("gated_probe", {}, ALLOW, {
      thread: "t1",
    });
    expect(refused.outcome.content).toBe("error: unknown tool 'gated_probe'");
    expect(refused.gateInputs).toEqual([]);
    expect(refused.audit).toEqual([]);
    expect(probes.ran).toEqual([]);

    const offered = await world.call("gated_probe", {}, ALLOW, {
      thread: "offered-to-lead",
    });
    expect(offered.outcome.content).toBe("gated_probe ran");
    expect(offered.gateInputs).toHaveLength(1);
  });
});

it("CORE_STEPS are these stages and ids, in this order", () => {
  expect(CORE_STEPS.map((s) => [s.stage, s.id])).toEqual([
    ["resolve", "core:resolve"],
    ["guards", "core:guards"],
    ["gate", "core:gate"],
    ["approvals", "core:approvals"],
    ["audit", "core:audit"],
    ["execute", "core:execute"],
  ]);
  expect(CORE_STEPS.map((s) => s.core)).toEqual(CORE_STEPS.map(() => true));
});

it("HOOK_STEPS are these stages and ids, in this order, all core", () => {
  expect(HOOK_STEPS.map((s) => [s.stage, s.id])).toEqual([
    ["resolve", "hook:resolve"],
    ["gate", "core:gate"],
    ["gate", "hook:pass-through"],
    ["approvals", "core:approvals"],
    ["audit", "core:audit"],
    ["execute", "hook:execute"],
  ]);
  expect(HOOK_STEPS.map((s) => s.core)).toEqual(HOOK_STEPS.map(() => true));
});

/** One log of the audit rows and the published events, as they happen. */
function recorder() {
  const log: unknown[] = [];
  const store: SqliteDatabase = Object.create(world.store);
  store.audit = (row) => {
    log.push({ audit: row });
    world.store.audit(row);
  };
  const events: EventPublisher = {
    publish: (event) => {
      log.push({ event });
    },
  };
  return { log, store, events };
}

function openTurn(thread = "t1") {
  return new OpenTurnRegistry(systemIds).open({
    agent: new Agent({
      dir: join(world.agentsDir, "lead"),
      memoryRoot: world.memoryRoot,
    }),
    message: world.trigger(thread),
    workdir: world.root,
  });
}

/** One send_message to builder through the agentbus MCP handler. */
async function sendViaAgentbus(result: GateResult) {
  const { log, store, events } = recorder();
  const { gate } = world.scriptedGate(result);
  const turn = openTurn();
  const project = fsProject(world.agentsDir);
  const tasks = taskApi({
    store: world.store,
    gate,
    project,
    clock: systemClock,
    ...hostPorts,
  });
  const deps = {
    tasks,
    ...toolCallModule({
      auditLog: store,
      tasks,
      gate,
      events,
      approvals: approvalApi({ store: world.store, events }),
      features: featuresApi({ store, project }),
      ...projectDeps(project),
      ids: hostPorts.ids,
      clock: systemClock,
      toolOffers: new RegistryToolOfferReader(store),
    }),
  };
  const transport = new StreamableHTTPClientTransport(
    new URL("http://127.0.0.1/mcp"),
    {
      fetch: async (url, init) =>
        handleAgentbus(new Request(String(url), init), turn, deps),
    },
  );
  const client = new Client({ name: "test", version: "0" });
  await client.connect(transport);
  try {
    await client.callTool({
      name: "send_message",
      arguments: { to: "builder", body: "hi" },
    });
  } finally {
    await client.close();
  }
  return { log, turn };
}

it.each([
  ["allowed", ALLOW, "sent to builder"],
  ["denied", DENY, "denied by can_message"],
])(
  "an %s agentbus call writes its audit row, then publishes tool_result",
  async (_, result, content) => {
    const { log, turn } = await sendViaAgentbus(result);
    const call = {
      id: expect.any(String),
      name: "send_message",
      args: { to: "builder", body: "hi" },
    };
    const label = {
      action: "send_message",
      args: { to: "builder", body: "hi" },
    };
    const decision = { decision: result.decision, rule: result.rule };
    expect(log).toStrictEqual([
      {
        audit: {
          agent: "lead",
          ...label,
          ...decision,
          messageId: turn.message.id,
        },
      },
      {
        event: {
          type: "tool_result",
          agent: "lead",
          messageId: turn.message.id,
          call,
          result: content,
          decision,
          audit: label,
        },
      },
    ]);
    expect(turn.steps).toStrictEqual([
      {
        kind: "tool_call",
        name: "send_message",
        args: { to: "builder", body: "hi" },
        result: content,
        decision,
      },
    ]);
  },
);

it("a hook call passed through for the agentbus tool records nothing", async () => {
  const pass: GateResult = { decision: "allow", rule: "agentbus_tool/1" };
  const r = await world.hook(pass, "mcp__agentbus__send_message", {
    to: "builder",
    body: "hi",
  });
  expect(r.reply.hookSpecificOutput.permissionDecision).toBe("allow");
  expect(r.gateInputs).toHaveLength(1);
  expect(r.audit).toEqual([]);
  expect(r.turn.steps).toEqual([]);
  expect(r.events).toEqual([]);
  expect(r.effects.effects).toEqual([]);
});

it("an allowed hook call writes its audit row, then publishes tool_result", async () => {
  const { log, store, events } = recorder();
  const { gate } = world.scriptedGate(ALLOW);
  const turn = openTurn();
  const effects = newEffectSink();
  const approvals = approvalApi({ store: world.store, events });
  const { decideToolUse } = withToolUse({
    store,
    tasks: taskPorts(world.store),
    gate,
    approvals,
    events,
  });
  await decideToolUse.execute(
    new DecideToolUseCommand(
      turn,
      { tool: "Bash", input: { command: "ls" }, id: "tu1" },
      "hook",
      effects,
    ),
  );
  const label = { action: "tool:Bash", args: { command: "ls" } };
  const decision = { decision: "allow", rule: ALLOW.rule };
  expect(log).toStrictEqual([
    {
      audit: {
        agent: "lead",
        ...label,
        ...decision,
        messageId: turn.message.id,
      },
    },
    {
      event: {
        type: "tool_result",
        agent: "lead",
        messageId: turn.message.id,
        call: { id: "tu1", name: "Bash", args: { command: "ls" } },
        result: "allowed by test",
        decision,
      },
    },
  ]);
  expect(effects.effects).toEqual([{ kind: "permission" }]);
});
