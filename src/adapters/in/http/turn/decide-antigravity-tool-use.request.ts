// The body of `POST /gate/antigravity`: agy's PreToolUse hook input. Nothing is
// refused here: a field of the wrong type reads as empty, and the call is denied.

import { z } from "zod";
import { isRecord } from "../../../../core/shared/is-record.ts";

const toolCall = z.object({
  name: z.string().catch(""),
  id: z.string().catch(""),
  // As sent: the args are audited, and may be anything.
  args: z.unknown().optional(),
});
const noCall = { name: "", id: "", args: undefined };

const schema = z
  .object({ toolCall: toolCall.catch(noCall), cwd: z.unknown().optional() })
  .catch({ toolCall: noCall, cwd: undefined });

export class DecideAntigravityToolUseRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): DecideAntigravityToolUseRequest {
    return new DecideAntigravityToolUseRequest(schema.parse(body));
  }

  /** The tool as agy names it; empty when unknown. */
  get tool(): string {
    return this.data.toolCall.name;
  }

  /** The tool call's id; empty when unknown. */
  get id(): string {
    return this.data.toolCall.id;
  }

  /** The tool's arguments, when they are an object. */
  get args(): Record<string, unknown> | undefined {
    const { args } = this.data.toolCall;
    return isRecord(args) ? args : undefined;
  }

  get cwd(): unknown {
    return this.data.cwd;
  }
}
