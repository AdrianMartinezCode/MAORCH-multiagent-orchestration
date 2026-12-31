import { describe, expect, it } from "vitest";
import { ListPendingApprovalsQuery } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";

function setup() {
  const approvals = new InMemoryApprovalRepository();
  const useCase = new ListPendingApprovalsUseCase(approvals);
  const list = () =>
    useCase.execute(new ListPendingApprovalsQuery()).map((a) => a.id);
  return { approvals, list };
}

describe("ListPendingApprovalsUseCase", () => {
  it("lists every pending approval oldest first, whatever its thread", () => {
    const { approvals, list } = setup();
    const add = (id: string, thread: string, day: string) =>
      approvals.add(
        anApproval({ id, thread, createdAt: `2026-01-${day}T00:00:00.000Z` }),
      );
    add("newest", Task.threadOf("t_1"), "03");
    add("oldest", "chat", "01");
    add("middle", Task.threadOf("t_2"), "02");

    expect(list()).toEqual(["oldest", "middle", "newest"]);
  });

  it("lists none that is not pending", () => {
    const { approvals, list } = setup();
    approvals.add(anApproval({ id: "waiting" }));
    approvals.add(anApproval({ id: "approved", status: "approved" }));
    approvals.add(anApproval({ id: "rejected", status: "rejected" }));
    approvals.add(anApproval({ id: "used", status: "used" }));

    expect(list()).toEqual(["waiting"]);
  });
});
