import { expect, it } from "vitest";
import { ListOpenApprovalsQuery } from "../../../src/core/approval/queries/list-open-approvals/list-open-approvals.query.ts";
import { ListOpenApprovalsUseCase } from "../../../src/core/approval/queries/list-open-approvals/list-open-approvals.use-case.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";

function setup() {
  const approvals = new InMemoryApprovalRepository();
  return { approvals, list: new ListOpenApprovalsUseCase(approvals) };
}

it("lists the pending and approved approvals of every thread", () => {
  const s = setup();
  s.approvals.add(anApproval({ id: "asked" }));
  s.approvals.add(
    anApproval({ id: "granted", status: "approved", thread: "elsewhere" }),
  );
  s.approvals.add(anApproval({ id: "rejected", status: "rejected" }));
  s.approvals.add(anApproval({ id: "used", status: "used" }));
  const out = s.list.execute(new ListOpenApprovalsQuery());
  expect(out.map((a) => a.id)).toEqual(["asked", "granted"]);
});

it("returns an empty list when nothing is open", () => {
  const s = setup();
  expect(s.list.execute(new ListOpenApprovalsQuery())).toEqual([]);
});
