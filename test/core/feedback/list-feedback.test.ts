import { describe, expect, it } from "vitest";
import { ListFeedbackQuery } from "../../../src/features/feedback/queries/list-feedback/list-feedback.query.ts";
import { ListFeedbackUseCase } from "../../../src/features/feedback/queries/list-feedback/list-feedback.use-case.ts";
import { ViewFeedbackUseCase } from "../../../src/features/feedback/queries/view-feedback/view-feedback.use-case.ts";
import { FakeFeedbackRepository, taskPorts, triageTask } from "./fakes.ts";

const setup = () => {
  const repo = new FakeFeedbackRepository();
  const tasks = taskPorts(triageTask());
  const view = new ViewFeedbackUseCase(tasks.findTaskChain);
  return { repo, useCase: new ListFeedbackUseCase(repo, view) };
};

describe("ListFeedbackUseCase", () => {
  it("shows the human all feedback, with the triage task's state", () => {
    const { repo, useCase } = setup();
    repo.seed({ triageTaskId: "t_triage" });
    repo.seed({ id: "fb_2", givenBy: "boss" });
    const list = useCase.execute(new ListFeedbackQuery("human"));
    expect(list.map((f) => [f.id, f.triageState])).toEqual([
      ["fb_2", undefined],
      ["fb_00000001", "working"],
    ]);
  });

  it("shows another caller only what it gave", () => {
    const { repo, useCase } = setup();
    repo.seed();
    repo.seed({ id: "fb_2", givenBy: "boss" });
    const list = useCase.execute(new ListFeedbackQuery("boss"));
    expect(list.map((f) => f.id)).toEqual(["fb_2"]);
  });

  it("lists 50 by default", () => {
    const { repo, useCase } = setup();
    for (let i = 0; i < 51; i++) repo.seed({ id: `fb_${i}` });
    expect(useCase.execute(new ListFeedbackQuery("human"))).toHaveLength(50);
  });

  it("refuses an unknown status", () => {
    const { useCase } = setup();
    expect(() =>
      useCase.execute(new ListFeedbackQuery("human", { status: "x" })),
    ).toThrow(/^'status' must be one of noted, /);
  });
});
