import { describe, expect, it } from "vitest";
import { GetFeedbackQuery } from "../../../src/features/feedback/queries/get-feedback/get-feedback.query.ts";
import { GetFeedbackUseCase } from "../../../src/features/feedback/queries/get-feedback/get-feedback.use-case.ts";
import { ViewFeedbackUseCase } from "../../../src/features/feedback/queries/view-feedback/view-feedback.use-case.ts";
import { FakeFeedbackRepository, taskPorts, triageTask } from "./fakes.ts";

const setup = () => {
  const repo = new FakeFeedbackRepository();
  repo.seed({ triageTaskId: "t_triage" });
  const tasks = taskPorts(triageTask({ state: "failed" }));
  const view = new ViewFeedbackUseCase(tasks.findTaskChain);
  return { useCase: new GetFeedbackUseCase(repo, view) };
};

describe("GetFeedbackUseCase", () => {
  it("returns the feedback with its triage task's state", () => {
    const { useCase } = setup();
    expect(useCase.execute(new GetFeedbackQuery("fb_00000001"))).toMatchObject({
      id: "fb_00000001",
      triageState: "failed",
    });
  });

  it("returns null for an unknown id", () => {
    const { useCase } = setup();
    expect(useCase.execute(new GetFeedbackQuery("fb_none"))).toBeNull();
  });
});
