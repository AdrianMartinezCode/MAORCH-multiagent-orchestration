// The body of `POST /api/approvals/:id`.
import { z } from "zod";
import { DecideApprovalCommand } from "../../../../core/approval/commands/decide-approval/decide-approval.command.ts";
import type { Caller } from "../../../../core/shared/caller.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z.object({
  approve: z.boolean(),
  reason: z.string().optional(),
});

export class DecideApprovalRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): DecideApprovalRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape(
        'expected JSON { "approve": boolean, "reason"?: string }',
      );
    }
    return new DecideApprovalRequest(parsed.data);
  }

  toCommand(caller: Caller, id: string): DecideApprovalCommand {
    const { approve, reason } = this.data;
    return new DecideApprovalCommand(caller, id, approve, reason);
  }
}
