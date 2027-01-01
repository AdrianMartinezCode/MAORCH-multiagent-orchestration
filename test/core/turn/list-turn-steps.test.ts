import { beforeEach, describe, expect, it } from "vitest";
import { TurnNotFoundError } from "../../../src/core/turn/domain/errors/turn-not-found.error.ts";
import type { TurnStep } from "../../../src/core/turn/domain/model/turn-step.ts";
import { ListTurnStepsQuery } from "../../../src/core/turn/queries/list-turn-steps/list-turn-steps.query.ts";
import { ListTurnStepsUseCase } from "../../../src/core/turn/queries/list-turn-steps/list-turn-steps.use-case.ts";
import { InMemoryTurnReader } from "../fakes/in-memory-turn.reader.ts";

let reader: InMemoryTurnReader;
beforeEach(() => {
  reader = new InMemoryTurnReader();
});

const stepsOf = (agent: string, messageId: string) =>
  new ListTurnStepsUseCase(reader).execute(
    new ListTurnStepsQuery(agent, messageId),
  );

const STEPS: TurnStep[] = [
  { kind: "model_call", round: 1, calls: ["send_message"] },
  { kind: "tool_call", name: "send_message", args: { to: "boss" } },
];

const turn = (messageId: string, steps: TurnStep[]) =>
  reader.turns.save(
    { messageId, agent: "worker", outputText: "done", toolCalls: [] },
    steps,
  );

const thrownBy = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error("did not throw");
};

describe("ListTurnStepsUseCase", () => {
  it("gives the steps of a turn of the agent, in order", () => {
    turn("m1", STEPS);

    expect(stepsOf("worker", "m1")).toEqual(STEPS);
  });

  it("gives no steps for a turn that stored none", () => {
    turn("m1", []);

    expect(stepsOf("worker", "m1")).toEqual([]);
  });

  it.each([
    ["another agent's turn", "boss", "m1"],
    ["an unknown message", "worker", "nope"],
  ])("throws TurnNotFoundError for %s", (_what, agent, messageId) => {
    turn("m1", STEPS);

    const error = thrownBy(() => stepsOf(agent, messageId));

    expect(error).toBeInstanceOf(TurnNotFoundError);
    expect(error).toMatchObject({
      kind: "not_found",
      message: "no such turn of this agent",
    });
  });
});
