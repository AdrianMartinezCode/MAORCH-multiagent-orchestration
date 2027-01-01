import { allOf } from "./all-of.ts";

/** Tables the database tab may read (ADR 0046). Nothing else, and no writes. */
export type DbTable =
  | "messages"
  | "turns"
  | "turn_steps"
  | "audit"
  | "sessions"
  | "approvals"
  | "schedules"
  | "tasks"
  | "task_events"
  | "plans"
  | "plan_revisions"
  | "plan_steps"
  | "feedback"
  | "eval_runs"
  | "eval_results"
  | "eval_labels"
  | "eval_findings"
  | "eval_proposals";

export const DB_TABLES = allOf<DbTable>()([
  "messages",
  "turns",
  "turn_steps",
  "audit",
  "sessions",
  "approvals",
  "schedules",
  "tasks",
  "task_events",
  "plans",
  "plan_revisions",
  "plan_steps",
  "feedback",
  "eval_runs",
  "eval_results",
  "eval_labels",
  "eval_findings",
  "eval_proposals",
]);

export const isDbTable = (name: string): name is DbTable =>
  (DB_TABLES as readonly string[]).includes(name);
