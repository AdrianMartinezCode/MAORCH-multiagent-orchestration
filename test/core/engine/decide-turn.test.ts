import { expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import { DecideTurnCommand } from "../../../src/core/engine/decide-turn/decide-turn.command.ts";
import { DecideTurnUseCase } from "../../../src/core/engine/decide-turn/decide-turn.use-case.ts";
import type { GateInput } from "../../../src/core/gate/domain/model/gate-input.ts";
import type { GateResult } from "../../../src/core/gate/domain/model/gate-result.ts";
import type { Message } from "../../../src/core/message/domain/model/message.ts";
import { GetThreadContextQuery } from "../../../src/core/message/queries/get-thread-context/get-thread-context.query.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { FindThreadTaskQuery } from "../../../src/core/task/queries/find-thread-task/find-thread-task.query.ts";

const spec: AgentSpec = {
  id: "worker",
  name: "worker",
  route: "provider",
  runner: "native",
  canMessage: [],
  bash: [],
  web: false,
  systemPrompt: "W.",
  featureContext: "",
  dir: "/agents/worker",
};

const message: Message = {
  id: "m_1",
  thread: "task:t_1",
  from: "human",
  to: "worker",
  kind: "tell",
  body: "go",
  hops: 2,
  createdAt: "2030-01-01T12:00:00.000Z",
};

const task: Task = {
  id: "t_1",
  agent: "worker",
  requestedBy: "human",
  thread: "task:t_1",
  input: "go",
  state: "working",
  budgetUsd: 1,
  costUsd: 0.5,
  createdAt: "2030-01-01T12:00:00.000Z",
  updatedAt: "2030-01-01T12:00:00.000Z",
};

const thread = { id: "task:t_1", hops: 2, turns: 3 };

/** `broken`: the read that throws. */
function setup({
  found = null,
  broken,
}: {
  found?: Task | null;
  broken?: "getThreadContext" | "findThreadTask";
} = {}) {
  const calls: unknown[][] = [];
  const inputs: GateInput[] = [];
  const answer: Promise<GateResult> = Promise.resolve({
    decision: "allow",
    rule: "turn_limit/1",
  });
  const decideTurn = new DecideTurnUseCase(
    {
      execute: (query) => {
        calls.push(["getThreadContext", query]);
        if (broken === "getThreadContext") throw new Error(`${broken} broke`);
        return thread;
      },
    },
    {
      execute: (query) => {
        calls.push(["findThreadTask", query]);
        if (broken === "findThreadTask") throw new Error(`${broken} broke`);
        return found;
      },
    },
    {
      decide: (input) => {
        calls.push(["decide"]);
        inputs.push(input);
        return answer;
      },
    },
  );
  const decide = (of: Message = message) =>
    decideTurn.execute(new DecideTurnCommand(of, spec));
  return { decide, calls, inputs, answer };
}

const plainInput: GateInput = {
  agent: "worker",
  action: { kind: "turn" },
  spec,
  thread,
};

it("reads the thread context, then the thread's task, then asks the gate", async () => {
  const s = setup();

  await s.decide();

  expect(s.calls).toEqual([
    ["getThreadContext", new GetThreadContextQuery(message)],
    ["findThreadTask", new FindThreadTaskQuery(message.thread)],
    ["decide"],
  ]);
});

it.each([
  { when: "the thread has no task", found: null },
  { when: "the task is within its budget", found: task },
])("gives the gate no task and no team when $when", async ({ found }) => {
  const s = setup({ found });

  await s.decide();

  expect(s.inputs).toStrictEqual([plainInput]);
});

it("tells the gate that the task spent its budget", async () => {
  const s = setup({ found: { ...task, costUsd: 1 } });

  await s.decide();

  expect(s.inputs).toStrictEqual([
    { ...plainInput, task: { overBudget: true } },
  ]);
});

it("gives the gate the team the message was addressed to", async () => {
  const s = setup();
  const toTeam: Message = { ...message, team: "team:crew" };

  await s.decide(toTeam);

  expect(s.inputs).toStrictEqual([{ ...plainInput, team: "team:crew" }]);
});

it("returns the gate's promise", () => {
  const s = setup();

  expect(s.decide()).toBe(s.answer);
});

it.each(["getThreadContext", "findThreadTask"] as const)(
  "does not ask the gate when %s throws",
  (broken) => {
    const s = setup({ broken });

    expect(() => s.decide()).toThrow(`${broken} broke`);
    expect(s.inputs).toEqual([]);
  },
);
