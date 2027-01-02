// start, hold and cancel on real SQLite with the core's own use cases, the gate
// included.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GitWorkspaceGateway } from "../../../src/adapters/out/git/git-workspace.gateway.ts";
import { EventBus } from "../../../src/adapters/out/memory/event-bus.ts";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import { CreateTaskCommand } from "../../../src/core/task/commands/create-task/create-task.command.ts";
import { CoreNodeTaskGateway } from "../../../src/features/workflows/adapters/out/core/core-node-task.gateway.ts";
import { CoreOwnerThreadGateway } from "../../../src/features/workflows/adapters/out/core/core-owner-thread.gateway.ts";
import { CancelRunCommand } from "../../../src/features/workflows/commands/cancel-run/cancel-run.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import { runEngineModule } from "../../../src/main/run-engine.module.ts";
import { systemClock } from "../../clock.ts";
import { Harness } from "../../harness.ts";
import { prolog } from "../../prolog.ts";
import { fsProject } from "../../support/agents.ts";
import { withTasks } from "../../support/tasks.ts";
import { content } from "./support/shape-use-cases.ts";

let h: Harness;

const agent = (id: string, ...lines: string[]) => {
  const dir = join(h.root, "agents", id);
  mkdirSync(dir, { recursive: true });
  const front = [`model: ${id}-model`, ...lines].join("\n");
  writeFileSync(join(dir, "agent.md"), `---\n${front}\n---\nYou are ${id}.\n`);
};

beforeEach(() => {
  h = new Harness();
  agent("builder");
  agent("reviewer", 'accepts_tasks_from: ["*"]');
  agent("loner");
});
afterEach(() => {
  h.cleanup();
});

function server() {
  const agentsDir = join(h.root, "agents");
  return withTasks({
    ...prolog(agentsDir),
    store: h.store,
    events: new EventBus(),
    project: fsProject(agentsDir, [], join(h.root, "memory")),
    workspace: new GitWorkspaceGateway(),
    clock: systemClock,
    ids: systemIds,
  });
}

type Server = ReturnType<typeof server>;

const ownerTask = (s: Server, budgetUsd?: number) =>
  s.tasks.createTask.execute(
    new CreateTaskCommand(
      "human",
      "builder",
      "Run it",
      undefined,
      undefined,
      undefined,
      budgetUsd,
    ),
  );

const drawn = (to = "reviewer") =>
  ({
    kind: "drawn",
    content: content({
      nodes: [{ ...content().nodes[0], agent: to }, content().nodes[1]],
    }),
  }) as const;

async function start(s: Server, task: string, to?: string, usd?: number) {
  return s.features.runs.start.execute(
    new StartRunCommand(
      { agent: "builder", task, project: null },
      drawn(to),
      {},
      usd,
    ),
  );
}

async function started(s: Server, task: string, usd = 1) {
  const answer = await start(s, task, "reviewer", usd);
  if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
  return answer.run;
}

const counts = () => ({
  runs: h.store.workflowRuns.list({ limit: 100 }).length,
  shapes: h.store.shapes.list().length,
});

/** A running attempt of the run, carried out by a task of the reviewer. */
async function running(s: Server, runId: string) {
  const task = await s.tasks.createTask.execute(
    new CreateTaskCommand("builder", "reviewer", "Review"),
  );
  h.store.workflowRuns.addAttempt({
    runId,
    node: "a",
    execution: 1,
    try: 1,
    state: "running",
    by: { kind: "task", id: task.id },
    costUsd: 0,
    told: false,
    reminded: false,
  });
  return task.id;
}

const stateOf = (id: string) => h.store.tasks.get(id)?.state;

describe("workflow runs on SQLite", () => {
  it("starts a run and stores it with its shape", async () => {
    const s = server();
    const task = await ownerTask(s);

    const run = await started(s, task.id);

    expect(h.store.workflowRuns.get(run.id)).toMatchObject({
      status: "open",
      ownerTask: task.id,
      budgetUsd: 1,
    });
    expect(counts()).toEqual({ runs: 1, shapes: 1 });
  });

  it("refuses an agent that the gate refuses for good", async () => {
    const s = server();
    const task = await ownerTask(s);

    const answer = await start(s, task.id, "loner", 1);

    expect(answer).toMatchObject({
      kind: "refused",
      problems: [{ at: "node a" }],
    });
    expect(counts()).toEqual({ runs: 0, shapes: 0 });
  });

  it("takes a budget the human gave the task as the approval", async () => {
    const s = server();
    const given = await ownerTask(s, 50);

    expect((await start(s, given.id, "reviewer", 20)).kind).toBe("started");
  });

  it("holds the owner's task while the run is open", async () => {
    const s = server();
    const { id } = await ownerTask(s);
    const run = await started(s, id);
    const task = h.store.tasks.get(id);
    if (!task) throw new Error("no task");

    expect(s.tasks.taskHolds.holdReason(task)).toContain(run.id);
    s.features.runs.cancel.execute(new CancelRunCommand(run.id, "human"));

    expect(s.tasks.taskHolds.holdReason(task)).toBeUndefined();
  });

  it("cancels the run, its nested runs and their tasks", async () => {
    const s = server();
    const { id, thread } = await ownerTask(s);
    const run = await started(s, id);
    const parent = { runId: run.id, node: "a", execution: 1, try: 1 };
    const [first] = h.store.workflowRuns.graphs(run.id);
    if (!first) throw new Error("no graph");
    h.store.workflowRuns.open(
      { ...run, id: "nested", parent },
      { ...first, runId: "nested" },
    );
    const node = await running(s, "nested");

    const canceled = s.features.runs.cancel.execute(
      new CancelRunCommand(run.id, "human"),
    );

    expect(canceled).toBe(true);
    expect(h.store.workflowRuns.get(run.id)?.status).toBe("canceled");
    expect(h.store.workflowRuns.get("nested")?.status).toBe("canceled");
    expect(h.store.workflowRuns.attempts("nested")[0]?.state).toBe("ended");
    expect(stateOf(node)).toBe("canceled");
    expect(h.store.threadMessages(thread).at(-1)?.body).toContain(run.id);
  });

  it("creates, taints and reads a node's task over the core", async () => {
    const s = server();
    const { id, thread } = await ownerTask(s);
    const engine = runEngineModule({
      tasks: s.tasks,
      agents: s.agents,
      checkApprovalGrant: s.approvals.checkGrant,
      store: h.store,
      gate: s.gate,
    });
    const events = new EventBus();
    const nodeTasks = new CoreNodeTaskGateway(
      engine.checkTaskCreation,
      s.tasks.applyTaskChanges,
      s.tasks.announceEndedThreads,
      s.tasks.findTaskChain,
      s.tasks.listTaskEventsOfType,
      engine.getThreadContext,
      systemIds,
      events,
    );
    const ownerThread = new CoreOwnerThreadGateway(
      s.tasks.sendMessage,
      h.store,
      engine.checkThreadEnded,
      engine.checkThreadQuiet,
      events,
    );

    const check = await nodeTasks.check({
      owner: "builder",
      ownerTask: id,
      to: "reviewer",
      input: "Review",
    });
    if (check.decision !== "allow") throw new Error(check.decision);
    const { taskId } = nodeTasks.create({
      draft: check.draft,
      budgetUsd: 0.5,
      tainted: false,
    });

    expect(h.store.tasks.get(taskId)).toMatchObject({
      agent: "reviewer",
      parentTaskId: id,
      budgetUsd: 0.5,
      notifiesCaller: false,
    });
    expect(nodeTasks.state(taskId)).toMatchObject({ tainted: false });
    nodeTasks.taint(taskId);
    expect(nodeTasks.state(taskId)).toMatchObject({ tainted: true });
    expect(ownerThread.quiet(`task:${taskId}`).quiet).toBe(false);
    ownerThread.send(thread, "builder", "a word")();
    expect(h.store.threadMessages(thread).at(-1)?.body).toBe("a word");
  });

  it("leaves nothing of a start that fails halfway", async () => {
    const s = server();
    const { id } = await ownerTask(s);
    vi.spyOn(h.store.workflowRuns, "open").mockImplementationOnce(() => {
      throw new Error("disk full");
    });

    await expect(start(s, id, "reviewer", 1)).rejects.toThrow("disk full");

    expect(counts()).toEqual({ runs: 0, shapes: 0 });
  });

  it("leaves nothing of a cancel that fails halfway", async () => {
    const s = server();
    const { id, thread } = await ownerTask(s);
    const run = await started(s, id);
    const node = await running(s, run.id);
    const before = h.store.threadMessages(thread).length;
    vi.spyOn(h.store.workflowRuns, "save").mockImplementationOnce(() => {
      throw new Error("disk full");
    });

    expect(() =>
      s.features.runs.cancel.execute(new CancelRunCommand(run.id, "human")),
    ).toThrow("disk full");

    expect(stateOf(node)).not.toBe("canceled");
    expect(h.store.workflowRuns.attempts(run.id)[0]?.state).toBe("running");
    expect(h.store.threadMessages(thread)).toHaveLength(before);
  });
});
