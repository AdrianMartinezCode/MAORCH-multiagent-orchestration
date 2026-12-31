import { describe, expect, it } from "vitest";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { ListTasksWaitingOnHumanQuery } from "../../../src/core/task/queries/list-tasks-waiting-on-human/list-tasks-waiting-on-human.query.ts";
import { ListTasksWaitingOnHumanUseCase } from "../../../src/core/task/queries/list-tasks-waiting-on-human/list-tasks-waiting-on-human.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { setup } from "./setup.ts";

function arrange() {
  const s = setup();
  const useCase = new ListTasksWaitingOnHumanUseCase(
    new ListPendingApprovalsUseCase(s.approvals),
    new ListPendingQuestionsUseCase(s.questions),
  );
  const waiting = () => useCase.execute(new ListTasksWaitingOnHumanQuery());
  return { ...s, waiting };
}

describe("ListTasksWaitingOnHumanUseCase", () => {
  it("lists each task's pending questions, then its pending approvals", () => {
    const s = arrange();
    const thread = Task.threadOf("t_1");
    s.approvals.items.push(anApproval({ id: "a1", thread }));
    s.questions.items.push(aQuestion({ id: "q1", thread }));
    s.questions.items.push(
      aQuestion({ id: "q2", thread: Task.threadOf("t_2") }),
    );
    expect(s.waiting()).toEqual(
      new Map([
        ["t_1", ["question q1", "approval a1"]],
        ["t_2", ["question q2"]],
      ]),
    );
  });

  it("leaves out non-task threads and items that are not pending", () => {
    const s = arrange();
    const thread = Task.threadOf("t_1");
    s.questions.items.push(
      aQuestion({ id: "q1", thread: "chat" }),
      aQuestion({ id: "q2", thread, status: "answered" }),
    );
    s.approvals.items.push(
      anApproval({ id: "a1", thread: "chat" }),
      anApproval({ id: "a2", thread, status: "approved" }),
    );
    expect(s.waiting()).toEqual(new Map());
  });
});
