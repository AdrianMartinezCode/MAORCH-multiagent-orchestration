import type Database from "better-sqlite3";
import type {
  Proposal,
  ProposalOutcome,
  ProposalStatus,
} from "../../../domain/model/proposal.ts";
import type { ProposalRepository } from "../../../ports/out/proposal.repository.ts";

type ProposalRow = {
  id: string;
  target: string;
  findings_json: string;
  change: string;
  evidence_json: string;
  status: ProposalStatus;
  task_id: string | null;
  before_run: string | null;
  after_run: string | null;
  outcome: string | null;
  created_at: string;
  updated_at: string;
};

const toProposal = (r: ProposalRow): Proposal => ({
  id: r.id,
  target: r.target,
  findings: JSON.parse(r.findings_json) as string[],
  change: r.change,
  evidence: JSON.parse(r.evidence_json) as string[],
  status: r.status,
  taskId: r.task_id,
  beforeRun: r.before_run,
  afterRun: r.after_run,
  outcome: r.outcome,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export class SqliteProposalRepository implements ProposalRepository {
  constructor(private readonly db: Database.Database) {}

  add(p: Proposal): void {
    this.db
      .prepare(
        `INSERT INTO eval_proposals (id, target, findings_json, change, evidence_json,
                                     status, task_id, before_run, after_run, outcome,
                                     created_at, updated_at)
         VALUES (@id, @target, @findings, @change, @evidence, @status, @taskId,
                 @beforeRun, @afterRun, @outcome, @createdAt, @updatedAt)`,
      )
      .run({
        ...p,
        findings: JSON.stringify(p.findings),
        evidence: JSON.stringify(p.evidence),
      });
  }

  get(id: string): Proposal | null {
    const r = this.db
      .prepare("SELECT * FROM eval_proposals WHERE id = ?")
      .get(id) as ProposalRow | undefined;
    return r ? toProposal(r) : null;
  }

  setOutcome(id: string, o: ProposalOutcome): void {
    this.db
      .prepare(
        `UPDATE eval_proposals
         SET status = @status, after_run = @afterRun, outcome = @outcome,
             updated_at = @updatedAt
         WHERE id = @id`,
      )
      .run({ id, ...o });
  }

  list(filter: { target?: string; status?: ProposalStatus } = {}): Proposal[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM eval_proposals
         WHERE (@target IS NULL OR target = @target)
           AND (@status IS NULL OR status = @status)
         ORDER BY created_at DESC, rowid DESC`,
      )
      .all({
        target: filter.target ?? null,
        status: filter.status ?? null,
      }) as ProposalRow[];
    return rows.map(toProposal);
  }
}
