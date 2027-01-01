// The behaviour every `ApprovalRepository` has; SQLite is the reference.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { Approval } from "../src/core/approval/domain/model/approval.ts";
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
      const store = new SqliteDatabase(join(dir, "agents.db"));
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
  },
);
