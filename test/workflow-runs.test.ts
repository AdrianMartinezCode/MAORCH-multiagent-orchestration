// What the page and the CLI tell of workflows: the shapes that agents and teams
// recommend, and the runs from before shapes, which are tasks whose input starts
// "Workflow: <name>" and are in no run (ADR 0115, 0221).

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../src/adapters/out/system/ids.ts";
import type { Task } from "../src/core/task/domain/model/task.ts";
import { runWorkflowName } from "../src/core/task/domain/model/workflow-title.ts";
import { main } from "../src/main/cli-main.ts";
import { systemClock } from "./clock.ts";
import { prolog } from "./prolog.ts";
import { createApp } from "./support/app.ts";
import { enqueue } from "./support/messages.ts";
import { runRows } from "./support/run-rows.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";

const TOKEN = "test-token";
const BASE = "http://127.0.0.1:7777";
const auth = { authorization: `Bearer ${TOKEN}` };

let root: string;
let store: SqliteDatabase;
let app: Hono;

const write = (path: string, text: string) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};

const agent = (id: string, extra = "") =>
  write(
    join(root, "agents", id, "agent.md"),
    `---\nmodel: default\n${extra}---\nPrompt.\n`,
  );

const team = (id: string, lead: string, extra: string) =>
  write(
    join(root, "teams", id, "team.md"),
    `---\nname: ${id}\ndescription: The ${id} team\nlead: ${lead}\n${extra}---\nCharter.\n`,
  );

/** The shape `dev-change`, in the store and with no run. */
const storeShape = () => {
  const db = new Database(join(root, "agents.db"));
  const step = (id: string, agent: string) => ({
    id,
    kind: "agent",
    agent,
    instructions: `Do ${id}`,
  });
  runRows(db).version("dev-change", "From a request to a branch.", [
    step("spec", "lead"),
    step("build", "builder"),
    step("review", "reviewer"),
    step("fix", "builder"),
    { id: "done", kind: "end", name: "done", result: "success" },
  ]);
  db.close();
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "workflow-runs-"));
  store = new SqliteDatabase(join(root, "agents.db"));
  agent("lead");
  // Named by the agent and by its team: listed once.
  agent("builder", "workflows: [dev-change, ghost]\n");
  agent("reviewer");
  agent("scout");
  agent("loner");
  team(
    "dev",
    "lead",
    "members: [builder, reviewer, scout]\nworkflows: [dev-change]\n",
  );
  team("empty", "loner", "");
  const agentsDir = join(root, "agents");
  app = createApp({
    ids: systemIds,
    clock: systemClock,
    store,
    agentsDir,
    token: TOKEN,
    port: 7777,
    ...prolog(agentsDir),
  });
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

const get = async <T>(path: string): Promise<T> => {
  const res = await app.request(`${BASE}${path}`, { headers: auth });
  expect(res.status).toBe(200);
  return (await res.json()) as T;
};

const ask = (
  input: string,
  over: { agent?: string; parentTaskId?: string } = {},
) => {
  const task = seedTask(store.tasks, {
    agent: "lead",
    requestedBy: "human",
    input,
    ...over,
  });
  moveTask(store.tasks, task.id, "working");
  return task;
};

/** An open old run of a workflow that is nowhere, with one step handed out. */
const oldRun = () => {
  const run = ask(
    "Workflow: old-change, file: spec.md\nWorkspace: /repo\n\nAdd a page",
  );
  const step = ask("Workflow: old-change, file: review.md\n\nReview it", {
    agent: "reviewer",
    parentTaskId: run.id,
  });
  return { run, step };
};

describe("runWorkflowName", () => {
  it("reads the name after 'Workflow: ' and drops trailing punctuation", () => {
    expect(runWorkflowName("Workflow: dev-change, file: spec.md\nx")).toBe(
      "dev-change",
    );
    expect(runWorkflowName("Workflow: dev-change fix the bug")).toBe(
      "dev-change",
    );
    expect(runWorkflowName("Workflow: dev-change")).toBe("dev-change");
    expect(runWorkflowName("Workflow: dev-change.")).toBe("dev-change");
  });

  it("is undefined unless the input starts with it", () => {
    expect(runWorkflowName("workflow: dev-change")).toBeUndefined();
    expect(runWorkflowName("Please run Workflow: dev-change")).toBeUndefined();
    expect(runWorkflowName("\nWorkflow: dev-change")).toBeUndefined();
    expect(runWorkflowName("Workflow: ")).toBeUndefined();
    expect(runWorkflowName("")).toBeUndefined();
  });
});

describe("a task of an old run", () => {
  it("keeps its workflow's name, and has no step", async () => {
    const { run, step } = oldRun();
    const label = (t: Task | undefined) => [
      (t as { workflow?: string } | undefined)?.workflow,
      "step" in (t ?? {}),
    ];
    const all = await get<Task[]>("/api/tasks");
    expect(label(all.find((t) => t.id === run.id))).toEqual([
      "old-change",
      false,
    ]);
    const detail = await get<{ task: Task; children: Task[] }>(
      `/api/tasks/${run.id}`,
    );
    expect(label(detail.task)).toEqual(["old-change", false]);
    expect(label(detail.children[0])).toEqual(["old-change", false]);
    const below = await get<{ chain: Task[] }>(`/api/tasks/${step.id}`);
    expect(label(below.chain[0])).toEqual(["old-change", false]);
  });

  it("labels its thread, and a plain task has no label", async () => {
    const { run } = oldRun();
    const plain = ask("Fix the login page");
    for (const { thread } of [run, plain]) {
      enqueue(store, {
        thread,
        from: "human",
        to: "lead",
        kind: "task",
        body: "x",
        hops: 0,
      });
    }
    const threads = await get<Record<string, unknown>[]>("/api/threads");
    const row = (id: string) => threads.find((t) => t.id === id) ?? {};
    expect(row(run.thread)).toMatchObject({ workflow: "old-change" });
    expect(row(run.thread)).not.toHaveProperty("step");
    expect(row(plain.thread)).not.toHaveProperty("workflow");
    const { task } = await get<{ task: Task }>(`/api/tasks/${plain.id}`);
    expect(task).not.toHaveProperty("workflow");
  });
});

describe("GET /api/workflows", () => {
  const shapeRow = {
    name: "dev-change",
    owner: "team",
    ownerId: "dev",
    description: "From a request to a branch.",
    kind: "sequence",
    files: 4,
    subWorkflows: 0,
    attachedBy: ["agent:builder", "team:dev"],
    errors: [],
  };
  const oldRow = {
    name: "old-change",
    owner: "shared",
    kind: "sequence",
    files: 0,
    subWorkflows: 0,
    attachedBy: [],
    errors: [],
  };

  it("is empty of workflows with no shape and no run, and tells the names not there", async () => {
    expect(await get("/api/workflows")).toStrictEqual({
      workflows: [],
      errors: [],
      // `dev-change` is a default shape, which is known before it is in use.
      unresolved: [{ by: "agent:builder", name: "ghost" }],
    });
  });

  it("lists a shape with who names it, and old runs under a name no shape has", async () => {
    storeShape();
    oldRun();
    expect(await get("/api/workflows")).toStrictEqual({
      workflows: [
        { ...shapeRow, runs: 0, running: 0 },
        { ...oldRow, runs: 1, running: 1 },
      ],
      errors: [],
      unresolved: [{ by: "agent:builder", name: "ghost" }],
    });
  });

  it("answers the detail of an old run's name", async () => {
    const { run } = oldRun();
    expect(await get("/api/workflows/old-change")).toStrictEqual({
      ...oldRow,
      dir: "shape:old-change",
      body: "",
      steps: [],
      runs: [
        {
          task: run.id,
          title: "Add a page",
          state: "working",
          requestedBy: "human",
          costUsd: 0,
          steps: 0,
          thread: run.thread,
          createdAt: run.createdAt,
        },
      ],
    });
  });

  it("is what `pnpm cli workflows` prints", async () => {
    storeShape();
    oldRun();
    const out: string[] = [];
    const code = await main(
      [
        "workflows",
        "--db",
        join(root, "agents.db"),
        "--agents",
        join(root, "agents"),
      ],
      { out: (l) => out.push(l), err: (l) => out.push(l) },
    );
    expect(out).toEqual([
      "dev-change  (team dev)",
      "  From a request to a branch.",
      "  4 steps",
      "  attached by: agent:builder, team:dev",
      "old-change  (shared)",
      "  not in use: only its old runs are left",
      "  attached by: none",
      "not found:",
      '  agent:builder names "ghost"',
    ]);
    expect(code).toBe(0);
  });
});

describe("workflows on teams and agents", () => {
  beforeEach(storeShape);

  it("GET /api/teams lists the shapes a team names, [] for none", async () => {
    const teams =
      await get<{ id: string; workflows: string[] }[]>("/api/teams");
    expect(teams.map((t) => [t.id, t.workflows])).toStrictEqual([
      ["dev", ["dev-change"]],
      ["empty", []],
    ]);
  });

  it("GET /api/agents lists each shape with the steps naming the agent", async () => {
    const agents =
      await get<{ id: string; workflows?: unknown }[]>("/api/agents");
    const by = Object.fromEntries(agents.map((a) => [a.id, a.workflows]));
    const steps = (...steps: string[]) => [{ name: "dev-change", steps }];
    // scout is in team dev, but no step names it: its row has no `workflows`.
    expect(by).toStrictEqual({
      builder: steps("build", "fix"),
      lead: steps("spec"),
      loner: undefined,
      reviewer: steps("review"),
      scout: undefined,
    });
  });

  it("GET /api/agents/:id gives the names recommended to it, its own and its team's", async () => {
    for (const [id, names] of [
      ["builder", ["dev-change"]],
      ["scout", ["dev-change"]],
      ["loner", []],
    ] as const) {
      const d = await get<{ workflows: string[] }>(`/api/agents/${id}`);
      expect(d.workflows, id).toStrictEqual(names);
    }
  });
});
