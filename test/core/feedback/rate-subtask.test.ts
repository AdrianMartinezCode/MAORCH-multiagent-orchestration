import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { RateSubtaskCommand } from "../../../src/features/feedback/commands/rate-subtask/rate-subtask.command.ts";
import { RateSubtaskUseCase } from "../../../src/features/feedback/commands/rate-subtask/rate-subtask.use-case.ts";
import { NotYourSubtaskError } from "../../../src/features/feedback/domain/errors/not-your-subtask.error.ts";
import { TrialNotRatedError } from "../../../src/features/feedback/domain/errors/trial-not-rated.error.ts";
import { aTask } from "../fakes/a-task.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { doneTask, FakeFeedbackRepository, taskPorts } from "./fakes.ts";

const setup = (rootRequester: Task["requestedBy"] = "human") => {
  const repo = new FakeFeedbackRepository();
  const tasks = taskPorts(
    aTask({ id: "t_root", agent: "boss", requestedBy: rootRequester }),
    doneTask({ requestedBy: "boss", parentTaskId: "t_root" }),
    doneTask({ id: "t_other" }),
  );
  const useCase = new RateSubtaskUseCase(
    repo,
    tasks.findTaskChain,
    tasks.recordTaskEvent,
    new ImmediateUnitOfWork(),
  );
  const rate = (taskId: string) =>
    useCase.execute(
      new RateSubtaskCommand("boss", "t_root", taskId, { rating: "bad" }),
    );
  return { repo, tasks, rate };
};

describe("RateSubtaskUseCase", () => {
  it("stores the agent's rating of its direct subtask", () => {
    const { repo, tasks, rate } = setup();
    rate("t_1");
    expect(repo.all()).toMatchObject([
      {
        taskId: "t_1",
        agent: "worker",
        givenBy: "boss",
        source: "agent",
        rating: "bad",
      },
    ]);
    expect(tasks.recordTaskEvent.calls).toMatchObject([
      { taskId: "t_1", type: "feedback.given" },
    ]);
  });

  it("refuses a task that is not its subtask", () => {
    const { rate } = setup();
    expect(() => rate("t_other")).toThrow(NotYourSubtaskError);
  });

  it("refuses a subtask in an eval trial's tree", () => {
    const { repo, rate } = setup("evals:run");
    expect(() => rate("t_1")).toThrow(TrialNotRatedError);
    expect(repo.all()).toEqual([]);
  });
});
