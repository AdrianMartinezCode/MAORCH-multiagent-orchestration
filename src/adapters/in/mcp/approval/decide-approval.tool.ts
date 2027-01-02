import { z } from "zod";
import { DecideApprovalCommand } from "../../../../core/approval/commands/decide-approval/decide-approval.command.ts";
import { ApprovalsNotGrantedError } from "../../../../core/approval/domain/errors/approvals-not-granted.error.ts";
import type { ApprovalUseCases } from "../../../../core/engine/entity-use-cases.ts";
import type { Caller } from "../../../../core/shared/caller.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";
import { grantedApprovals } from "./list-approvals.tool.ts";

const error =
  "expected approval_id (string), approve (true or false), reason? (string)";

const schema = z.object({
  approval_id: z.string({ error }).describe("From list_approvals"),
  approve: z.boolean({ error }),
  reason: z
    .string({ error })
    .describe("Told to the agent on reject")
    .optional(),
});

export const decideApprovalTool = {
  name: "decide_approval",
  description:
    "Approve (one use) or reject a pending approval of list_approvals. Decide only what your human's request covers; leave anything else to them. Works only if the human granted this to you.",
  inputSchema: toolSchema(schema),
  offered: grantedApprovals,
  async call(
    deps: { approvals: Pick<ApprovalUseCases, "decide" | "checkGrant"> },
    caller: Caller,
    args: Record<string, unknown>,
  ) {
    // Asked before the arguments are read, so no grant is told first. The
    // use case asks again.
    if (!grantedApprovals(deps, caller)) {
      throw new ApprovalsNotGrantedError(caller);
    }
    const { approval_id, approve, reason } = parseArgs(schema, args);
    const { approval } = deps.approvals.decide.execute(
      new DecideApprovalCommand(caller, approval_id, approve, reason),
    );
    return { id: approval.id, status: approval.status };
  },
} satisfies ExternalTool;
