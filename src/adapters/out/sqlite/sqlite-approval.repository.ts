import type Database from "better-sqlite3";
import type {
  Approval,
  ApprovalStatus,
} from "../../../core/approval/domain/model/approval.ts";
import type { ApprovalRepository } from "../../../core/approval/ports/out/approval.repository.ts";
import type { Caller } from "../../../core/domain/caller.ts";
import type { AgentId } from "../../../core/domain/types.ts";

type Row = {
  id: string;
  agent: string;
  thread: string;
  message_id: string;
  action: string;
  args_json: string;
  key: string;
  rule: string;
  status: ApprovalStatus;
  reason: string | null;
  created_at: string;
  decided_at: string | null;
  decided_by: Caller | "cancel" | null;
};

const toApproval = (r: Row): Approval => ({
  id: r.id,
  agent: r.agent,
  thread: r.thread,
  messageId: r.message_id,
  action: r.action,
  args: JSON.parse(r.args_json),
  key: r.key,
  rule: r.rule,
  status: r.status,
  ...(r.reason !== null && { reason: r.reason }),
  createdAt: r.created_at,
  ...(r.decided_at !== null && { decidedAt: r.decided_at }),
  // Decided before v12: only the human could.
  ...(r.status !== "pending" && { decidedBy: r.decided_by ?? "human" }),
});

const toRow = (a: Approval): Row => ({
  id: a.id,
  agent: a.agent,
  thread: a.thread,
  message_id: a.messageId,
  action: a.action,
  args_json: JSON.stringify(a.args),
  key: a.key,
  rule: a.rule,
  status: a.status,
  reason: a.reason ?? null,
  created_at: a.createdAt,
  decided_at: a.decidedAt ?? null,
  decided_by: a.decidedBy ?? null,
});

export class SqliteApprovalRepository implements ApprovalRepository {
  constructor(private readonly db: Database.Database) {}

  add(approval: Approval): void {
    this.db
      .prepare(
        `INSERT INTO approvals (id, agent, thread, message_id, action, args_json, key, rule,
                                status, reason, created_at, decided_at, decided_by)
         VALUES (@id, @agent, @thread, @message_id, @action, @args_json, @key, @rule,
                 @status, @reason, @created_at, @decided_at, @decided_by)`,
      )
      .run(toRow(approval));
  }

  save(approval: Approval): void {
    this.db
      .prepare(
        `UPDATE approvals SET agent = @agent, thread = @thread, message_id = @message_id,
           action = @action, args_json = @args_json, key = @key, rule = @rule,
           status = @status, reason = @reason, created_at = @created_at,
           decided_at = @decided_at, decided_by = @decided_by
         WHERE id = @id`,
      )
      .run(toRow(approval));
  }

  openOfThread(thread: string): Approval[] {
    return (
      this.db
        .prepare(
          `SELECT * FROM approvals WHERE thread = ? AND status IN ('pending', 'approved')
           ORDER BY created_at, rowid`,
        )
        .all(thread) as Row[]
    ).map(toApproval);
  }

  pendingFor(agent: AgentId, thread: string, key: string): Approval | null {
    return this.one(
      `SELECT * FROM approvals WHERE agent = ? AND key = ? AND thread = ?
         AND status = 'pending'`,
      agent,
      key,
      thread,
    );
  }

  // The old methods, until the callers and the test seeds are switched (E3).

  get(id: string): Approval | null {
    return this.one("SELECT * FROM approvals WHERE id = ?", id);
  }

  pending(): Approval[] {
    return (
      this.db
        .prepare(
          "SELECT * FROM approvals WHERE status = 'pending' ORDER BY created_at, rowid",
        )
        .all() as Row[]
    ).map(toApproval);
  }

  open(): Approval[] {
    return (
      this.db
        .prepare(
          "SELECT * FROM approvals WHERE status IN ('pending', 'approved') ORDER BY created_at, rowid",
        )
        .all() as Row[]
    ).map(toApproval);
  }

  rejectedByPerson(): Approval[] {
    // `Approval.dismiss` rejects too: a pending one as `cancel`, an approved one
    // with its reason.
    return (
      this.db
        .prepare(
          `SELECT * FROM approvals WHERE status = 'rejected'
             AND coalesce(decided_by, 'human') != 'cancel'
             AND coalesce(reason, '') NOT LIKE 'dismissed after approval: %'`,
        )
        .all() as Row[]
    ).map(toApproval);
  }

  grantFor(agent: AgentId, key: string): Approval | null {
    return this.one(
      `SELECT * FROM approvals WHERE agent = ? AND key = ? AND status = 'approved'
       ORDER BY decided_at LIMIT 1`,
      agent,
      key,
    );
  }

  private one(sql: string, ...params: unknown[]): Approval | null {
    const row = this.db.prepare(sql).get(...params) as Row | undefined;
    return row ? toApproval(row) : null;
  }
}
