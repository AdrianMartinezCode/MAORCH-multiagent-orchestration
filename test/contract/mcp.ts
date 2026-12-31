// Characterization of the two MCP endpoints: what each agent and outside
// caller is offered, and what a call with bad arguments answers.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { loadAllAgents } from "../../src/adapters/out/definitions/agents.ts";
import { addExternal } from "../support/externals.ts";
import { enqueue } from "../support/messages.ts";
import { snapshot } from "./snapshot.ts";
import type { Opened, World } from "./world.ts";

type Json = Record<string, unknown>;
type Tool = {
  name: string;
  description: string;
  inputSchema: { properties?: Record<string, { type?: unknown }> };
};
type Call = (method: string, params?: Json) => Promise<Json>;

/** Agents with the permission keys the fixture's own agents lack. */
const EXTRA: Record<string, string> = {
  "x-judge": "judges_evals: true",
  "x-labeller": "labels_evals: true",
  "x-runner": "runs_evals: lead",
  "x-manager":
    "manages_tasks: true\nhandles_feedback: true\nmanages_plugins: true",
};
const AGENTS = ["lead", "builder", "researcher", ...Object.keys(EXTRA)];
const CALLERS = { plain: {}, approver: { canApprove: true } };

/** A JSON-RPC client of `path` with `token`. */
function client(o: Opened, path: string, token: string): Call {
  return async (method, params = {}) => {
    const res = await o.request(path, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const body = (await res.json()) as Json;
    if (res.status !== 200) throw new Error(JSON.stringify(body));
    return body;
  };
}

/** The internal endpoint, in an open turn of `agentId`. */
function internal(world: World, o: Opened, agentId: string): Call {
  const agent = loadAllAgents(
    join(world.root, "agents"),
    [],
    o.memoryRoot,
  ).find((a) => a.id === agentId);
  if (!agent) throw new Error(`no agent ${agentId}`);
  const message = enqueue(o.store, {
    thread: "t-contract",
    from: "human",
    to: agentId,
    kind: "tell",
    body: "Check the contract.",
    hops: 0,
  });
  const turn = o.turns.open({ agent, message, workdir: "/home/demo/repo" });
  return client(o, "/mcp", turn.token);
}

/** The outside endpoint, as a new external caller. */
function outside(o: Opened, name: keyof typeof CALLERS): Call {
  const { token } = addExternal(
    o.store.externals,
    `contract-${name}`,
    CALLERS[name],
  );
  return client(o, "/mcp/external", token);
}

async function list(call: Call) {
  const response = await call("tools/list");
  if (!response.result) throw new Error(JSON.stringify(response));
  return (response.result as { tools: Tool[] }).tools;
}

/** For every argument of the schema, a value of another type. */
function wrongTyped(tool: Tool): Json {
  const properties = Object.entries(tool.inputSchema.properties ?? {});
  if (properties.length === 0) return { unexpected: 1 };
  return Object.fromEntries(
    properties.map(([name, { type }]) => [
      name,
      type === "number" || type === "integer"
        ? "many"
        : type === "boolean"
          ? "yes"
          : type === "array" || type === "object"
            ? "one"
            : 123,
    ]),
  );
}

async function answer(call: Call, name: string, args: Json) {
  const response = await call("tools/call", { name, arguments: args });
  if (response.error) return { protocolError: response.error };
  const result = response.result as {
    content: { text: string }[];
    isError?: boolean;
  };
  const text = result.content.map((c) => c.text).join("\n");
  const isError = result.isError === true;
  if (isError) return { isError, text };
  // A call that was accepted: its answer as data, so the masker reads it.
  try {
    return { isError, json: JSON.parse(text) as unknown };
  } catch {
    return { isError, text };
  }
}

/** A call, with arguments that may name the task the case's first call made. */
type Asked = [tool: string, args: (made: string) => Json];

/** A task id that names no task, spelled so the masker leaves it. */
const NONE = "t_missing";
const newTask = (agent: string, more: Json = {}): Asked => [
  "create_task",
  () => ({ agent, input: "Find the limits.", ...more }),
];
const onMade = (tool: string, more: Json = {}): Asked => [
  tool,
  (made) => ({ task_id: made, ...more }),
];
const on = (tool: string, id: string, more: Json = {}): Asked => [
  tool,
  () => ({ task_id: id, ...more }),
];

/**
 * Task calls with well-formed arguments, per caller, run in order on one
 * world: what each answers when it is accepted and when it is refused.
 */
const OUTSIDE_TASK_CALLS: Asked[] = [
  newTask("researcher"),
  onMade("get_task"),
  onMade("watch_task", { wait_seconds: 0 }),
  ["list_tasks", () => ({})],
  onMade("reply_task", { message: "Cost." }),
  onMade("cancel_task"),
  on("get_task", NONE),
  newTask("nobody"),
  newTask("reviewer"),
  newTask("builder", { workspace: "/home/demo/nowhere" }),
];

/**
 * Tasks of the seed's, which none of these callers created: a finished one,
 * one of a team and one below another, for the fields only they have.
 */
type Seeded = { done: string; ofTeam: string; child: string };

const agentTaskCalls = (seeded: Seeded): Record<string, Asked[]> => ({
  "x-manager": [
    on("get_task", seeded.done),
    ["list_tasks", () => ({ all: true })],
    on("get_task", NONE),
    on("get_task", seeded.ofTeam),
    on("get_task", seeded.child),
  ],
  lead: [
    newTask("researcher"),
    on("get_task", seeded.done),
    ["update_task", () => ({ state: "completed", message: "Done." })],
    newTask("nobody"),
  ],
  researcher: [newTask("planner")],
});

export function mcpSuite(world: () => World) {
  describe("mcp", () => {
    const folders = () =>
      Object.keys(EXTRA).map((id) => join(world().root, "agents", id));

    beforeAll(() => {
      for (const [id, keys] of Object.entries(EXTRA)) {
        const dir = join(world().root, "agents", id);
        mkdirSync(dir);
        writeFileSync(
          join(dir, "agent.md"),
          `---\nname: ${id}\nrunner: claude-sdk\nmodel: opus\nworkspaces: ["~"]\ncan_message: [lead]\n${keys}\n---\nPrompt.\n`,
        );
      }
    });
    afterAll(() => {
      for (const dir of folders())
        rmSync(dir, { recursive: true, force: true });
    });

    /** Each caller's tools, and each tool's definition once per variant. */
    async function lists(
      prefix: string,
      who: readonly string[],
      connect: (o: Opened, id: string) => Call,
    ) {
      const entries: Record<string, unknown> = {};
      const defined = new Map<string, string>();
      for (const id of who) {
        const o = world().open();
        try {
          const tools = await list(connect(o, id));
          entries[`${prefix} :: tools of ${id}`] = tools.map((t) => t.name);
          for (const t of tools) {
            const text = JSON.stringify(t);
            const known = defined.get(t.name);
            if (known === text) continue;
            const variant = known === undefined ? "" : ` (as ${id} sees it)`;
            if (known === undefined) defined.set(t.name, text);
            entries[`${prefix} tool ${t.name}${variant}`] = world().mask(
              t,
              1000,
            );
          }
        } finally {
          o.close();
        }
      }
      return entries;
    }

    /** Every tool anyone is offered, called with no and with wrong arguments. */
    async function calls(
      who: readonly string[],
      connect: (o: Opened, id: string) => Call,
    ) {
      const tools = new Map<string, { id: string; tool: Tool }>();
      for (const id of who) {
        const o = world().open();
        for (const tool of await list(connect(o, id))) {
          if (!tools.has(tool.name)) tools.set(tool.name, { id, tool });
        }
        o.close();
      }
      const entries: Record<string, unknown> = {};
      for (const [name, { id, tool }] of tools) {
        for (const [kind, args] of [
          ["missing arguments", {}],
          ["wrong types", wrongTyped(tool)],
        ] as const) {
          const o = world().open();
          try {
            entries[`${name} :: ${kind}`] = world().mask(
              { as: id, ...(await answer(connect(o, id), name, args)) },
              3,
            );
          } finally {
            o.close();
          }
        }
      }
      return entries;
    }

    const asAgent = (o: Opened, id: string) => internal(world(), o, id);
    const asCaller = (o: Opened, id: string) =>
      outside(o, id as keyof typeof CALLERS);
    // The approver first: it is offered every outside tool.
    const callers = ["approver", "plain"];

    it("offers each agent its tools on /mcp", async () => {
      snapshot("mcp-internal-tools", await lists("/mcp", AGENTS, asAgent));
    });

    it("offers outside callers their tools on /mcp/external", async () => {
      snapshot(
        "mcp-external-tools",
        await lists("/mcp/external", callers, asCaller),
      );
    });

    it("answers bad arguments of the bus tools", async () => {
      snapshot("mcp-internal-calls", await calls(AGENTS, asAgent));
    });

    it("answers bad arguments of the outside tools", async () => {
      snapshot("mcp-external-calls", await calls(callers, asCaller));
    });

    it("answers the task calls it accepts and refuses", async () => {
      const entries: Record<string, unknown> = {};
      async function ask(who: string, connect: typeof asAgent, asked: Asked[]) {
        const o = world().open();
        try {
          const call = connect(o, who);
          let made = NONE;
          for (const [index, [tool, args]] of asked.entries()) {
            const sent = args(made);
            const got = await answer(call, tool, sent);
            // The new task's id: in its JSON, or in the sentence saying so.
            if (index === 0 && tool === "create_task") {
              made = JSON.stringify(got).match(/t_[0-9a-f]{8}/)?.[0] ?? NONE;
            }
            entries[`${who} :: ${index} ${tool}`] = world().mask({
              args: sent,
              ...got,
            });
          }
        } finally {
          o.close();
        }
      }
      const first = world().open();
      const tasks = first.store.tasks.list({
        limit: 1000,
        allUnfinished: true,
      });
      first.close();
      const done = tasks.find((t) =>
        t.input.startsWith("Compare durable queues"),
      );
      const ofTeam = tasks.find((t) => t.team);
      const child = tasks.find((t) => t.parentTaskId);
      if (!done || !ofTeam || !child) throw new Error("no such seeded task");
      const seeded = { done: done.id, ofTeam: ofTeam.id, child: child.id };
      await ask("approver", asCaller, OUTSIDE_TASK_CALLS);
      for (const [id, asked] of Object.entries(agentTaskCalls(seeded))) {
        await ask(id, asAgent, asked);
      }
      snapshot("mcp-task-calls", entries);
    });
  });
}
