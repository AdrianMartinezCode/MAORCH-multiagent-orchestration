import { randomBytes } from "node:crypto";
import {
  Approval,
  type NewApproval,
} from "../../../src/core/approval/domain/model/approval.ts";
import type { ApprovalRepository } from "../../../src/core/approval/ports/out/approval.repository.ts";
import type { Caller } from "../../../src/core/domain/caller.ts";

const now = () => new Date().toISOString();

const isOpen = (a: Approval) =>
  a.status === "pending" || a.status === "approved";

/** A copy as SQLite reads it back: `args` through JSON, `decidedBy` by status. */
function asRead(approval: Approval): Approval {
  const { decidedBy, ...rest } = approval;
  return {
    ...rest,
    args: JSON.parse(JSON.stringify(approval.args)),
    ...(approval.status !== "pending" && { decidedBy: decidedBy ?? "human" }),
  };
}

/** Behaves as `SqliteApprovalRepository`: see test/approval-repository.contract.test.ts. */
export class InMemoryApprovalRepository implements ApprovalRepository {
  /** In insertion order, SQLite's rowid. A test may push one to arrange it. */
  readonly items: Approval[] = [];

  add(approval: Approval): void {
    if (this.items.some((a) => a.id === approval.id))
      throw new Error(`approval ${approval.id} exists`);
    this.items.push(asRead(approval));
  }

  save(approval: Approval): void {
    const at = this.items.findIndex((a) => a.id === approval.id);
    if (at >= 0) this.items[at] = asRead(approval);
  }

  get(id: string): Approval | null {
    return this.where((a) => a.id === id)[0] ?? null;
  }

  pending(): Approval[] {
    return this.oldestFirst((a) => a.status === "pending");
  }

  open(): Approval[] {
    return this.oldestFirst(isOpen);
  }

  openOfThread(thread: string): Approval[] {
    return this.oldestFirst((a) => a.thread === thread && isOpen(a));
  }

  rejectedByPerson(): Approval[] {
    return this.where(Approval.rejectedByPerson);
  }

  pendingFor(agent: string, thread: string, key: string): Approval | null {
    const [first] = this.where(
      (a) =>
        a.status === "pending" &&
        a.agent === agent &&
        a.thread === thread &&
        a.key === key,
    );
    return first ?? null;
  }

  grantFor(agent: string, key: string): Approval | null {
    const [first] = this.where(
      (a) => a.status === "approved" && a.agent === agent && a.key === key,
    ).sort((a, b) => (a.decidedAt ?? "").localeCompare(b.decidedAt ?? ""));
    return first ?? null;
  }

  request(req: NewApproval): { approval: Approval; created: boolean } {
    const existing = this.pendingFor(req.agent, req.thread, req.key);
    if (existing) return { approval: existing, created: false };
    const id = randomBytes(4).toString("hex");
    const approval = Approval.create({ ...req, id }, now());
    this.add(approval);
    return { approval: asRead(approval), created: true };
  }

  decide(
    id: string,
    approve: boolean,
    reason?: string,
    by: Caller = "human",
  ): Approval {
    const current = this.get(id);
    if (!current) throw new Error(`no approval ${id}`);
    const decided = Approval.decide(current, approve, { by, reason }, now());
    if (!decided)
      throw new Error(`approval ${id} is ${current.status}, not pending`);
    this.save(decided);
    return decided;
  }

  dismissThread(thread: string, why: string): Approval[] {
    const at = now();
    // In insertion order, not by `createdAt`.
    return this.where((a) => a.thread === thread).flatMap((a) => {
      const dismissed = Approval.dismiss(a, why, at);
      if (!dismissed) return [];
      this.save(dismissed);
      return [dismissed];
    });
  }

  use(id: string): boolean {
    const current = this.get(id);
    const used = current && Approval.use(current);
    if (!used) return false;
    this.save(used);
    return true;
  }

  private where(match: (a: Approval) => boolean): Approval[] {
    return this.items.map(asRead).filter(match);
  }

  private oldestFirst(match: (a: Approval) => boolean): Approval[] {
    return this.where(match).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }
}
