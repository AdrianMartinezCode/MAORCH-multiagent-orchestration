// GET /api/workflows and /api/workflows/:name over shapes, runs and folders, as
// the server builds them (decision 11 of the cutover).
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { mapErrors } from "../../../src/adapters/in/http/error.mapper.ts";
import { workflowRoutes } from "../../../src/adapters/in/http/workflow/workflow.routes.ts";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteTaskRepository } from "../../../src/adapters/out/sqlite/sqlite-task.repository.ts";
import type { WorkflowRepository } from "../../../src/core/workflow/ports/out/workflow.repository.ts";
import { SqliteShapeRunsReader } from "../../../src/features/workflows/adapters/out/sqlite/sqlite-shape-runs.reader.ts";
import { SqliteTaskPlaceReader } from "../../../src/features/workflows/adapters/out/sqlite/sqlite-task-place.reader.ts";
import { workflowModule } from "../../../src/main/workflow.module.ts";
import {
  entry,
  fakeWorkflows,
  listingOf,
  listSubtasksOf,
} from "../../core/workflow/fakes.ts";
import { runRows } from "../../support/run-rows.ts";

const NODES = [
  { id: "build", kind: "agent", agent: "builder", instructions: "Build\nit" },
  { id: "verify", kind: "agent", agent: "verifier", instructions: "Verify" },
  { id: "ask", kind: "human", instructions: "Ship it?" },
  { id: "done", kind: "end", name: "done", result: "success" },
];

const at = (n: number) => `2027-01-01T00:00:0${n}.000Z`;

/** `folders` are the names that have a folder; no task of theirs is old. */
function world(folders: string[] = [], name = "quick-change") {
  const db = openDatabase(":memory:");
  const rows = runRows(db);
  const task = db.prepare(
    `INSERT INTO tasks (id, agent, requested_by, parent_task_id, thread, input,
       state, cost_usd, created_at, updated_at)
     VALUES (?, ?, 'human', ?, ?, ?, ?, 0, ?, ?)`,
  );
  const add = (
    id: string,
    input: string,
    state = "working",
    n = 0,
    parent: string | null = null,
  ) => task.run(id, "lead", parent, `task:${id}`, input, state, at(n), at(n));

  add("own", "Add a flag");
  add("t1", "Workflow: quick-change\n\nBuild", "completed", 1, "own");
  add("t2", "Workflow: quick-change\n\nVerify", "working", 2, "own");
  rows.version(name, "Build, then verify.", NODES);
  rows.run("r1", name, "own", { at: 3 });
  rows.graph("r1", NODES);
  rows.step("r1", "build", "t1", { outcome: "done" });
  rows.step("r1", "verify", "t2");

  const workflows = fakeWorkflows(
    listingOf({ workflows: folders.map((name) => entry(name)) }),
  );
  const app = new Hono();
  mapErrors(app);
  workflowRoutes(app, {
    workflowViews: workflowModule({
      store: {
        tasks: new SqliteTaskRepository(db),
        taskPlaces: new SqliteTaskPlaceReader(db),
        shapeRuns: new SqliteShapeRunsReader(db),
      },
      workflows: workflows as unknown as WorkflowRepository,
      agentsDir: "/nowhere",
      listSubtasks: listSubtasksOf([]),
    }),
  });
  const get = async (path: string) => {
    const res = await app.request(path);
    const text = await res.text();
    const body = res.ok ? JSON.parse(text) : text;
    return { status: res.status, body: body as never };
  };
  return { db, rows, add, get };
}

const row = {
  name: "quick-change",
  owner: "team",
  ownerId: "dev",
  description: "Build, then verify.",
  kind: "sequence",
  files: 3,
  subWorkflows: 0,
  attachedBy: [],
};

const run = {
  task: "own",
  title: "Add a flag",
  state: "working",
  requestedBy: "human",
  costUsd: 0,
  step: "verify",
  stepIndex: 2,
  steps: 3,
  thread: "task:own",
  createdAt: at(3),
};

describe("the workflow routes with shapes", () => {
  it("lists a shape with its runs, and no step as an old run", async () => {
    const { get } = world();
    expect(await get("/api/workflows")).toMatchObject({
      status: 200,
      body: { workflows: [{ ...row, runs: 1, running: 1 }] },
    });
  });

  it("answers a shape with its runs and its steps as they ran", async () => {
    const { get } = world();
    const { body } = await get("/api/workflows/quick-change");
    expect(body).toStrictEqual({
      ...row,
      dir: "shape:quick-change",
      errors: [],
      body: "",
      steps: [
        { id: "build", order: 1, title: "Build", agent: "builder" },
        { id: "verify", order: 2, title: "Verify", agent: "verifier" },
        { id: "ask", order: 3, title: "Ship it?", gate: "human" },
      ],
      runs: [run],
    });
  });

  it("makes one row of a shape and a folder, with the runs of both", async () => {
    const { get, add } = world(["dev-change"], "dev-change");
    add("old", "Workflow: dev-change\n\nBy the folder", "completed", 4);
    const list = await get("/api/workflows");
    expect(list.body).toMatchObject({
      workflows: [{ name: "dev-change", runs: 2, running: 1 }],
    });
    expect((list.body as { workflows: unknown[] }).workflows).toHaveLength(1);
    const detail = await get("/api/workflows/dev-change");
    expect(detail.body).toMatchObject({
      dir: entry("dev-change").dir,
      runs: [{ task: "old", title: "By the folder" }, run],
    });
  });

  it("lists an old run and its step once, and no run's task again", async () => {
    const { get, add, rows } = world(["dev-change"]);
    add("old", "Workflow: dev-change\n\nDo", "working", 4);
    add("old-step", "Workflow: dev-change\n\nStep", "working", 5, "old");
    // Its text names another workflow than the run it owns.
    add("named", "Workflow: dev-change\n\nMine", "working", 6);
    rows.run("r2", "quick-change", "named", { at: 7 });
    const { body } = await get("/api/workflows/dev-change");
    expect((body as { runs: { task: string }[] }).runs).toMatchObject([
      { task: "old" },
    ]);
  });

  it("answers 404 for a name that nothing has", async () => {
    expect((await world().get("/api/workflows/ghost")).status).toBe(404);
  });
});
