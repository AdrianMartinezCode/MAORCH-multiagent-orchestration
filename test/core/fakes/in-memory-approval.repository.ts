import type { Approval } from "../../../src/core/approval/domain/model/approval.ts";
import type { ApprovalRepository } from "../../../src/core/approval/ports/out/approval.repository.ts";

/** The use cases call `pending` and `dismissThread`; the rest throws. */
export class InMemoryApprovalRepository implements ApprovalRepository {
  readonly items: Approval[] = [];

  pending(): Approval[] {
    return this.items.filter((a) => a.status === "pending");
  }

  dismissThread(thread: string, why: string): Approval[] {
    const hit = this.items.filter(
      (a) =>
        a.thread === thread &&
        (a.status === "pending" || a.status === "approved"),
    );
    for (const a of hit) {
      Object.assign(a, {
        status: "rejected",
        reason: why,
        decidedBy: "cancel",
      });
    }
    return hit;
  }

  request(): never {
    throw new Error("not faked: request");
  }
  decide(): never {
    throw new Error("not faked: decide");
  }
  get(): never {
    throw new Error("not faked: get");
  }
  open(): never {
    throw new Error("not faked: open");
  }
  rejectedByPerson(): never {
    throw new Error("not faked: rejectedByPerson");
  }
  grantFor(): never {
    throw new Error("not faked: grantFor");
  }
  use(): never {
    throw new Error("not faked: use");
  }
}
