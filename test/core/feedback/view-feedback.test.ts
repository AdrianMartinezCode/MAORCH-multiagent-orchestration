import { describe, expect, it } from "vitest";
import { ViewFeedbackQuery } from "../../../src/features/feedback/queries/view-feedback/view-feedback.query.ts";
import { ViewFeedbackUseCase } from "../../../src/features/feedback/queries/view-feedback/view-feedback.use-case.ts";
import { aFeedback, taskPorts, triageTask } from "./fakes.ts";

const setup = () => {
  const tasks = taskPorts(triageTask({ state: "failed" }));
  return { tasks, useCase: new ViewFeedbackUseCase(tasks.findTaskChain) };
};

describe("ViewFeedbackUseCase", () => {
  it("returns the feedback with its triage task's state", () => {
    const { useCase } = setup();
    const feedback = aFeedback({ triageTaskId: "t_triage" });
    expect(useCase.execute(new ViewFeedbackQuery(feedback))).toStrictEqual({
      ...feedback,
      triageState: "failed",
    });
  });

  it("has no triageState without a triage task, and looks for none", () => {
    const { useCase, tasks } = setup();
    const feedback = aFeedback();
    expect(useCase.execute(new ViewFeedbackQuery(feedback))).toStrictEqual(
      feedback,
    );
    expect(tasks.findTaskChain.calls).toEqual([]);
  });

  it("has no triageState when the triage task does not exist", () => {
    const { useCase } = setup();
    const feedback = aFeedback({ triageTaskId: "t_gone" });
    expect(useCase.execute(new ViewFeedbackQuery(feedback))).toStrictEqual(
      feedback,
    );
  });
});
