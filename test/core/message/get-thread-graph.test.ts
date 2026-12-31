import { expect, it } from "vitest";
import { ThreadNotFoundError } from "../../../src/core/message/domain/errors/thread-not-found.error.ts";
import { threadGraph } from "../../../src/core/message/domain/model/thread-graph.ts";
import { GetThreadGraphQuery } from "../../../src/core/message/queries/get-thread-graph/get-thread-graph.query.ts";
import { GetThreadGraphUseCase } from "../../../src/core/message/queries/get-thread-graph/get-thread-graph.use-case.ts";
import type { TurnStep } from "../../../src/core/turn/domain/model/turn-step.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryThreadReader } from "../fakes/in-memory-thread.reader.ts";
import { refusal } from "../fakes/refusal.ts";

const messages = [
  aMessage({ id: "m1", from: "human", to: "boss" }),
  aMessage({ id: "m2", from: "boss", to: "worker", cause: "m1" }),
];

const explore: TurnStep[] = [
  {
    kind: "tool_call",
    id: "s1",
    name: "Agent",
    args: { subagent_type: "Explore" },
    decision: { decision: "allow", rule: "r/1" },
  },
  { kind: "tool_call", parent: "s1", name: "Read", args: {} },
];

const graphing = () => {
  const threads = new InMemoryThreadReader();
  threads.messages.push(...messages);
  return new GetThreadGraphUseCase(threads, {
    execute: ({ messageId }) => (messageId === "m2" ? explore : []),
  });
};

it("returns the thread's graph with the subagents its turns used", () => {
  expect(graphing().execute(new GetThreadGraphQuery("chat"))).toEqual({
    ...threadGraph("chat", messages),
    subagents: [{ agent: "worker", type: "Explore", turns: 1, calls: 1 }],
  });
});

it("refuses an unknown thread", () => {
  expect(
    refusal(() => graphing().execute(new GetThreadGraphQuery("nope"))),
  ).toEqual([ThreadNotFoundError, "no thread 'nope'"]);
});
