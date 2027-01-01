import { describe, expect, it } from "vitest";
import { ListRejectedApprovalsQuery } from "../../../src/core/approval/queries/list-rejected-approvals/list-rejected-approvals.query.ts";
import { ListRejectedApprovalsUseCase } from "../../../src/core/approval/queries/list-rejected-approvals/list-rejected-approvals.use-case.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";

describe("ListRejectedApprovalsUseCase", () => {
  it("lists the approvals a person rejected, not the dismissed ones", () => {
    const approvals = new InMemoryApprovalRepository();
    approvals.add(anApproval({ id: "no", status: "rejected" }));
    approvals.add(
      anApproval({
        id: "dismissed",
        status: "rejected",
        decidedBy: "cancel",
      }),
    );
    approvals.add(
      anApproval({
        id: "after",
        status: "rejected",
        reason: "dismissed after approval: x",
      }),
    );
    approvals.add(anApproval({ id: "also-no", status: "rejected" }));
    approvals.add(anApproval({ id: "waiting" }));
    approvals.add(anApproval({ id: "yes", status: "approved" }));

    const listed = new ListRejectedApprovalsUseCase(approvals).execute(
      new ListRejectedApprovalsQuery(),
    );

    expect(listed.map((a) => a.id)).toEqual(["no", "also-no"]);
  });
});
