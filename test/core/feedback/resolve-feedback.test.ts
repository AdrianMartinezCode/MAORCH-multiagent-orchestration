import { describe, expect, it } from "vitest";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { ResolveFeedbackCommand } from "../../../src/features/feedback/commands/resolve-feedback/resolve-feedback.command.ts";
import { ResolveFeedbackUseCase } from "../../../src/features/feedback/commands/resolve-feedback/resolve-feedback.use-case.ts";
import { NotTriagedHereError } from "../../../src/features/feedback/domain/errors/not-triaged-here.error.ts";
import { aTask } from "../fakes/a-task.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { clock, FakeFeedbackRepository, taskPorts } from "./fakes.ts";

const setup = () => {
  const repo = new FakeFeedbackRepository();
  repo.seed({ status: "triaging", triageTaskId: "t_triage" });
  const tasks = taskPorts(aTask({ id: "t_new", agent: "builder" }));
  const useCase = new ResolveFeedbackUseCase(
    repo,
    tasks.findTaskChain,
    tasks.recordTaskEvent,
    new ImmediateUnitOfWork(),
    clock,
  );
  const resolve = (
    resolution: ResolveFeedbackCommand["resolution"],
    triage = "t_triage",
  ) =>
    useCase.execute(
      new ResolveFeedbackCommand(
        "fb_00000001",
        Task.threadOf(triage),
        "curator",
        resolution,
      ),
    );
  return { repo, tasks, resolve };
};

describe("ResolveFeedbackUseCase", () => {
  it("stores the outcome, links the tasks that exist and records it", () => {
    const { repo, tasks, resolve } = setup();
    resolve({
      status: "handed-off",
      summary: " sent on ",
      tasks: ["t_new", "t_missing"],
    });
    expect(repo.get("fb_00000001")).toMatchObject({
      status: "handed-off",
      resolution: "sent on",
    });
    expect(repo.get("fb_00000001")?.actions).toMatchObject([
      { kind: "task", taskId: "t_new", agent: "builder", by: "curator" },
    ]);
    expect(tasks.recordTaskEvent.calls).toMatchObject([
      { type: "feedback.resolved", data: { status: "handed-off" } },
    ]);
  });

  it("refuses another task, before checking the status", () => {
    const { resolve } = setup();
    expect(() => resolve({ status: "x", summary: "" }, "t_other")).toThrow(
      NotTriagedHereError,
    );
  });

  it("refuses an unknown status, before checking the summary", () => {
    const { resolve } = setup();
    expect(() => resolve({ status: "x", summary: "" })).toThrow(
      "'status' must be one of applied, handed-off, dismissed",
    );
  });

  it("refuses an empty summary", () => {
    const { repo, resolve } = setup();
    expect(() => resolve({ status: "applied", summary: "  " })).toThrow(
      "resolve_feedback needs a non-empty 'summary'",
    );
    expect(repo.get("fb_00000001")?.status).toBe("triaging");
  });
});
