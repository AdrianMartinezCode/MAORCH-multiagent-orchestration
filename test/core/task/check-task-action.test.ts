import { describe, expect, it } from "vitest";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import type { Action } from "../../../src/core/gate/domain/model/action.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import type { Caller } from "../../../src/core/shared/caller.ts";
import { DomainError } from "../../../src/core/shared/domain.error.ts";
import { InvalidTaskError } from "../../../src/core/task/domain/errors/invalid-task.error.ts";
import { CheckTaskActionQuery } from "../../../src/core/task/queries/check-task-action/check-task-action.query.ts";
import { CheckTaskActionUseCase } from "../../../src/core/task/queries/check-task-action/check-task-action.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { setup } from "./setup.ts";

describe("CheckTaskActionUseCase", () => {
  it("says why an actor may not take a task action", () => {
    const s = setup();
    const useCase = new CheckTaskActionUseCase(
      s.tasks,
      new ListPendingApprovalsUseCase(s.approvals),
      new ListPendingQuestionsUseCase(s.questions),
      s.holds,
    );
    const why = (action: Action, actor: Caller = "boss", thread?: string) => {
      try {
        useCase.execute(new CheckTaskActionQuery(action, actor, thread));
        return null;
      } catch (error) {
        if (error instanceof DomainError) return error.message;
        throw error;
      }
    };
    const mine = s.task("t_1");
    s.task("t_2", "completed");
    const reply = (taskId: string): Action => ({
      kind: "reply_task",
      taskId,
      message: "yes",
    });

    const update: Action = {
      kind: "update_task",
      state: "completed",
      message: "done",
    };
    expect(why(update, "worker", mine.thread)).toBeNull();
    expect(why(update, "worker")).toMatch("only on a task you are doing");
    expect(why(update, "boss", mine.thread)).toMatch("only on a task");
    expect(why(update, "worker", "task:t_2")).not.toBeNull();
    expect(why(reply("x"))).toBe("no task x");
    expect(why(reply("t_2"))).toMatch("not waiting for input");
    expect(why({ kind: "cancel_task", taskId: "t_2" })).toBe(
      "task t_2 is completed",
    );
    expect(why({ kind: "create_task", agent: "boss", input: "do it" })).toMatch(
      "to itself",
    );

    s.approvals.items.push(anApproval({ thread: mine.thread }));
    expect(why(reply("t_1"))).toMatch("waits on an approval (a1)");
    s.questions.items.push(aQuestion({ thread: mine.thread }));
    expect(why(reply("t_1"))).toMatch("human question (q1)");
    expect(why(reply("t_1"), "external:x")).toMatch("answer_question q1");
  });

  it("refuses to complete a held task, saying why it is held", () => {
    const s = setup();
    const useCase = new CheckTaskActionUseCase(
      s.tasks,
      new ListPendingApprovalsUseCase(s.approvals),
      new ListPendingQuestionsUseCase(s.questions),
      s.holds,
    );
    const mine = s.task("t_1");
    s.holds.held.add("t_1");
    const run =
      (action: Action, actor = "worker") =>
      () =>
        useCase.execute(new CheckTaskActionQuery(action, actor, mine.thread));
    const update = (state: "completed" | "failed" | "input-required") =>
      run({ kind: "update_task", state, message: "m" });

    expect(update("completed")).toThrow("waiting on a probe");
    expect(update("failed")).not.toThrow();
    expect(update("input-required")).not.toThrow();
    expect(run({ kind: "cancel_task", taskId: "t_1" }, "boss")).not.toThrow();
  });

  it("throws InvalidTaskError for a missing task", () => {
    const s = setup();
    const useCase = new CheckTaskActionUseCase(
      s.tasks,
      new ListPendingApprovalsUseCase(s.approvals),
      new ListPendingQuestionsUseCase(s.questions),
      s.holds,
    );
    const query = new CheckTaskActionQuery(
      { kind: "cancel_task", taskId: "x" },
      "boss",
    );
    expect(() => useCase.execute(query)).toThrow(InvalidTaskError);
    expect(() => useCase.execute(query)).toThrow("no task x");
  });
});
