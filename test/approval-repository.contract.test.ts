// The behaviour every `ApprovalRepository` has; SQLite is the reference.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SqliteStore } from "../src/adapters/out/sqlite/sqlite-store.ts";
import {
  Approval,
  type NewApproval,
} from "../src/core/approval/domain/model/approval.ts";
import type { ApprovalRepository } from "../src/core/approval/ports/out/approval.repository.ts";
import { anApproval } from "./core/fakes/an-approval.ts";
import { InMemoryApprovalRepository } from "./core/fakes/in-memory-approval.repository.ts";

type Opened = { approvals: ApprovalRepository; close: () => void };

const implementations: [string, () => Opened][] = [
  [
    "InMemoryApprovalRepository",
    () => ({ approvals: new InMemoryApprovalRepository(), close: () => {} }),
  ],
  [
    "SqliteApprovalRepository",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "approvals-contract-"));
      const store = new SqliteStore(join(dir, "agents.db"));
      return {
        approvals: store.approvals,
        close: () => {
          store.close();
          rmSync(dir, { recursive: true, force: true });
        },
      };
    },
  ],
];

const ids = (list: Approval[]) => list.map((a) => a.id);

const T0 = "2030-01-01T00:00:00.000Z";
const T1 = "2030-01-02T00:00:00.000Z";
const T2 = "2030-01-03T00:00:00.000Z";

const setClock = (at: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(at));
};

const newApproval: NewApproval = {
  agent: "worker",
  thread: "chat",
  messageId: "m1",
  action: "send_message",
  args: { to: "human" },
  key: "k",
  rule: "r",
};

const decided = { decidedAt: T1, decidedBy: "human" } as const;

/** Changes a caller's copy, at the top and inside `args`. */
const scribble = (approval: Approval) => {
  const inner = approval.args["inner"];
  if (typeof inner !== "object" || inner === null) throw new Error("no inner");
  Object.assign(inner, { n: 99 });
  Object.assign(approval.args, { added: true });
  Object.assign(approval, { status: "used", rule: "changed" });
};

describe.each(implementations)(
  "ApprovalRepository contract: %s",
  (_n, open) => {
    let approvals: ApprovalRepository;
    let close: () => void;

    beforeEach(() => {
      ({ approvals, close } = open());
    });

    afterEach(() => {
      vi.useRealTimers();
      close();
    });

    const seed = (...list: Partial<Approval>[]) => {
      for (const over of list) approvals.add(anApproval(over));
    };

    describe("add, get and save", () => {
      it("gives back an added approval without optional fields", () => {
        approvals.add(anApproval());

        expect(approvals.get("a1")).toStrictEqual(anApproval());
      });

      it("gives back an added approval with every optional field", () => {
        const full = anApproval({
          status: "rejected",
          reason: "",
          decidedAt: T1,
          decidedBy: "external:term",
        });

        approvals.add(full);

        expect(approvals.get("a1")).toStrictEqual(full);
      });

      it("reads a decided one without decidedBy as decided by human", () => {
        seed({ status: "approved", decidedAt: T1 });

        expect(approvals.get("a1")?.decidedBy).toBe("human");
      });

      it("stores args as JSON", () => {
        const nested = { a: { b: [1, "two", null, { c: false }] } };
        seed({ args: { ...nested, when: new Date(T0), gone: undefined } });

        expect(approvals.get("a1")?.args).toStrictEqual({
          ...nested,
          when: T0,
        });
      });

      it("throws on adding a taken id", () => {
        seed({});

        expect(() => approvals.add(anApproval({ rule: "other" }))).toThrow();
        expect(approvals.get("a1")?.rule).toBe("r");
      });

      it("gets null for an unknown id", () => {
        seed({});

        expect(approvals.get("nope")).toBeNull();
      });

      it("saves status, reason, decidedBy and decidedAt over the stored ones", () => {
        seed({ status: "approved", reason: "yes", ...decided });
        const changed = anApproval({
          status: "rejected",
          reason: "no",
          decidedAt: T2,
          decidedBy: "cancel",
        });

        approvals.save(changed);

        expect(approvals.get("a1")).toStrictEqual(changed);
      });

      it("stores nothing on saving an unknown id", () => {
        expect(() => approvals.save(anApproval())).not.toThrow();
        expect(approvals.get("a1")).toBeNull();
        expect(approvals.pending()).toEqual([]);
      });
    });

    describe("the caller cannot change a stored approval", () => {
      const original = () => anApproval({ args: { inner: { n: 1 } } });

      it("through the object passed to add", () => {
        const given = original();
        approvals.add(given);

        scribble(given);

        expect(approvals.get("a1")).toStrictEqual(original());
      });

      it("through the object passed to save", () => {
        approvals.add(original());
        const given = original();
        approvals.save(given);

        scribble(given);

        expect(approvals.get("a1")).toStrictEqual(original());
      });

      it("through the object returned by get", () => {
        approvals.add(original());
        const got = approvals.get("a1");
        if (!got) throw new Error("not stored");

        scribble(got);

        expect(approvals.get("a1")).toStrictEqual(original());
      });

      it("through the objects returned by pending", () => {
        approvals.add(original());

        for (const a of approvals.pending()) scribble(a);

        expect(approvals.get("a1")).toStrictEqual(original());
      });
    });

    describe("lists", () => {
      // Inserted out of createdAt order, with a tie whose ids are not sorted.
      const seedMixed = () =>
        seed(
          { id: "late", createdAt: T2 },
          { id: "tie-z", createdAt: T1 },
          { id: "tie-b", createdAt: T1 },
          { id: "grant", createdAt: T0, status: "approved", ...decided },
          { id: "no", createdAt: T0, status: "rejected", ...decided },
          { id: "spent", createdAt: T0, status: "used", ...decided },
          { id: "other", createdAt: T0, thread: "else" },
        );

      it("lists the pending ones oldest first", () => {
        seedMixed();

        expect(ids(approvals.pending())).toEqual([
          "other",
          "tie-z",
          "tie-b",
          "late",
        ]);
      });

      it("lists the open ones, pending or approved, oldest first", () => {
        seedMixed();

        expect(ids(approvals.open())).toEqual([
          "grant",
          "other",
          "tie-z",
          "tie-b",
          "late",
        ]);
      });

      it("lists the open ones of one thread oldest first", () => {
        seedMixed();

        expect(ids(approvals.openOfThread("chat"))).toEqual([
          "grant",
          "tie-z",
          "tie-b",
          "late",
        ]);
        expect(approvals.openOfThread("nope")).toEqual([]);
      });
    });

    it("lists what a person rejected, in insertion order, as the entity says", () => {
      const rejected = (
        id: string,
        createdAt: string,
        over: Partial<Approval> = {},
      ) =>
        anApproval({ id, createdAt, status: "rejected", ...decided, ...over });
      const all = [
        anApproval({ id: "pending" }),
        anApproval({ id: "approved", status: "approved", ...decided }),
        anApproval({ id: "used", status: "used", ...decided }),
        rejected("by-human", T2),
        rejected("by-external", T0, { decidedBy: "external:x" }),
        rejected("by-cancel", T0, { decidedBy: "cancel" }),
        rejected("after", T0, { reason: "dismissed after approval: x" }),
        rejected("after-caps", T0, { reason: "Dismissed After Approval: x" }),
        rejected("by-me", T1, { reason: "dismissed by me" }),
        anApproval({ id: "no-reason", status: "rejected" }),
      ];
      for (const a of all) approvals.add(a);

      const listed = ids(approvals.rejectedByPerson());

      expect(listed).toEqual(["by-human", "by-external", "by-me", "no-reason"]);
      expect(listed).toEqual(
        ids(all.filter((a) => Approval.rejectedByPerson(a))),
      );
    });

    describe("pendingFor", () => {
      it("finds the first inserted pending one of agent, thread and key", () => {
        seed(
          { id: "decided", status: "approved", ...decided },
          { id: "z-first" },
          { id: "b-second" },
        );

        expect(approvals.pendingFor("worker", "chat", "k")?.id).toBe("z-first");
      });

      it.each([
        ["agent", "other", "chat", "k"],
        ["thread", "worker", "else", "k"],
        ["key", "worker", "chat", "k2"],
      ])("is null when the %s differs", (_what, agent, thread, key) => {
        seed({});

        expect(approvals.pendingFor(agent, thread, key)).toBeNull();
      });

      it("is null when nothing is pending", () => {
        seed({ status: "used", ...decided });

        expect(approvals.pendingFor("worker", "chat", "k")).toBeNull();
      });
    });

    describe("grantFor", () => {
      const grant = { status: "approved", decidedBy: "human" } as const;

      it("finds the approved one decided earliest, then inserted first", () => {
        seed(
          { id: "later", ...grant, decidedAt: T2 },
          { id: "z-first", ...grant, decidedAt: T1 },
          { id: "b-second", ...grant, decidedAt: T1 },
        );

        expect(approvals.grantFor("worker", "k")?.id).toBe("z-first");
      });

      it("is null for another agent or key, or without an approved one", () => {
        seed(
          { id: "pending" },
          { id: "used", status: "used", ...decided },
          { id: "rejected", status: "rejected", ...decided },
          { id: "other-agent", agent: "other", ...grant, decidedAt: T1 },
          { id: "other-key", key: "k2", ...grant, decidedAt: T1 },
        );

        expect(approvals.grantFor("worker", "k")).toBeNull();
      });
    });

    describe("request", () => {
      it("makes a pending approval with an 8-hex id", () => {
        setClock(T1);

        const { approval, created } = approvals.request(newApproval);

        expect(created).toBe(true);
        expect(approval.id).toMatch(/^[0-9a-f]{8}$/);
        expect(approval).toStrictEqual({
          ...newApproval,
          id: approval.id,
          status: "pending",
          createdAt: T1,
        });
        expect(approvals.get(approval.id)).toStrictEqual(approval);
      });

      it("returns the same pending request with created false", () => {
        const first = approvals.request(newApproval);
        const again = approvals.request({ ...newApproval, messageId: "m2" });

        expect(again).toStrictEqual({
          approval: first.approval,
          created: false,
        });
        expect(approvals.pending()).toHaveLength(1);
      });

      it.each([{ thread: "else" }, { agent: "other" }, { key: "k2" }])(
        "makes a new one for %o",
        (over) => {
          const first = approvals.request(newApproval);
          const other = approvals.request({ ...newApproval, ...over });

          expect(other.created).toBe(true);
          expect(other.approval.id).not.toBe(first.approval.id);
        },
      );
    });

    describe("decide", () => {
      it.each([
        [true, "approved"],
        [false, "rejected"],
      ] as const)("(approve: %s) stores %s by human", (approve, status) => {
        seed({});
        setClock(T1);

        const after = approvals.decide("a1", approve);

        expect(after).toStrictEqual(anApproval({ status, ...decided }));
        expect(approvals.get("a1")).toStrictEqual(after);
      });

      it("keeps the given reason and decider", () => {
        seed({});

        expect(
          approvals.decide("a1", false, "no", "external:term"),
        ).toMatchObject({ reason: "no", decidedBy: "external:term" });
      });

      it("throws for one that is not pending", () => {
        seed({ status: "approved", ...decided });

        expect(() => approvals.decide("a1", false)).toThrow(
          "approval a1 is approved, not pending",
        );
        expect(approvals.get("a1")?.status).toBe("approved");
      });

      it("throws for an unknown id", () => {
        expect(() => approvals.decide("nope", true)).toThrow(
          "no approval nope",
        );
      });
    });

    describe("dismissThread", () => {
      it("rejects the thread's open ones and returns them as inserted", () => {
        const grant = {
          status: "approved",
          reason: "yes",
          decidedAt: T0,
          decidedBy: "external:term",
        } as const;
        seed(
          { id: "waiting", createdAt: T2 },
          { id: "grant", createdAt: T0, ...grant },
          { id: "other", thread: "else" },
          { id: "no", status: "rejected", ...decided },
          { id: "spent", status: "used", ...decided },
        );
        setClock(T1);

        const dismissed = approvals.dismissThread("chat", "stopped");

        expect(dismissed).toStrictEqual([
          anApproval({
            id: "waiting",
            createdAt: T2,
            status: "rejected",
            reason: "dismissed: stopped",
            decidedAt: T1,
            decidedBy: "cancel",
          }),
          anApproval({
            id: "grant",
            createdAt: T0,
            ...grant,
            status: "rejected",
            reason: "dismissed after approval: stopped",
          }),
        ]);
        expect(approvals.get("waiting")).toStrictEqual(dismissed[0]);
        expect(approvals.get("grant")).toStrictEqual(dismissed[1]);
        expect(approvals.get("other")?.status).toBe("pending");
        expect(approvals.get("no")?.reason).toBeUndefined();
        expect(approvals.get("spent")?.status).toBe("used");
        expect(approvals.dismissThread("chat", "again")).toEqual([]);
      });
    });

    describe("use", () => {
      it("uses a grant once", () => {
        seed({ status: "approved", ...decided });

        expect(approvals.use("a1")).toBe(true);
        expect(approvals.get("a1")?.status).toBe("used");
        expect(approvals.use("a1")).toBe(false);
      });

      it("is false for a pending or unknown one", () => {
        seed({});

        expect(approvals.use("a1")).toBe(false);
        expect(approvals.use("nope")).toBe(false);
        expect(approvals.get("a1")?.status).toBe("pending");
      });
    });
  },
);
