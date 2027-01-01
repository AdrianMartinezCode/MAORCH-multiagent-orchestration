import { DecideApprovalCommand } from "../../../../core/approval/commands/decide-approval/decide-approval.command.ts";
import { Approval } from "../../../../core/approval/domain/model/approval.ts";
import type { CliCommand } from "../../../../features/adapter-types.ts";
import { UsageError } from "../usage-error.ts";

/** Approves or rejects one request; the agent gets a message in its thread. */
export function decide(
  ctx: Parameters<CliCommand["run"]>[0],
  command: "approve" | "reject",
  rest: string[],
): void {
  const [id] = rest;
  if (!id || rest.length > 1) throw new UsageError(`${command} needs <id>`);
  const approve = command === "approve";
  // The global --reason option, as before the move (ADR 0134).
  const flag = ctx.flags.reason;
  const reason = typeof flag === "string" ? flag : undefined;
  const { approval } = ctx.approvals.decide.execute(
    new DecideApprovalCommand("human", id, approve, reason),
  );
  ctx.out(
    `${approve ? "approved" : "rejected"} ${approval.id}: ${approval.agent} ${Approval.summarize(approval)}`,
  );
}

export const approveCli: CliCommand = {
  name: "approve",
  usage:
    "approve <id>                            approve one; the agent is told to retry",
  run: (ctx, rest) => decide(ctx, "approve", rest),
};
