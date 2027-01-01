// The seven task tools of `/mcp/external` (ADR 0066, 0138), through
// `callExternalTool`: what they refuse, trim and ignore.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  callExternalTool,
  externalTools,
} from "../../../../src/adapters/in/mcp/external.ts";
import type { ExternalDeps } from "../../../../src/adapters/in/mcp/subscription/subscription.tools.ts";
import { GitWorkspaceGateway } from "../../../../src/adapters/out/git/git-workspace.gateway.ts";
import { EventBus } from "../../../../src/adapters/out/memory/event-bus.ts";
import { systemIds } from "../../../../src/adapters/out/system/ids.ts";
import { TASK_TOOL_SPECS } from "../../../../src/core/engine/task-tools/task-tool-specs.ts";
import { RefusedError } from "../../../../src/core/shared/refused.error.ts";
import type { TaskWorkspaceGateway } from "../../../../src/core/task/ports/out/task-workspace.gateway.ts";
import { systemClock } from "../../../clock.ts";
import { Harness } from "../../../harness.ts";
import { prolog } from "../../../prolog.ts";
import { fsProject, type TestProject } from "../../../support/agents.ts";
import { addExternal } from "../../../support/externals.ts";
import { moveTask, seedTask } from "../../../support/seed-task.ts";
import { withTasks } from "../../../support/tasks.ts";

type Args = Record<string, unknown>;

let h: Harness;
let deps: ExternalDeps;
let project: TestProject;
/** The folders `create_task` asked the workspace port for. */
let folders: (string | undefined)[];

beforeEach(() => {
  h = new Harness();
  h.setup({ planner: [] });
  const agentsDir = join(h.root, "agents");
  for (const id of ["planner", "writer"]) {
    const file = join(agentsDir, id, "agent.md");
    writeFileSync(
      file,
      readFileSync(file, "utf8").replace(
        "---\n",
        "---\naccepts_tasks_from: [external:term]\n",
      ),
    );
  }
  addExternal(h.store.externals, "term");
  folders = [];
  // Records what was asked for; every task gets the agent's default folder.
  const workspace: TaskWorkspaceGateway = {
    ...new GitWorkspaceGateway(),
    repoTop: (_root, path) => {
      folders.push(path);
      return { workspace: path };
    },
  };
  project = fsProject(agentsDir);
  deps = withTasks({
    store: h.store,
    gate: prolog(agentsDir).gate,
    project,
    workspace,
    clock: systemClock,
    ids: systemIds,
    events: new EventBus(),
  });
});
afterEach(() => h.cleanup());

const run = (name: string, args: Args, session?: string) =>
  callExternalTool(
    deps,
    "external:term",
    name,
    args,
    new AbortController().signal,
    session,
  );

/** The kind and message of the refusal of a call. */
async function refusal(name: string, args: Args) {
  try {
    await run(name, args);
  } catch (e) {
    if (!(e instanceof RefusedError)) throw e;
    return { kind: e.kind, message: e.message };
  }
  throw new Error(`${name} accepted ${JSON.stringify(args)}`);
}

const invalid = (message: string) => ({ kind: "invalid", message });
const nonEmpty = (field: string) =>
  invalid(`'${field}' must be a non-empty string`);
const atLeastZero = (field: string) =>
  invalid(`'${field}' must be a number >= 0`);

function idOf(out: unknown): string {
  if (
    typeof out === "object" &&
    out !== null &&
    "task_id" in out &&
    typeof out.task_id === "string"
  ) {
    return out.task_id;
  }
  throw new Error(`no task_id in ${JSON.stringify(out)}`);
}

/** `t_x`, term's own task, waiting on a question. */
function waiting() {
  seedTask(h.store.tasks, {
    id: "t_x",
    agent: "writer",
    requestedBy: "external:term",
    input: "work",
  });
  moveTask(h.store.tasks, "t_x", "working");
  moveTask(h.store.tasks, "t_x", "input-required", { question: "Tone?" });
}

const valid = { agent: "writer", input: "x" };

/** Tool, argument, the other arguments, the refused values (undefined: left out). */
type Refusals = [string, string, Args, unknown[]];

const rows = (table: Refusals[]) =>
  table.flatMap(([name, field, others, values]) =>
    values.map((value) => ({ name, field, others, value })),
  );

const required = [undefined, 5, "", " \n\t ", null];
const optional = [5, "", " \n\t ", null];
const notNumbers = ["5", -1, null];

describe("task tools: refused arguments", () => {
  it.each(
    rows([
      ["list_agents", "workspace", {}, optional],
      ["create_task", "agent", { input: "x" }, required],
      ["create_task", "input", { agent: "writer" }, required],
      ["create_task", "workspace", valid, optional],
      ["get_task", "task_id", {}, required],
      ["watch_task", "task_id", {}, required],
      ["reply_task", "task_id", { message: "x" }, required],
      ["reply_task", "message", { task_id: "t_x" }, required],
      ["cancel_task", "task_id", {}, required],
    ]),
  )("$name refuses $field = $value as a string", async (row) => {
    const args = {
      ...row.others,
      ...(row.value !== undefined && { [row.field]: row.value }),
    };
    expect(await refusal(row.name, args)).toStrictEqual(nonEmpty(row.field));
  });

  it.each(
    rows([
      ["create_task", "wait_seconds", valid, notNumbers],
      ["watch_task", "after_seq", { task_id: "t_x" }, notNumbers],
      ["watch_task", "wait_seconds", { task_id: "t_x" }, notNumbers],
    ]),
  )("$name refuses $field = $value as a number", async (row) => {
    const args = { ...row.others, [row.field]: row.value };
    expect(await refusal(row.name, args)).toStrictEqual(atLeastZero(row.field));
  });

  it.each(["true", null])("list_tasks refuses open_only = %j", async (v) => {
    expect(await refusal("list_tasks", { open_only: v })).toStrictEqual(
      invalid("'open_only' must be true or false"),
    );
  });

  it.each(["-1", -1, "5", null])(
    "create_task with wait_seconds = %j creates no task",
    async (v) => {
      expect(
        await refusal("create_task", { ...valid, wait_seconds: v }),
      ).toStrictEqual(atLeastZero("wait_seconds"));
      expect(h.store.tasks.list()).toEqual([]);
    },
  );
});

describe("task tools: which of several wrong arguments is reported", () => {
  const bad = { agent: "", input: "", workspace: "", wait_seconds: -1 };

  it.each([
    ["create_task", "agent", bad, nonEmpty("agent")],
    ["create_task", "input", { ...bad, agent: "writer" }, nonEmpty("input")],
    ["create_task", "workspace", { ...bad, ...valid }, nonEmpty("workspace")],
    [
      "watch_task",
      "after_seq",
      { after_seq: -1, wait_seconds: -1, task_id: "" },
      atLeastZero("after_seq"),
    ],
    [
      "watch_task",
      "wait_seconds",
      { after_seq: 0, wait_seconds: -1, task_id: "" },
      atLeastZero("wait_seconds"),
    ],
    [
      "reply_task",
      "task_id",
      { task_id: "", message: "" },
      nonEmpty("task_id"),
    ],
  ])("%s reports %s first", async (name, _field, args, expected) => {
    expect(await refusal(name, args)).toStrictEqual(expected);
  });
});

describe("task tools: budget_usd", () => {
  it("create_task remembers budget_usd and answers show it only then", async () => {
    const set = idOf(await run("create_task", { ...valid, budget_usd: 0.01 }));
    const plain = idOf(await run("create_task", valid));
    expect(h.store.tasks.get(set)).toMatchObject({
      budgetUsd: 0.01,
      requestedBudgetUsd: 0.01,
    });
    expect(await run("get_task", { task_id: set })).toMatchObject({
      requested_budget_usd: 0.01,
    });
    expect(await run("get_task", { task_id: plain })).not.toHaveProperty(
      "requested_budget_usd",
    );
    const list = await run("list_tasks", {});
    const line = (id: string) =>
      expect.objectContaining({ task_id: id, requested_budget_usd: 0.01 });
    expect(list).toMatchObject({ tasks: expect.arrayContaining([line(set)]) });
    expect(list).not.toMatchObject({
      tasks: expect.arrayContaining([line(plain)]),
    });
  });

  it.each(["5", 0, -1, null])(
    "create_task refuses budget_usd = %j and creates no task",
    async (budget_usd) => {
      await expect(
        run("create_task", { ...valid, budget_usd }),
      ).rejects.toThrow("budget_usd");
      expect(h.store.tasks.list()).toEqual([]);
    },
  );

  it("only the external create_task has budget_usd in its input schema", () => {
    const external = externalTools().find((t) => t.name === "create_task");
    const turn = TASK_TOOL_SPECS.find((t) => t.name === "create_task");
    expect(external?.inputSchema).toMatchObject({
      properties: { budget_usd: { type: "number" } },
    });
    expect(turn?.parameters).not.toHaveProperty("properties.budget_usd");
  });
});

describe("task tools: trimmed strings", () => {
  it("list_agents trims the workspace", async () => {
    const specs = vi.spyOn(project.agents, "all");
    await run("list_agents", { workspace: "  /some/repo \n" });
    expect(specs).toHaveBeenCalledWith("/some/repo");
  });

  it("create_task trims the agent, input and workspace", async () => {
    // Only an agent that works in a folder may be named one.
    const file = join(h.root, "agents", "planner", "agent.md");
    writeFileSync(
      file,
      readFileSync(file, "utf8").replace(
        "---\n",
        "---\nroute: claude-code\nworkspaces: [/some]\n",
      ),
    );
    const id = idOf(
      await run("create_task", {
        agent: " planner ",
        input: "  Draft it.\n",
        workspace: " /some/repo ",
      }),
    );
    expect(h.store.tasks.get(id)).toMatchObject({
      agent: "planner",
      input: "Draft it.",
    });
    expect(folders).toEqual(["/some/repo"]);
  });

  it.each([
    ["get_task", {}, "input-required"],
    ["watch_task", { wait_seconds: 0 }, "input-required"],
    ["reply_task", { message: "Casual." }, "working"],
    ["cancel_task", {}, "canceled"],
  ])("%s trims the task_id", async (name, others, state) => {
    waiting();
    expect(await run(name, { ...others, task_id: " t_x \n" })).toMatchObject({
      state,
    });
  });

  it("reply_task trims the message", async () => {
    waiting();
    await run("reply_task", { task_id: "t_x", message: "  Casual.\n" });
    expect(h.store.threadMessages("task:t_x").at(-1)?.body).toBe("Casual.");
  });
});

describe("task tools: accepted calls", () => {
  it.each([
    ["list_agents", {}, { teams: [] }],
    ["create_task", valid, { agent: "writer", state: "submitted" }],
    ["list_tasks", {}, { tasks: [{ task_id: "t_x" }] }],
    ["get_task", { task_id: "t_x" }, { task_id: "t_x", question: "Tone?" }],
    [
      "watch_task",
      { task_id: "t_x", wait_seconds: 0 },
      { state: "input-required" },
    ],
    ["reply_task", { task_id: "t_x", message: "ok" }, { state: "working" }],
    ["cancel_task", { task_id: "t_x" }, { state: "canceled" }],
  ])("%s ignores an unknown argument", async (name, args, expected) => {
    waiting();
    expect(await run(name, { ...args, extra: 42 })).toMatchObject(expected);
  });

  it("create_task with wait_seconds 0 returns at once", async () => {
    expect(
      await run("create_task", { ...valid, wait_seconds: 0 }),
    ).toMatchObject({ state: "submitted" });
  });

  it("create_task subscribes the session to its task", async () => {
    const id = idOf(await run("create_task", valid, "s1"));
    expect(await run("list_subscriptions", {}, "s1")).toMatchObject({
      subscriptions: [{ target: `task:${id}` }],
    });
  });
});
