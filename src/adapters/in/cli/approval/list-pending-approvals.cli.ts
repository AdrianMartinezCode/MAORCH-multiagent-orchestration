import { PendingApprovalNotFoundError } from "../../../../core/approval/domain/errors/pending-approval-not-found.error.ts";
import { Approval } from "../../../../core/approval/domain/model/approval.ts";
import { ListPendingApprovalsQuery } from "../../../../core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { CliCommand } from "../../../../features/adapter-types.ts";
import { UsageError } from "../usage-error.ts";

const row = (a: Approval): string =>
  `${a.id}  ${a.agent}  ${Approval.summarize(a)}  (${a.rule}, thread ${a.thread})`;

const isLines = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((line) => typeof line === "string");

/** Every argument whole, nothing cut: a list of texts is one line each. */
function inFull({ args }: Approval): string[] {
  return Object.entries(args).flatMap(([name, value]) => {
    const text = isLines(value)
      ? value.join("\n")
      : typeof value === "string"
        ? value
        : JSON.stringify(value, null, 2);
    return [`${name}:`, ...text.split("\n").map((line) => `  ${line}`)];
  });
}

/** Lists pending approvals, oldest first (ADR 0037), or shows one whole. */
export const listPendingApprovalsCli: CliCommand = {
  name: "approvals",
  usage:
    "approvals [<id>]                        list actions waiting for your approval, or show one whole",
  run(ctx, rest) {
    const [id, extra] = rest;
    if (extra !== undefined) throw new UsageError("approvals [<id>]");
    const pending = ctx.approvals.listPending.execute(
      new ListPendingApprovalsQuery(),
    );
    if (id !== undefined) {
      const one = pending.find((a) => a.id === id);
      if (!one) throw new PendingApprovalNotFoundError(id);
      for (const line of [row(one), ...inFull(one)]) ctx.out(line);
      return;
    }
    if (pending.length === 0) ctx.out("no pending approvals");
    for (const a of pending) {
      ctx.out(row(a));
      // What is shown in part says where the whole of it is.
      if (a.args.texts !== undefined) {
        ctx.out(`    read it whole before you decide: approvals ${a.id}`);
      }
    }
  },
};
