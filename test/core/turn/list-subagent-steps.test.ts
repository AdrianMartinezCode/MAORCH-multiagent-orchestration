import { expect, it } from "vitest";
import type { TurnStep } from "../../../src/core/turn/domain/model/turn-step.ts";
import type { TurnRepository } from "../../../src/core/turn/ports/out/turn.repository.ts";
import { ListSubagentStepsQuery } from "../../../src/core/turn/queries/list-subagent-steps/list-subagent-steps.query.ts";
import { ListSubagentStepsUseCase } from "../../../src/core/turn/queries/list-subagent-steps/list-subagent-steps.use-case.ts";

const STEPS: TurnStep[] = [
  { kind: "tool_call", name: "task", args: { prompt: "go" } },
];

class OneTurn implements Pick<TurnRepository, "subagentSteps"> {
  subagentSteps = (messageId: string) => (messageId === "m1" ? STEPS : []);
}

const stepsOf = (messageId: string) =>
  new ListSubagentStepsUseCase(new OneTurn()).execute(
    new ListSubagentStepsQuery(messageId),
  );

it("returns the repository's steps for the query's message id", () => {
  expect(stepsOf("m1")).toEqual(STEPS);
});

it("returns no steps for a message id with none", () => {
  expect(stepsOf("nope")).toEqual([]);
});
