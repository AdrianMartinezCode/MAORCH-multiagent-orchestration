import Database from "better-sqlite3";
import type {
  PlanApproval,
  PlanRevision,
  StepStatus,
} from "../../src/features/plans/domain/model/plan.ts";

/** A plan as an adaptive run left it: every version, and the steps marked by hand. */
export type OldPlan = {
  taskId: string;
  workflow: string;
  approval: PlanApproval;
  approvedVersion?: number;
  approvalBy?: string;
  revisions: Omit<PlanRevision, "version" | "createdAt">[];
  marks?: Record<string, StepStatus>;
};

/**
 * Writes an old plan into the database file at `path`. No code of the server
 * stores plans any more (ADR 0221); the rows are those older databases hold.
 */
export function storeOldPlan(path: string, plan: OldPlan): void {
  const db = new Database(path);
  const at = new Date().toISOString();
  const last = plan.revisions.at(-1)?.by ?? "lead";
  db.prepare("INSERT INTO plans VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)").run(
    plan.taskId,
    plan.workflow,
    plan.revisions.length,
    plan.approval,
    plan.approvedVersion ?? null,
    plan.approvalBy ?? null,
    at,
    at,
  );
  const revision = db.prepare(
    "INSERT INTO plan_revisions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  for (const [i, r] of plan.revisions.entries()) {
    revision.run(
      plan.taskId,
      i + 1,
      r.size,
      r.rationale,
      JSON.stringify(r.risks),
      JSON.stringify(r.steps),
      r.reason ?? null,
      r.by,
      at,
    );
  }
  const mark = db.prepare(
    "INSERT INTO plan_steps VALUES (?, ?, ?, NULL, ?, ?)",
  );
  for (const [step, status] of Object.entries(plan.marks ?? {})) {
    mark.run(plan.taskId, step, status, last, at);
  }
  db.close();
}
