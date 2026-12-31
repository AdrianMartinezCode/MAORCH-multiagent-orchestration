import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FakeScript } from "../src/adapters/out/fake/fake-model.ts";
import { SettleTaskRunCommand } from "../src/core/task/commands/settle-task-run/settle-task-run.command.ts";
import { Task } from "../src/core/task/domain/model/task.ts";
import {
  budgetLeft,
  overBudget,
} from "../src/core/task/domain/model/task-budget.ts";
import { FindDelegationFactsQuery } from "../src/core/task/queries/find-delegation-facts/find-delegation-facts.query.ts";
import { FindDelegationFactsUseCase } from "../src/core/task/queries/find-delegation-facts/find-delegation-facts.use-case.ts";
import { Harness, lastToolResult, text, toolCall } from "./harness.ts";
import { enqueue } from "./support/messages.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { taskPorts } from "./support/tasks.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
});
afterEach(() => h.cleanup());

/** Adds frontmatter lines to an agent written by the harness. */
function frontmatter(id: string, lines: string) {
  const file = join(h.root, "agents", id, "agent.md");
  writeFileSync(
    file,
    readFileSync(file, "utf8").replace("---\n", `---\n${lines}\n`),
  );
}

function setup(scripts: { planner: FakeScript; writer: FakeScript }) {
  const out = h.setup(scripts);
  frontmatter("writer", "accepts_tasks_from: [planner]\nmax_budget_usd: 1");
  frontmatter("planner", "accepts_tasks_from: [writer]");
  return out;
}

const task = (agent: string, input = "x") =>
  toolCall("create_task", { agent, input });

const results = (messages: { role: string; content?: string }[]) =>
  messages.filter((m) => m.role === "tool").map((m) => m.content);

describe("overBudget", () => {
  it("is true only for a task that has spent its budget", () => {
    expect(overBudget(null)).toBe(false);
    expect(overBudget({ budgetUsd: 1, costUsd: 1 } as Task)).toBe(true);
    expect(overBudget({ costUsd: 1 } as Task)).toBe(false);
  });
});

describe("delegation guards (ADR 0067)", () => {
  it("denies a task back to an agent already in the chain", async () => {
    const { runner, fake } = setup({
      planner: [[task("writer")], [text("Asked.")], [text("Ok.")]],
      writer: [[task("planner")], [text("Could not.")]],
    });
    h.fromHuman("planner", "go");
    await runner.runUntilIdle();
    expect(lastToolResult(fake("writer").requests[1]?.messages ?? [])).toBe(
      "denied by task_cycle",
    );
  });

  it("counts tasks created earlier in the same turn as open", async () => {
    const { runner, fake } = setup({
      planner: [
        [
          task("writer", "a"),
          task("writer", "b"),
          task("writer", "c"),
          task("writer", "d"),
          task("writer", "e"),
        ],
        [text("Asked.")],
      ],
      writer: () => [text("done")],
    });
    h.fromHuman("planner", "go");
    await runner.runOnce();
    const out = results(fake("planner").requests[1]?.messages ?? []);
    expect(out.slice(0, 4).every((r) => r?.startsWith("created task"))).toBe(
      true,
    );
    expect(out[4]).toBe("denied by open_tasks");
  });

  it("splits the parent's budget left between two tasks created in one turn", async () => {
    const { runner } = h.setup({
      planner: [[task("writer", "a"), task("writer", "b")], [text("Asked.")]],
      writer: () => [text("done")],
    });
    frontmatter("writer", "accepts_tasks_from: [planner]\nmax_budget_usd: 4");
    const parent = seedTask(h.store.tasks, {
      agent: "planner",
      requestedBy: "human",
      input: "x",
      budgetUsd: 5,
    });
    moveTask(h.store.tasks, parent.id, "working");
    enqueue(h.store, {
      thread: parent.thread,
      from: "human",
      to: "planner",
      kind: "task",
      body: "x",
      hops: 0,
    });
    await runner.runOnce();
    const budgets = h.store.tasks.children(parent.id).map((t) => t.budgetUsd);
    expect(budgets).toEqual([4, 1]);
  });

  it("keeps a task working while a task it created is open (ADR 0076)", async () => {
    const { runner } = h.setup({
      planner: [[task("writer")], [text("Asked.")], [text("Noted.")]],
      writer: [
        [task("helper")],
        [text("Asked helper.")],
        [text("Intro with the fact.")],
      ],
      helper: [[text("The fact.")]],
    });
    frontmatter("writer", "accepts_tasks_from: [planner]");
    frontmatter("helper", "accepts_tasks_from: [writer]");
    h.fromHuman("planner", "go");
    await runner.runUntilIdle();
    const [outer, inner] = h.store.tasks.list({ limit: 10 }).reverse();
    expect(inner).toMatchObject({ agent: "helper", state: "completed" });
    expect(outer).toMatchObject({
      agent: "writer",
      state: "completed",
      result: "Intro with the fact.",
    });
  });

  it("caps a task's budget and stops its turns once spent", async () => {
    const { runner } = setup({
      planner: [[task("writer")], [text("Asked.")], [text("Noted.")]],
      writer: [[text("never runs")]],
    });
    h.fromHuman("planner", "go");
    await runner.runOnce();
    const [created] = h.store.tasks.list();
    expect(created?.budgetUsd).toBe(1);
    h.store.tasks.addCost(created?.id as string, 1);
    await runner.runUntilIdle();
    const after = h.store.tasks.get(created?.id as string);
    expect(after?.state).toBe("failed");
    expect(after?.error).toBe("denied by task_budget");
  });

  it("rolls a turn's cost up the chain, and a parent's open children hold their budget", () => {
    const root = seedTask(h.store.tasks, {
      agent: "planner",
      requestedBy: "human",
      input: "x",
      budgetUsd: 3,
    });
    const child = seedTask(h.store.tasks, {
      agent: "writer",
      requestedBy: "planner",
      input: "y",
      parentTaskId: root.id,
      budgetUsd: 1,
    });
    moveTask(h.store.tasks, child.id, "working");
    const msg = enqueue(h.store, {
      thread: Task.threadOf(child.id),
      from: "planner",
      to: "writer",
      kind: "task",
      body: "y",
      hops: 0,
    });
    h.store.claimNext();
    h.store.complete(msg.id);
    // Another message keeps the thread busy, so the task does not settle.
    enqueue(h.store, { ...msg, body: "more" });
    taskPorts(h.store).settleTaskRun.execute(
      new SettleTaskRunCommand(msg, "writer", "", 0.25),
    );
    expect(h.store.tasks.get(child.id)?.costUsd).toBe(0.25);
    expect(h.store.tasks.get(root.id)?.costUsd).toBe(0.25);
    // 3 - 0.25 spent - (1 - 0.25) still held by the open child.
    expect(
      budgetLeft(
        h.store.tasks.get(root.id) as never,
        h.store.tasks.children(root.id),
      ),
    ).toBe(2);
    expect(
      new FindDelegationFactsUseCase(h.store.tasks).execute(
        new FindDelegationFactsQuery("writer", Task.threadOf(child.id)),
      ),
    ).toEqual({
      depth: 2,
      chainAgents: ["writer", "planner", "human"],
      openTasks: 0,
      budgetLeft: 0.75,
    });
  });

  it("holds a task's first message while its agent is at max_concurrent_tasks", () => {
    const enqueueTask = (input: string) => {
      const t = seedTask(h.store.tasks, {
        agent: "writer",
        requestedBy: "human",
        input,
      });
      enqueue(h.store, {
        thread: t.thread,
        from: "human",
        to: "writer",
        kind: "task",
        body: input,
        hops: 0,
      });
      return t;
    };
    const first = enqueueTask("a");
    enqueueTask("b");
    const other = h.fromHuman("writer", "hello", "t9");
    const opts = { instantiated: ["writer"], taskLimits: { writer: 1 } };
    expect(h.store.claimNext(null, opts)?.thread).toBe(first.thread);
    // The second task waits; the plain message behind it still runs.
    expect(h.store.claimNext(null, opts)?.id).toBe(other.id);
    expect(h.store.claimNext(null, opts)).toBeNull();
    moveTask(h.store.tasks, first.id, "working");
    moveTask(h.store.tasks, first.id, "completed", { result: "ok" });
    h.store.complete(h.store.threadMessages(first.thread)[0]?.id as string);
    expect(h.store.claimNext(null, opts)?.body).toBe("b");
  });
});
