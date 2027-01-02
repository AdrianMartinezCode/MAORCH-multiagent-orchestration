// The body of `POST /api/workflow-runs/:id/cancel`, which may be left out.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import { CancelRunCommand } from "../../../commands/cancel-run/cancel-run.command.ts";

const schema = z.object({ reason: z.string().optional() });

export class CancelRunRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): CancelRunRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape('expected JSON { "reason"?: string }');
    }
    return new CancelRunRequest(parsed.data);
  }

  toCommand(id: string): CancelRunCommand {
    return new CancelRunCommand(
      id,
      "human",
      undefined,
      this.data.reason || "canceled by the human",
    );
  }
}
