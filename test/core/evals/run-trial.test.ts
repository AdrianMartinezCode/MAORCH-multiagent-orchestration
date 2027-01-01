import { describe, expect, it } from "vitest";
import type { GateInput } from "../../../src/core/gate/domain/model/gate-input.ts";
import type { GateDecision } from "../../../src/core/gate/domain/model/gate-result.ts";
import { CancelTaskCommand } from "../../../src/core/task/commands/cancel-task/cancel-task.command.ts";
import { CreateTaskCommand } from "../../../src/core/task/commands/create-task/create-task.command.ts";
import type { CancelTaskPort } from "../../../src/core/task/ports/in/cancel-task.port.ts";
import type { CreateTaskPort } from "../../../src/core/task/ports/in/create-task.port.ts";
import { RunTrialCommand } from "../../../src/features/evals/commands/run-trial/run-trial.command.ts";
import { RunTrialUseCase } from "../../../src/features/evals/commands/run-trial/run-trial.use-case.ts";
import { EvalRunRegistry } from "../../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import { EvalRunRefusedError } from "../../../src/features/evals/domain/errors/eval-run-refused.error.ts";
import type { EvalCase } from "../../../src/features/evals/domain/model/case.ts";
import type { AwaitEvalTaskPort } from "../../../src/features/evals/ports/in/await-eval-task.port.ts";
import type { JudgeItemPort } from "../../../src/features/evals/ports/in/judge-item.port.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { aCase, FakeEvalRuns, FakeUseCase, ShortIds } from "./fakes.ts";

function setup() {
  const evalRuns = new FakeEvalRuns();
  const registry = new EvalRunRegistry();
  registry.add("e_1");
  const cleaned: string[] = [];
  const ran: string[] = [];
  const gated: GateInput[] = [];
  const gate: { decision: GateDecision } = { decision: "allow" };
  const createTask = new FakeUseCase<
    Parameters<CreateTaskPort["execute"]>[0],
    ReturnType<CreateTaskPort["execute"]>
  >(async () => aTask({ budgetUsd: 1 }));
  const cancelTask = new FakeUseCase<
    Parameters<CancelTaskPort["execute"]>[0],
    ReturnType<CancelTaskPort["execute"]>
  >(async () => aTask({ state: "canceled" }));
  const awaitTask = new FakeUseCase<
    Parameters<AwaitEvalTaskPort["execute"]>[0],
    ReturnType<AwaitEvalTaskPort["execute"]>
  >(async () => ({
    state: "completed",
    result: "done",
    costUsd: 0.4,
    agent: "worker",
    thread: "task:t_1",
  }));
  const judge = new FakeUseCase<
    Parameters<JudgeItemPort["execute"]>[0],
    ReturnType<JudgeItemPort["execute"]>
  >(async (c) => ({
    dim: c.dim,
    grader: "judge:clarity@abc",
    verdict: "pass",
    reason: "clear",
    cached: false,
    costUsd: 0.1,
    created: true,
    judgeModel: "opus",
    resultHash: "h",
  }));
  const useCase = new RunTrialUseCase(
    evalRuns,
    {
      counts: () => ({
        turns: 1,
        questions: 0,
        denials: 0,
        timeouts: 0,
        stalls: 0,
        retries: 0,
      }),
    },
    {
      create: async () => ({ path: "/ws", baseSha: "base" }),
      cleanup: async (ws) => {
        cleaned.push(ws.path);
      },
      workdirOf: () => "/work",
    },
    { changedFiles: async () => [] },
    {
      run: async (command) => {
        ran.push(command);
        return { exitCode: 0, output: "" };
      },
    },
    {
      decide: async (input) => {
        gated.push(input);
        return { decision: gate.decision, rule: "r/1" };
      },
    },
    createTask,
    cancelTask,
    awaitTask,
    judge,
    registry,
    new FakeClock(),
    new ShortIds(),
  );
  const run = (evalCase: EvalCase = aCase()) =>
    useCase.execute(new RunTrialCommand("e_1", "worker", evalCase, 1, 5));
  return {
    run,
    evalRuns,
    registry,
    createTask,
    cancelTask,
    judge,
    cleaned,
    ran,
    gated,
    gate,
  };
}

const withCommand = aCase({
  checks: [{ dim: "tests", kind: "run", run: "pnpm test" }],
});

describe("RunTrialUseCase", () => {
  it("creates the task, grades it with judges and cleans up a pass", async () => {
    const s = setup();
    const out = await s.run(aCase({ judge: ["clarity"] }));
    expect(out).toMatchObject({ verdict: "pass", costUsd: 0.5 });
    expect(s.createTask.asked).toEqual([
      new CreateTaskCommand("evals:e_1", "worker", "do it", "/ws", 5),
    ]);
    expect(s.evalRuns.rows.map((r) => r.dimension)).toEqual([
      "success",
      "policy",
      "clarity",
      "trial",
    ]);
    expect(s.cleaned).toEqual(["/ws"]);
  });

  it("asks the gate before it runs a command", async () => {
    const s = setup();
    await s.run(withCommand);
    expect(s.gated.map((g) => g.agent)).toEqual(["evals:check"]);
    expect(s.ran).toEqual(["pnpm test"]);
  });

  it("never runs a command the gate denies, and keeps the workspace", async () => {
    const s = setup();
    s.gate.decision = "deny";
    const out = await s.run(withCommand);
    expect(s.ran).toEqual([]);
    expect(out.verdict).not.toBe("pass");
    expect(out.kept).toBe("/ws");
  });

  it("fails the trial when the task cannot be created", async () => {
    const s = setup();
    s.createTask.answer = async () => {
      throw new EvalRunRefusedError("no agent");
    };
    await expect(s.run()).resolves.toMatchObject({
      verdict: "fail",
      costUsd: 0,
    });
    expect(s.evalRuns.rows).toMatchObject([
      { grader: "runner:error", reason: "task: no agent" },
    ]);
    expect(s.cleaned).toEqual(["/ws"]);
  });

  it("drops the trial of a canceled run and cancels its task", async () => {
    const s = setup();
    s.registry.cancel("e_1");
    await expect(s.run()).resolves.toMatchObject({
      dropped: true,
      costUsd: 0.4,
    });
    expect(s.cancelTask.asked).toEqual([
      new CancelTaskCommand("evals:e_1", "t_1"),
    ]);
    expect(s.evalRuns.rows).toMatchObject([
      { grader: "runner:skipped", reason: "run canceled" },
    ]);
  });
});
