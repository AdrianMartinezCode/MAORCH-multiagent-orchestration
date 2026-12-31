import { describe, expect, it } from "vitest";
import { DismissApprovalsCommand } from "../../../src/core/approval/commands/dismiss-approvals/dismiss-approvals.command.ts";
import { DismissApprovalsUseCase } from "../../../src/core/approval/commands/dismiss-approvals/dismiss-approvals.use-case.ts";
import type { Approval } from "../../../src/core/approval/domain/model/approval.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";

const T0 = "2030-01-01T00:00:00.000Z";
const T1 = "2030-01-02T00:00:00.000Z";
const NOW = "2030-01-03T00:00:00.000Z";

const decided = { decidedAt: T0, decidedBy: "human" } as const;

function setup(...seeded: Approval[]) {
  const approvals = new InMemoryApprovalRepository();
  for (const a of seeded) approvals.add(a);
  const clock = new FakeClock();
  clock.time = Date.parse(NOW);
  const useCase = new DismissApprovalsUseCase(approvals, clock);
  const dismiss = () =>
    useCase.execute(new DismissApprovalsCommand("chat", "stopped"));
  return { approvals, dismiss };
}

describe("DismissApprovalsUseCase", () => {
  it("dismisses and stores the thread's open ones, oldest first", () => {
    const late = anApproval({ id: "late", createdAt: T1 });
    const grant = anApproval({
      id: "grant",
      status: "approved",
      ...decided,
    });
    const early = anApproval({ id: "early" });
    const { approvals, dismiss } = setup(late, grant, early);

    const dismissed = dismiss();

    const byCancel = {
      status: "rejected",
      reason: "dismissed: stopped",
      decidedAt: NOW,
      decidedBy: "cancel",
    } as const;
    expect(dismissed).toStrictEqual([
      {
        ...grant,
        status: "rejected",
        reason: "dismissed after approval: stopped",
      },
      { ...early, ...byCancel },
      { ...late, ...byCancel },
    ]);
    for (const a of dismissed) {
      expect(approvals.get(a.id)).toStrictEqual(a);
    }
  });

  it("leaves other threads and closed approvals as they were", () => {
    const untouched = [
      anApproval({ id: "other", thread: "else" }),
      anApproval({ id: "no", status: "rejected", ...decided }),
      anApproval({ id: "spent", status: "used", ...decided }),
    ];
    const { approvals, dismiss } = setup(anApproval(), ...untouched);

    expect(dismiss().map((a) => a.id)).toEqual(["a1"]);
    for (const a of untouched) {
      expect(approvals.get(a.id)).toStrictEqual(a);
    }
  });

  it("returns nothing when nothing is open", () => {
    const { dismiss } = setup(anApproval({ status: "used", ...decided }));

    expect(dismiss()).toEqual([]);
  });
});
