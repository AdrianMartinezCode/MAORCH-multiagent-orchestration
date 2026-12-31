import { describe, expect, it } from "vitest";
import { ListApprovalsQuery } from "../../../src/core/approval/queries/list-approvals/list-approvals.query.ts";
import { ListApprovalsUseCase } from "../../../src/core/approval/queries/list-approvals/list-approvals.use-case.ts";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import type { Caller } from "../../../src/core/domain/caller.ts";
import { TaskNotFoundError } from "../../../src/core/task/domain/errors/task-not-found.error.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { CheckThreadVisibleUseCase } from "../../../src/core/task/queries/check-thread-visible/check-thread-visible.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";

function setup() {
  const approvals = new InMemoryApprovalRepository();
  const add = (id: string, thread: string) =>
    approvals.add(anApproval({ id, thread }));
  add("mine", Task.threadOf("t_1"));
  add("ended", Task.threadOf("t_2"));
  add("theirs", Task.threadOf("t_3"));
  add("chat", "chat");
  approvals.add(
    anApproval({
      id: "done",
      thread: Task.threadOf("t_1"),
      status: "approved",
    }),
  );
  const failure: { error?: Error } = {};
  const useCase = new ListApprovalsUseCase(
    new ListPendingApprovalsUseCase(approvals),
    new CheckThreadVisibleUseCase(
      {
        execute: ({ thread }) =>
          thread === Task.threadOf("t_2") ? "task failed" : null,
      },
      {
        execute: ({ id }) => {
          if (failure.error) throw failure.error;
          if (id === "t_3") throw new TaskNotFoundError(id);
          return { task: aTask({ id }), events: [] };
        },
      },
    ),
    { execute: () => true },
  );
  const list = (caller: Caller) =>
    useCase.execute(new ListApprovalsQuery(caller)).map((a) => a.id);
  return { failure, list };
}

describe("ListApprovalsUseCase", () => {
  it("lists a caller only the pending ones of its live task threads", () => {
    const { list } = setup();

    expect(list("external:x")).toEqual(["mine"]);
  });

  it("lets an error that is not a domain error through", () => {
    const { failure, list } = setup();
    failure.error = new Error("disk gone");

    expect(() => list("external:x")).toThrow("disk gone");
  });
});
