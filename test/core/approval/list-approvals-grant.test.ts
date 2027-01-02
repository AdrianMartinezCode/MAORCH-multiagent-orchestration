import { describe, expect, it } from "vitest";
import { ApprovalsNotGrantedError } from "../../../src/core/approval/domain/errors/approvals-not-granted.error.ts";
import { ListApprovalsQuery } from "../../../src/core/approval/queries/list-approvals/list-approvals.query.ts";
import { ListApprovalsUseCase } from "../../../src/core/approval/queries/list-approvals/list-approvals.use-case.ts";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";

function setup(granted: boolean) {
  const approvals = new InMemoryApprovalRepository();
  approvals.add(anApproval({ id: "seen", thread: "open" }));
  approvals.add(anApproval({ id: "unseen", thread: "closed" }));
  approvals.add(anApproval({ id: "done", thread: "open", status: "approved" }));
  const pending = new ListPendingApprovalsUseCase(approvals);
  const listed = { times: 0 };
  const useCase = new ListApprovalsUseCase(
    {
      execute: (query) => {
        listed.times += 1;
        return pending.execute(query);
      },
    },
    { execute: ({ thread }) => thread === "open" },
    { execute: () => granted },
  );
  const list = () =>
    useCase.execute(new ListApprovalsQuery("external:x")).map((a) => a.id);
  return { listed, list };
}

describe("ListApprovalsUseCase with the grant", () => {
  it("refuses a caller without the grant and lists nothing", () => {
    const { listed, list } = setup(false);

    expect(list).toThrow(ApprovalsNotGrantedError);
    expect(listed.times).toBe(0);
  });

  it("lists a granted caller only the pending ones of visible threads", () => {
    expect(setup(true).list()).toEqual(["seen"]);
  });
});
