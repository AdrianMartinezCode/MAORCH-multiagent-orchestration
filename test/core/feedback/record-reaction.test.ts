import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { RecordReactionCommand } from "../../../src/features/feedback/commands/record-reaction/record-reaction.command.ts";
import { RecordReactionUseCase } from "../../../src/features/feedback/commands/record-reaction/record-reaction.use-case.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { doneTask, FakeFeedbackRepository, taskPorts } from "./fakes.ts";

const setup = (task: Task = doneTask()) => {
  const repo = new FakeFeedbackRepository();
  const tasks = taskPorts(task);
  const useCase = new RecordReactionUseCase(
    repo,
    tasks.getTask,
    tasks.recordTaskEvent,
    new ImmediateUnitOfWork(),
  );
  const command = new RecordReactionCommand("human", {
    taskId: "t_1",
    rating: "bad",
    quote: "no, wrong",
  });
  return { repo, tasks, useCase, command };
};

describe("RecordReactionUseCase", () => {
  it("stores the rating as a reaction and records it on the task", () => {
    const { repo, tasks, useCase, command } = setup();
    expect(useCase.execute(command)).not.toBeNull();
    expect(repo.all()).toMatchObject([
      { source: "reaction", rating: "bad", quote: "no, wrong" },
    ]);
    expect(tasks.recordTaskEvent.calls).toMatchObject([
      { taskId: "t_1", data: { source: "reaction" } },
    ]);
  });

  it("stores nothing for a task that has not ended", () => {
    const { repo, useCase, command } = setup(doneTask({ state: "working" }));
    expect(useCase.execute(command)).toBeNull();
    expect(repo.all()).toEqual([]);
  });

  it("never overwrites a rating another giver gave on purpose", () => {
    const { repo, useCase, command } = setup();
    repo.seed({ givenBy: "boss", source: "agent" });
    expect(useCase.execute(command)).toBeNull();
    expect(repo.all()).toHaveLength(1);
  });
});
