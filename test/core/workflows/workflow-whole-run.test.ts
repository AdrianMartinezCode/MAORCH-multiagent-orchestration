// A drawn graph of two steps from `start` to the report, on a whole stack, with
// scripted agents that only call tools.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { expect, it, onTestFinished } from "vitest";
import { FakeModel } from "../../../src/adapters/out/fake/fake-model.ts";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { startStack } from "../../../src/main/stack.ts";
import { lastToolResult } from "../../harness.ts";
import { enqueue } from "../../support/messages.ts";
import { seedTask } from "../../support/seed-task.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";

const graph = content({
  nodes: [
    agentStep,
    { ...agentStep, id: "b", agent: "reviewer" },
    { id: "done", kind: "end", name: "done", result: "success" },
  ],
  edges: [
    { from: "a", to: "b", on: "done" },
    { from: "b", to: "done", on: "done" },
  ],
});

it("runs from `start` to the report", { timeout: 60_000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "workflow-run-"));
  for (const id of ["planner", "builder", "reviewer"]) {
    mkdirSync(join(root, "agents", id), { recursive: true });
    writeFileSync(
      join(root, "agents", id, "agent.md"),
      `---\nmodel: default\ncan_message: [builder, reviewer]\naccepts_tasks_from: ["*"]\n---\nYou are ${id}.\n`,
    );
  }
  mkdirSync(join(root, "data"));
  const store = new SqliteDatabase(join(root, "data", "agents.db"));

  const results: string[] = [];
  let started = false;
  let report = "";
  const model = new FakeModel((req) => {
    const result = lastToolResult(req.messages);
    if (result !== undefined) {
      results.push(String(result));
      return [FakeModel.text("ok")];
    }
    const tools = (req.tools ?? []).map((t) => t.name);
    if (tools.includes("finish_node")) {
      return [FakeModel.toolCall("finish_node", { outcome: "done" })];
    }
    if (!started && tools.includes("workflow")) {
      started = true;
      const call = { action: "start", graph, budget_usd: 1 };
      return [FakeModel.toolCall("workflow", call)];
    }
    report = String(req.messages.at(-1)?.content);
    return [FakeModel.text("The run is over.")];
  });

  const stack = await startStack({
    store,
    agentsDir: join(root, "agents"),
    rulesDir: join(import.meta.dirname, "../../../rules"),
    port: 0,
    models: { get: () => model },
    workflowTool: ["planner"],
  });
  onTestFinished(async () => {
    await stack.close();
    store.close();
    rmSync(root, { recursive: true, force: true });
  });

  const task = seedTask(store.tasks, {
    agent: "planner",
    requestedBy: "human",
    input: "go",
  }).id;
  enqueue(store, {
    thread: `task:${task}`,
    from: "human",
    to: "planner",
    kind: "task",
    body: "go",
    hops: 0,
  });

  const run = () => store.workflowRuns.ofOwnerTask(task)[0];
  for (let i = 0; i < 100; i++) {
    await stack.dispatcher.runUntilIdle();
    if (store.tasks.get(task)?.state === "completed") break;
    await sleep(250);
  }

  const id = run()?.id as string;
  expect(run()?.status).toBe("ended");
  expect(
    store.workflowRuns.attempts(id).map((a) => [a.node, a.outcome]),
  ).toEqual([
    ["a", "done"],
    ["b", "done"],
  ]);
  expect(results[0]).toContain("End your turn");
  expect(results.slice(1)).toEqual([
    "Stored. End your turn.",
    "Stored. End your turn.",
  ]);
  expect(report).toContain("of workflow `review-loop` is over, as `success`");
  expect(store.tasks.get(task)?.state).toBe("completed");
});
