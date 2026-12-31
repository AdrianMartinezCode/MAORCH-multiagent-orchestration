import { expect, it } from "vitest";
import { ThreadNotFoundError } from "../../../src/core/message/domain/errors/thread-not-found.error.ts";
import { ListSubagentRunsQuery } from "../../../src/core/message/queries/list-subagent-runs/list-subagent-runs.query.ts";
import { ListSubagentRunsUseCase } from "../../../src/core/message/queries/list-subagent-runs/list-subagent-runs.use-case.ts";
import type { TurnStep } from "../../../src/core/turn/domain/model/turn-step.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryThreadReader } from "../fakes/in-memory-thread.reader.ts";
import { refusal } from "../fakes/refusal.ts";

const reply: TurnStep = {
  kind: "model_call",
  round: 1,
  parent: "s1",
  text: "found it",
};

const explore: TurnStep[] = [
  {
    kind: "tool_call",
    id: "s1",
    name: "Agent",
    args: { subagent_type: "Explore", description: "look", prompt: "find" },
    decision: { decision: "allow", rule: "r/1" },
  },
  reply,
];

const listing = () => {
  const threads = new InMemoryThreadReader();
  threads.messages.push(aMessage({ id: "m1", to: "worker" }));
  return new ListSubagentRunsUseCase(threads, {
    execute: ({ messageId }) => (messageId === "m1" ? explore : []),
  });
};

it("returns the runs of the agent's subagents of that type", () => {
  expect(
    listing().execute(new ListSubagentRunsQuery("chat", "worker", "Explore")),
  ).toEqual([
    {
      id: "s1",
      messageId: "m1",
      type: "Explore",
      description: "look",
      prompt: "find",
      steps: [reply],
      report: "found it",
    },
  ]);
});

it("returns nothing for an agent that ran none", () => {
  expect(
    listing().execute(new ListSubagentRunsQuery("chat", "boss", "Explore")),
  ).toEqual([]);
});

it("refuses an unknown thread", () => {
  expect(
    refusal(() =>
      listing().execute(new ListSubagentRunsQuery("nope", "worker", "Explore")),
    ),
  ).toEqual([ThreadNotFoundError, "no thread 'nope'"]);
});
