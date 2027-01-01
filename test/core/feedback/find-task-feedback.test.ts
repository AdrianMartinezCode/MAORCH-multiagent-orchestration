import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { FindTaskFeedbackQuery } from "../../../src/features/feedback/queries/find-task-feedback/find-task-feedback.query.ts";
import { FindTaskFeedbackUseCase } from "../../../src/features/feedback/queries/find-task-feedback/find-task-feedback.use-case.ts";
import { ViewFeedbackUseCase } from "../../../src/features/feedback/queries/view-feedback/view-feedback.use-case.ts";
import { doneTask, FakeFeedbackRepository, taskPorts } from "./fakes.ts";

const setup = (task: Task = doneTask()) => {
  const repo = new FakeFeedbackRepository();
  const tasks = taskPorts(task);
  const useCase = new FindTaskFeedbackUseCase(
    repo,
    tasks.findTaskChain,
    new ViewFeedbackUseCase(tasks.findTaskChain),
  );
  const find = () => useCase.execute(new FindTaskFeedbackQuery("t_1", "human"));
  return { repo, find };
};

describe("FindTaskFeedbackUseCase", () => {
  it("returns what the caller gave", () => {
    const { repo, find } = setup();
    repo.seed();
    expect(find()).toMatchObject({ given: { id: "fb_00000001" } });
  });

  it("returns no given feedback when the caller gave none", () => {
    const { repo, find } = setup();
    repo.seed({ givenBy: "boss" });
    expect(find()).toEqual({ given: null });
  });

  it("returns null for a task that has not ended", () => {
    const { find } = setup(doneTask({ state: "working" }));
    expect(find()).toBeNull();
  });
});
