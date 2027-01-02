// start, hold and cancel on real SQLite with the core's own use cases, the gate
// included.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GitWorkspaceGateway } from "../../../src/adapters/out/git/git-workspace.gateway.ts";
import { EventBus } from "../../../src/adapters/out/memory/event-bus.ts";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import type { LiveEvent } from "../../../src/core/shared/live-event.ts";
import { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { CreateTaskCommand } from "../../../src/core/task/commands/create-task/create-task.command.ts";
import { SettleTaskRunCommand } from "../../../src/core/task/commands/settle-task-run/settle-task-run.command.ts";
import { StartTaskRunCommand } from "../../../src/core/task/commands/start-task-run/start-task-run.command.ts";
import { CoreNodeTaskGateway } from "../../../src/features/workflows/adapters/out/core/core-node-task.gateway.ts";
import { CoreOwnerThreadGateway } from "../../../src/features/workflows/adapters/out/core/core-owner-thread.gateway.ts";
import { AdvanceOpenRunsCommand } from "../../../src/features/workflows/commands/advance-open-runs/advance-open-runs.command.ts";
import { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { CancelRunCommand } from "../../../src/features/workflows/commands/cancel-run/cancel-run.command.ts";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import { runEngineModule } from "../../../src/main/run-engine.module.ts";
import { systemClock } from "../../clock.ts";
import { Harness } from "../../harness.ts";
import { prolog } from "../../prolog.ts";
import { fsProject } from "../../support/agents.ts";
import { withTasks } from "../../support/tasks.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";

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

/** What a turn of the next queued message does to its task. */
const turnsOf =
  (s: Server) =>
  async (does: (task: string) => unknown = () => {}) => {
    const message = h.store.claimNext();
    if (!message) throw new Error("nothing is queued");
    s.tasks.startTaskRun.execute(new StartTaskRunCommand(message));
    const task = message.thread.slice("task:".length);
    await does(task);
    // A task that the turn failed takes its message with it.
    if (h.store.get(message.id)?.status === "claimed") {
      h.store.complete(message.id);
    }
    s.tasks.settleTaskRun.execute(
      new SettleTaskRunCommand(message, message.to, "my words", 0.01),
    );
    return { task, to: message.to, body: message.body };
  };

it("says on the live events that a run changed, once for each commit", async () => {
  const s = server();
  const heard: LiveEvent[] = [];
  s.events.subscribe((e) => heard.push(e));
  const runs = () => heard.filter((e) => e.type === "workflow_run_changed");
  const task = await ownerTask(s, 5);

  const run = await started(s, task.id);
  expect(runs()).toEqual([
    {
      type: "workflow_run_changed",
      run: run.id,
      counter: 0,
      status: "open",
      task: task.id,
      at: expect.any(String),
    },
  ]);

  await s.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
  const told = runs().length;
  expect(told).toBeGreaterThan(1);
  await s.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
  expect(runs()).toHaveLength(told);
});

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
      reach: { mayWorkIn: () => false },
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
      h.store.turnReader,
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

  it("runs three nodes from start to report, then lets the owner end", async () => {
    const s = server();
    const { id, thread } = await ownerTask(s);
    const turn = turnsOf(s);
    const advance = (runId: string) =>
      s.features.runs.advance.execute(new AdvanceRunCommand(runId));
    const finish = (task: string) =>
      expect(
        s.features.runs.finishNode.execute(
          new FinishNodeCommand({ agent: "reviewer", task }, "done"),
        ),
      ).toEqual({ kind: "stored" });

    let runId = "";
    await turn(async () => {
      const step = (node: string) => ({
        ...agentStep,
        id: node,
        agent: "reviewer",
      });
      const answer = await s.features.runs.start.execute(
        new StartRunCommand(
          { agent: "builder", task: id, project: null },
          {
            kind: "drawn",
            content: content({
              nodes: [step("a"), step("b"), step("c"), content().nodes[1]],
              edges: [
                { from: "a", to: "b", on: "done" },
                { from: "b", to: "c", on: "done" },
                { from: "c", to: "done", on: "done" },
              ],
            }),
          },
          {},
          1,
        ),
      );
      if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
      runId = answer.run.id;
    });
    expect(stateOf(id)).toBe("working");

    // A turn without `finish_node` leaves the task open; it is reminded once.
    await advance(runId);
    const first = await turn();
    expect(first.to).toBe("reviewer");
    expect(stateOf(first.task)).toBe("working");
    await advance(runId);
    const reminded = await turn(finish);
    expect(reminded.task).toBe(first.task);
    expect(reminded.body).toContain("finish_node");
    expect(stateOf(first.task)).toBe("completed");

    for (const _ of ["b", "c"]) {
      await advance(runId);
      const node = await turn(finish);
      expect(stateOf(node.task)).toBe("completed");
    }
    expect(stateOf(id)).toBe("working");
    await advance(runId);

    expect(h.store.workflowRuns.get(runId)).toMatchObject({
      status: "ended",
      result: "success",
    });
    const attempts = h.store.workflowRuns.attempts(runId);
    expect(attempts.map((a) => [a.node, a.state, a.costUsd > 0])).toEqual([
      ["a", "ended", true],
      ["b", "ended", true],
      ["c", "ended", true],
    ]);
    expect(h.store.threadMessages(thread).at(-1)?.body).toContain("success");
    const report = await turn();
    expect(report.task).toBe(id);
    expect(stateOf(id)).toBe("completed");
  });

  it("runs a step of the owner, and one that fails twice and is run again", async () => {
    const s = server();
    const { id } = await ownerTask(s);
    const owner = { agent: "builder", task: id };
    const turn = turnsOf(s);
    let runId = "";
    const advance = () =>
      s.features.runs.advance.execute(new AdvanceRunCommand(runId));
    const fail = (task: string) =>
      s.tasks.applyTaskChanges.execute(
        new ApplyTaskChangesCommand([
          { op: "update", taskId: task, state: "failed", message: "boom" },
        ]),
      );
    const finish = (agent: string, task: string) =>
      expect(
        s.features.runs.finishNode.execute(
          new FinishNodeCommand({ agent, task }, "done"),
        ),
      ).toEqual({ kind: "stored" });

    await turn(async () => {
      const step = (node: string, agent: string) => ({
        ...agentStep,
        id: node,
        agent,
      });
      const answer = await s.features.runs.start.execute(
        new StartRunCommand(
          { ...owner, project: null },
          {
            kind: "drawn",
            content: content({
              nodes: [
                step("a", "$owner"),
                step("b", "reviewer"),
                content().nodes[1],
              ],
              edges: [
                { from: "a", to: "b", on: "done" },
                { from: "b", to: "done", on: "done" },
              ],
            }),
          },
          {},
          1,
        ),
      );
      if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
      runId = answer.run.id;
    });

    await advance();
    const brief = await turn(() => finish("builder", id));
    expect(brief.body).toContain("has a step for you: `a`");

    for (const _ of ["first try", "second try"]) {
      await advance();
      const node = await turn(fail);
      expect(stateOf(node.task)).toBe("failed");
    }
    await advance();
    const held = await turn(() =>
      expect(
        s.features.runs.decideNode.execute(
          new DecideNodeCommand(owner, runId, "b", { kind: "again" }),
        ),
      ).toEqual({ kind: "decided" }),
    );
    expect(held.task).toBe(id);
    expect(held.body).toContain("boom");

    await advance();
    await turn((task) => finish("reviewer", task));
    await advance();

    const attempts = h.store.workflowRuns.attempts(runId);
    expect(
      attempts.map((a) => [a.node, a.execution, a.try, a.state, a.by?.kind]),
    ).toEqual([
      ["a", 1, 1, "ended", "message"],
      ["b", 1, 1, "ended", "task"],
      ["b", 1, 2, "ended", "task"],
      ["b", 2, 1, "ended", "task"],
    ]);
    const report = await turn();
    expect(report.body).toContain("success");
    expect(stateOf(id)).toBe("completed");
  });

  it("reminds a quiet owner of a question, then stops the run", async () => {
    const s = server();
    const { id, thread } = await ownerTask(s);
    const turn = turnsOf(s);
    let runId = "";
    const advance = () =>
      s.features.runs.advance.execute(new AdvanceRunCommand(runId));

    await turn(async () => {
      runId = (await started(s, id)).id;
    });
    await advance();
    const node = await turn((task) =>
      s.tasks.applyTaskChanges.execute(
        new ApplyTaskChangesCommand([
          {
            op: "update",
            taskId: task,
            state: "input-required",
            message: "Which branch?",
          },
        ]),
      ),
    );
    await advance();
    // The owner ends both turns without an answer.
    expect((await turn()).body).toContain("Which branch?");
    await advance();
    expect((await turn()).body).toContain("This is the only reminder");
    await advance();

    expect(h.store.workflowRuns.get(runId)).toMatchObject({
      status: "ended",
      result: "stopped",
    });
    expect(stateOf(node.task)).toBe("canceled");
    expect(h.store.threadMessages(thread).at(-1)?.body).toContain("stopped");
    await turn();
    expect(stateOf(id)).toBe("completed");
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
