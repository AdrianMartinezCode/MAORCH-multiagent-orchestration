import { describe, expect, it } from "vitest";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { FeedbackNotFoundError } from "../../../src/features/feedback/domain/errors/feedback-not-found.error.ts";
import { NotTriagedHereError } from "../../../src/features/feedback/domain/errors/not-triaged-here.error.ts";
import { FindTriagedFeedbackQuery } from "../../../src/features/feedback/queries/find-triaged-feedback/find-triaged-feedback.query.ts";
import { FindTriagedFeedbackUseCase } from "../../../src/features/feedback/queries/find-triaged-feedback/find-triaged-feedback.use-case.ts";
import { FakeFeedbackRepository } from "./fakes.ts";

const setup = () => {
  const repo = new FakeFeedbackRepository();
  repo.seed({ triageTaskId: "t_triage" });
  const useCase = new FindTriagedFeedbackUseCase(repo);
  const find = (id: string, task: string) =>
    useCase.execute(new FindTriagedFeedbackQuery(id, Task.threadOf(task)));
  return { find };
};

describe("FindTriagedFeedbackUseCase", () => {
  it("returns the feedback the thread's task triages", () => {
    const { find } = setup();
    expect(find("fb_00000001", "t_triage").id).toBe("fb_00000001");
  });

  it("refuses an unknown id", () => {
    const { find } = setup();
    expect(() => find("fb_none", "t_triage")).toThrow(FeedbackNotFoundError);
  });

  it("refuses another task's thread", () => {
    const { find } = setup();
    expect(() => find("fb_00000001", "t_other")).toThrow(NotTriagedHereError);
  });
});
