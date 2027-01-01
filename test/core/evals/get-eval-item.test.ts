import { describe, expect, it } from "vitest";
import type { FindAgentPort } from "../../../src/core/agent/ports/in/find-agent.port.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../src/core/task/ports/in/find-task-chain.port.ts";
import { EvalItemRefusedError } from "../../../src/features/evals/domain/errors/eval-item-refused.error.ts";
import type { TrajectoryStep } from "../../../src/features/evals/domain/model/judge.ts";
import { GetEvalItemQuery } from "../../../src/features/evals/queries/get-eval-item/get-eval-item.query.ts";
import { GetEvalItemUseCase } from "../../../src/features/evals/queries/get-eval-item/get-eval-item.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeRubrics, FakeUseCase } from "./fakes.ts";

const step: TrajectoryStep = { tool: "bash", args: "ls", decision: "allow" };

function setup(...chain: Task[]) {
  const findChain = new FakeUseCase<
    Parameters<FindTaskChainPort["execute"]>[0],
    ReturnType<FindTaskChainPort["execute"]>
  >(() => chain);
  const findAgent = new FakeUseCase<
    Parameters<FindAgentPort["execute"]>[0],
    ReturnType<FindAgentPort["execute"]>
  >(() => anAgentSpec());
  const useCase = new GetEvalItemUseCase(
    findChain,
    { trajectory: () => [step] },
    new FakeRubrics(),
    findAgent,
  );
  return (ref: string) => useCase.execute(new GetEvalItemQuery(ref));
}

describe("GetEvalItemUseCase", () => {
  it("builds the item of a task and a rubric", () => {
    const get = setup(aTask({ result: "done" }));
    expect(get("t_1:clarity")).toEqual({
      taskId: "t_1",
      agent: "worker",
      input: "do it",
      result: "done",
      trajectory: [step],
      rubric: expect.objectContaining({ name: "clarity", sha: "abc" }),
    });
  });

  it("refuses a bad ref, an unknown task and an unknown rubric", () => {
    expect(() => setup(aTask())("t_1")).toThrow(EvalItemRefusedError);
    expect(() => setup()("t_1:clarity")).toThrow("no task t_1");
    expect(() => setup(aTask())("t_1:nope")).toThrow("no rubric nope");
  });

  it("refuses the tasks of the judge and of a labeller", () => {
    const judged = setup(aTask({ agent: "eval-judge" }));
    const labelled = setup(aTask({ agent: "eval-labeller" }));
    expect(() => judged("t_1:clarity")).toThrow(EvalItemRefusedError);
    expect(() => labelled("t_1:clarity")).toThrow(
      "task t_1 belongs to a labeller: not judged",
    );
  });
});
