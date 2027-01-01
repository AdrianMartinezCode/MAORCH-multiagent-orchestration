import { beforeEach, describe, expect, it } from "vitest";
import { GetAgentActivityQuery } from "../../../src/core/turn/queries/get-agent-activity/get-agent-activity.query.ts";
import { GetAgentActivityUseCase } from "../../../src/core/turn/queries/get-agent-activity/get-agent-activity.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryTurnReader } from "../fakes/in-memory-turn.reader.ts";

let reader: InMemoryTurnReader;
beforeEach(() => {
  reader = new InMemoryTurnReader();
});

const activityOf = (agent: string) =>
  new GetAgentActivityUseCase(reader).execute(new GetAgentActivityQuery(agent));

const turn = (messageId: string, agent = "worker") => {
  reader.enqueue(aMessage({ id: messageId, to: agent }));
  reader.complete(messageId);
  reader.turns.save(
    { messageId, agent, outputText: "done", toolCalls: [] },
    [],
  );
};

describe("GetAgentActivityUseCase", () => {
  it("gives the sessions, pending messages and turns of the agent", () => {
    turn("m1");
    turn("other", "boss");
    reader.sessions.save("worker", "chat", { id: "s-1", promptHash: "h" });
    reader.enqueue(aMessage({ id: "m2", body: "next" }));

    const activity = activityOf("worker");

    expect(activity.sessions.map((s) => s.sessionId)).toEqual(["s-1"]);
    expect(activity.pending.map((m) => m.id)).toEqual(["m2"]);
    expect(activity.turns.map((t) => t.messageId)).toEqual(["m1"]);
  });

  it("gives empty lists for an agent with no activity", () => {
    turn("m1");

    expect(activityOf("ghost")).toEqual({
      sessions: [],
      pending: [],
      turns: [],
    });
  });

  it("gives only the 20 newest turns", () => {
    for (let i = 1; i <= 21; i++) turn(`m${i}`);

    const ids = activityOf("worker").turns.map((t) => t.messageId);

    expect(ids).toHaveLength(20);
    expect(ids).not.toContain("m1");
  });
});
