import { Approval } from "../../../../core/approval/domain/model/approval.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";

/** A pending approval as an outside session reads it. */
export type ApprovalResponse = {
  id: string;
  agent: Approval["agent"];
  action: Approval["action"];
  summary: string;
  args: Approval["args"];
  rule: Approval["rule"];
  task_id: string | null;
  created_at: string;
};

export const approvalResponse = (a: Approval): ApprovalResponse => ({
  id: a.id,
  agent: a.agent,
  action: a.action,
  summary: Approval.summarize(a),
  args: a.args,
  rule: a.rule,
  task_id: Task.idOf(a.thread),
  created_at: a.createdAt,
});
