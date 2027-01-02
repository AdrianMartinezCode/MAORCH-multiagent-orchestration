// Stored plans of adaptive workflow runs (ADR 0120): one plan per run task,
// every revision kept with its reason, the approval state, and the explicit
// status of each step. Only read: runs of shapes took their place (ADR 0221).
import type Database from "better-sqlite3";
import { allOf } from "../../../../../adapters/out/sqlite/rows.ts";
import type {
  PlanApproval,
  PlanRevision,
  PlanStep,
  StepMark,
  StepStatus,
  StoredPlan,
} from "../../../domain/model/plan.ts";
import type { PlanRepository } from "../../../ports/out/plan.repository.ts";

export const PLAN_APPROVALS = allOf<PlanApproval>()([
  "pending",
  "approved",
  "rejected",
  "not-required",
]);

type PlanRow = {
  task_id: string;
  workflow: string;
  version: number;
  approval: PlanApproval;
  approved_version: number | null;
  approval_by: string | null;
  approval_note: string | null;
  created_at: string;
  updated_at: string;
};

type RevisionRow = {
  version: number;
  size: string;
  rationale: string;
  risks_json: string;
  steps_json: string;
  reason: string | null;
  by_agent: string;
  created_at: string;
};

type MarkRow = {
  step_id: string;
  status: StepStatus;
  note: string | null;
  by_agent: string;
  updated_at: string;
};

export class SqlitePlanRepository implements PlanRepository {
  constructor(private readonly db: Database.Database) {}

  get(taskId: string): StoredPlan | null {
    const row = this.db
      .prepare("SELECT * FROM plans WHERE task_id = ?")
      .get(taskId) as PlanRow | undefined;
    return row ? this.toPlan(row) : null;
  }

  private toPlan(row: PlanRow): StoredPlan {
    const revisions = (
      this.db
        .prepare(
          "SELECT * FROM plan_revisions WHERE task_id = ? ORDER BY version",
        )
        .all(row.task_id) as RevisionRow[]
    ).map(
      (r): PlanRevision => ({
        version: r.version,
        size: r.size,
        rationale: r.rationale,
        risks: JSON.parse(r.risks_json) as string[],
        steps: JSON.parse(r.steps_json) as PlanStep[],
        ...(r.reason !== null && { reason: r.reason }),
        by: r.by_agent,
        createdAt: r.created_at,
      }),
    );
    const marks: Record<string, StepMark> = {};
    for (const m of this.db
      .prepare("SELECT * FROM plan_steps WHERE task_id = ?")
      .all(row.task_id) as MarkRow[]) {
      marks[m.step_id] = {
        status: m.status,
        ...(m.note !== null && { note: m.note }),
        by: m.by_agent,
        at: m.updated_at,
      };
    }
    return {
      taskId: row.task_id,
      workflow: row.workflow,
      version: row.version,
      approval: row.approval,
      ...(row.approved_version !== null && {
        approvedVersion: row.approved_version,
      }),
      ...(row.approval_by !== null && { approvalBy: row.approval_by }),
      ...(row.approval_note !== null && { approvalNote: row.approval_note }),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      revisions,
      marks,
    };
  }
}
