// A human step on real SQLite with the core's own use cases: the question, its
// answer and the loop back, with no message to the owner's agent.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GitWorkspaceGateway } from "../../../src/adapters/out/git/git-workspace.gateway.ts";
import { EventBus } from "../../../src/adapters/out/memory/event-bus.ts";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import { AnswerQuestionCommand } from "../../../src/core/question/commands/answer-question/answer-question.command.ts";
import type { Caller } from "../../../src/core/shared/caller.ts";
import { CreateTaskCommand } from "../../../src/core/task/commands/create-task/create-task.command.ts";
import { ReplyTaskCommand } from "../../../src/core/task/commands/reply-task/reply-task.command.ts";
import { SettleTaskRunCommand } from "../../../src/core/task/commands/settle-task-run/settle-task-run.command.ts";
import { StartTaskRunCommand } from "../../../src/core/task/commands/start-task-run/start-task-run.command.ts";
import { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import { systemClock } from "../../clock.ts";
import { Harness } from "../../harness.ts";
import { prolog } from "../../prolog.ts";
import { fsProject } from "../../support/agents.ts";
import { withTasks } from "../../support/tasks.ts";
import { content } from "./support/shape-use-cases.ts";

let h: Harness;

const agent = (id: string) => {
  const dir = join(h.root, "agents", id);
  mkdirSync(dir, { recursive: true });
  const front = `model: ${id}-model\naccepts_tasks_from: ["*"]`;
  writeFileSync(join(dir, "agent.md"), `---\n${front}\n---\nYou are ${id}.\n`);
};

beforeEach(() => {
  h = new Harness();
  agent("builder");
  agent("reviewer");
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

const graph = content({
  start: "spec",
  nodes: [
    {
      id: "spec",
      kind: "agent",
      agent: "reviewer",
      instructions: "Write the spec",
      outcomes: ["done"],
    },
    {
      id: "approve",
      kind: "human",
      instructions: "Is the spec right?",
      outcomes: ["approve", "change"],
    },
    { id: "done", kind: "end", name: "done", result: "success" },
  ],
  edges: [
    { from: "spec", to: "approve", on: "done" },
    { from: "approve", to: "done", on: "approve" },
    { from: "approve", to: "spec", on: "change", max_times: 2 },
    { from: "approve", to: "done", on: "exhausted" },
  ],
});

/** What a turn of the next queued message does to its task. */
async function turn(
  s: ReturnType<typeof server>,
  does: (task: string) => unknown,
) {
  const message = h.store.claimNext();
  if (!message) throw new Error("nothing is queued");
  s.tasks.startTaskRun.execute(new StartTaskRunCommand(message));
  await does(message.thread.slice("task:".length));
  if (h.store.get(message.id)?.status === "claimed") {
    h.store.complete(message.id);
  }
  s.tasks.settleTaskRun.execute(
    new SettleTaskRunCommand(message, message.to, "my words", 0.01),
  );
}

describe("a human step on SQLite", () => {
  // The owner of the inner run is a step of the outer one: its creator gets no
  // notices, and the outer engine is what passes the question on.
  it("passes the question of a step's own run to the outer owner, whose `reply_task` answers it", async () => {
    const s = server();
    const { id } = await s.tasks.createTask.execute(
      new CreateTaskCommand("human", "builder", "Run it"),
    );
    const start = async (owner: string, task: string, drawn: unknown) => {
      const answer = await s.features.runs.start.execute(
        new StartRunCommand(
          { agent: owner, task, project: null },
          { kind: "drawn", content: drawn },
          {},
          1,
        ),
      );
      if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
      return answer.run.id;
    };
    const one = (node: Record<string, unknown>, on: string) =>
      content({
        start: node.id,
        nodes: [
          node,
          { id: "done", kind: "end", name: "done", result: "success" },
        ],
        edges: [{ from: node.id, to: "done", on }],
      });
    const advance = (runId: string) =>
      s.features.runs.advance.execute(new AdvanceRunCommand(runId));

    let outer = "";
    await turn(s, async () => {
      const work = {
        id: "work",
        kind: "agent",
        agent: "reviewer",
        instructions: "Do it",
        outcomes: ["done"],
      };
      outer = await start("builder", id, one(work, "done"));
    });
    await advance(outer);
    let step = "";
    let inner = "";
    await turn(s, async (task) => {
      step = task;
      const approve = {
        id: "approve",
        kind: "human",
        instructions: "Is it right?",
        outcomes: ["approve"],
      };
      inner = await start("reviewer", task, one(approve, "approve"));
    });
    await advance(inner);
    expect(h.store.tasks.get(step)?.state).toBe("input-required");
    await advance(outer);

    await turn(s, async (task) => {
      expect(task).toBe(id);
      await s.tasks.replyTask.execute(
        new ReplyTaskCommand("builder", step, "approve"),
      );
    });
    // The answer wakes neither owner.
    expect(h.store.claimNext()).toBeFalsy();
    await advance(inner);

    expect(h.store.workflowRuns.get(inner)).toMatchObject({
      status: "ended",
      result: "success",
    });
    await turn(s, (task) => {
      s.features.runs.finishNode.execute(
        new FinishNodeCommand({ agent: "reviewer", task }, "done"),
      );
    });
    await advance(outer);
    expect(h.store.workflowRuns.get(outer)).toMatchObject({
      status: "ended",
      result: "success",
    });
  });

  it.each<[string, Caller]>([
    ["the human", "human"],
    ["an outside caller", "external:claude-code"],
  ])(
    "loops back on `change` and ends on `approve`, asked of %s",
    async (_, from) => {
      const s = server();
      const { id } = await s.tasks.createTask.execute(
        new CreateTaskCommand(from, "builder", "Run it"),
      );
      let runId = "";
      await turn(s, async () => {
        const answer = await s.features.runs.start.execute(
          new StartRunCommand(
            { agent: "builder", task: id, project: null },
            { kind: "drawn", content: graph },
            {},
            1,
          ),
        );
        if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
        runId = answer.run.id;
      });
      const advance = () =>
        s.features.runs.advance.execute(new AdvanceRunCommand(runId));

      for (const reply of ["change", "approve"]) {
        await advance();
        await turn(s, (task) => {
          s.features.runs.finishNode.execute(
            new FinishNodeCommand({ agent: "reviewer", task }, "done"),
          );
        });
        await advance();
        const asked = h.store.workflowRuns
          .attempts(runId)
          .findLast((a) => a.node === "approve");
        expect(asked).toMatchObject({
          state: "running",
          by: { kind: "question" },
        });
        if (from === "human") {
          s.tasks.answerQuestion.execute(
            new AnswerQuestionCommand(asked?.by?.id ?? "", reply),
          );
        } else {
          expect(h.store.tasks.get(id)?.state).toBe("input-required");
          await s.tasks.replyTask.execute(
            new ReplyTaskCommand(from, id, reply),
          );
        }
        // Neither answer wakes the owner's agent.
        expect(h.store.claimNext()).toBeFalsy();
        expect(h.store.tasks.get(id)?.state).toBe("working");
      }
      await advance();

      expect(h.store.workflowRuns.get(runId)).toMatchObject({
        status: "ended",
        result: "success",
      });
      const attempts = h.store.workflowRuns.attempts(runId);
      expect(attempts.map((a) => [a.node, a.outcome])).toEqual([
        ["spec", "done"],
        ["approve", "change"],
        ["spec", "done"],
        ["approve", "approve"],
      ]);
    },
  );
});
