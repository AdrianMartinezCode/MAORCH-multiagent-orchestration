import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../src/core/task/ports/in/find-task-chain.port.ts";
import { HeldOutTaskError } from "../../../src/features/evals/domain/errors/held-out-task.error.ts";
import { TraceOffsetError } from "../../../src/features/evals/domain/errors/trace-offset.error.ts";
import { GetTaskTraceQuery } from "../../../src/features/evals/queries/get-task-trace/get-task-trace.query.ts";
import { GetTaskTraceUseCase } from "../../../src/features/evals/queries/get-task-trace/get-task-trace.use-case.ts";
import { IsHeldOutUseCase } from "../../../src/features/evals/queries/is-held-out/is-held-out.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { aRun, FakeEvalRuns, FakeUseCase } from "./fakes.ts";

function setup(...chain: Task[]) {
  const findChain = new FakeUseCase<
    Parameters<FindTaskChainPort["execute"]>[0],
    ReturnType<FindTaskChainPort["execute"]>
  >(() => chain);
  const read: string[] = [];
  const useCase = new GetTaskTraceUseCase(
    findChain,
    {
      trajectory: (thread) => {
        read.push(thread);
        return [{ tool: "bash", args: "ls -la", decision: "allow" }];
      },
    },
    new IsHeldOutUseCase(
      findChain,
      new FakeEvalRuns(aRun({ suite: "holdout" })),
    ),
  );
  const get = (offset?: number) =>
    useCase.execute(new GetTaskTraceQuery("t_1", offset));
  return { get, read };
}

describe("GetTaskTraceUseCase", () => {
  it("answers the input, result and tool calls of a task", () => {
    const text = setup(aTask({ result: "all done" })).get();
    expect(text).toContain("do it");
    expect(text).toContain("all done");
    expect(text).toContain("ls -la");
  });

  it("answers null for an unknown task", () => {
    expect(setup().get()).toBeNull();
  });

  it("refuses a task under a held-out run before it reads the trajectory", () => {
    const s = setup(aTask(), aTask({ id: "t_0", requestedBy: "evals:e_1" }));
    expect(() => s.get()).toThrow(HeldOutTaskError);
    expect(s.read).toEqual([]);
  });

  it("refuses an offset past the last step", () => {
    expect(() => setup(aTask()).get(5)).toThrow(TraceOffsetError);
  });
});
