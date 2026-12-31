import { describe, expect, it } from "vitest";
import {
  Approval,
  type NewApproval,
} from "../../../src/core/approval/domain/model/approval.ts";
import { anApproval } from "../fakes/an-approval.ts";

const AT = "2030-01-02T00:00:00.000Z";
const EARLIER = "2030-01-01T00:00:00.000Z";

const approved = anApproval({
  status: "approved",
  reason: "go on",
  decidedAt: EARLIER,
  decidedBy: "external:term",
});
const rejected = anApproval({ status: "rejected", decidedBy: "human" });
const used = anApproval({ status: "used", decidedBy: "human" });

describe("Approval.create", () => {
  it("makes a pending approval with the given fields, id and time", () => {
    const fields: NewApproval & { id: string } = {
      id: "0a1b2c3d",
      agent: "worker",
      thread: "chat",
      messageId: "m1",
      action: "tool:Bash",
      args: { command: "ls" },
      key: "k",
      rule: "r",
    };

    expect(Approval.create(fields, AT)).toStrictEqual({
      ...fields,
      status: "pending",
      createdAt: AT,
    });
  });
});

describe("Approval.decide", () => {
  it.each([
    [true, "approved"],
    [false, "rejected"],
  ] as const)(
    "decides a pending one (approve: %s) as %s",
    (approve, status) => {
      expect(
        Approval.decide(anApproval(), approve, { by: "external:term" }, AT),
      ).toStrictEqual({
        ...anApproval(),
        status,
        decidedBy: "external:term",
        decidedAt: AT,
      });
    },
  );

  it.each(["too risky", ""])("keeps the given reason %j", (reason) => {
    expect(
      Approval.decide(anApproval(), false, { by: "human", reason }, AT),
    ).toStrictEqual({
      ...anApproval(),
      status: "rejected",
      reason,
      decidedBy: "human",
      decidedAt: AT,
    });
  });

  it.each([approved, rejected, used])(
    "gives null for a $status one",
    (approval) => {
      expect(Approval.decide(approval, true, { by: "human" }, AT)).toBeNull();
    },
  );

  it("does not change its input", () => {
    const input = anApproval();

    Approval.decide(input, true, { by: "human", reason: "ok" }, AT);

    expect(input).toStrictEqual(anApproval());
  });
});

describe("Approval.dismiss", () => {
  it("rejects a pending one as cancel", () => {
    expect(Approval.dismiss(anApproval(), "stopped", AT)).toStrictEqual({
      ...anApproval(),
      status: "rejected",
      reason: "dismissed: stopped",
      decidedBy: "cancel",
      decidedAt: AT,
    });
  });

  it("rejects an approved one, keeping who decided and when", () => {
    expect(Approval.dismiss(approved, "stopped", AT)).toStrictEqual({
      ...approved,
      status: "rejected",
      reason: "dismissed after approval: stopped",
    });
  });

  it.each([rejected, used])("gives null for a $status one", (approval) => {
    expect(Approval.dismiss(approval, "stopped", AT)).toBeNull();
  });
});

describe("Approval.use", () => {
  it("makes an approved one used and changes nothing else", () => {
    expect(Approval.use(approved)).toStrictEqual({
      ...approved,
      status: "used",
    });
  });

  it.each([anApproval(), rejected, used])(
    "gives null for a $status one",
    (approval) => {
      expect(Approval.use(approval)).toBeNull();
    },
  );
});

describe("Approval.rejectedByPerson", () => {
  it.each([
    anApproval({ status: "rejected", decidedBy: "human" }),
    anApproval({ status: "rejected", decidedBy: "external:term" }),
    // Rows from before v12 have no decidedBy.
    anApproval({ status: "rejected" }),
    anApproval({ status: "rejected", reason: "dismissed by me" }),
    // Only ASCII case is folded, as SQLite's LIKE does.
    anApproval({
      status: "rejected",
      reason: "dismi\u017Fsed after approval: x",
    }),
  ])("is true for a rejection ($decidedBy, $reason)", (approval) => {
    expect(Approval.rejectedByPerson(approval)).toBe(true);
  });

  it.each([
    anApproval({ status: "rejected", decidedBy: "cancel" }),
    anApproval({
      status: "rejected",
      decidedBy: "human",
      reason: "dismissed after approval: x",
    }),
    anApproval({
      status: "rejected",
      reason: "Dismissed After Approval: x",
    }),
  ])("is false for a dismissal ($decidedBy, $reason)", (approval) => {
    expect(Approval.rejectedByPerson(approval)).toBe(false);
  });

  it.each([anApproval(), approved, used])(
    "is false for a $status one",
    (approval) => {
      expect(Approval.rejectedByPerson(approval)).toBe(false);
    },
  );
});
