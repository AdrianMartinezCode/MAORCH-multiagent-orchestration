// The body of `POST /api/evals/labels`: a person's verdict on a judged task.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { Caller } from "../../../../../core/shared/caller.ts";
import { RecordLabelCommand } from "../../../commands/record-label/record-label.command.ts";

const named = z.string().min(1);

// A verdict that is no text reads as none, which the label refuses.
const schema = z.object({
  task_id: named,
  rubric: named,
  verdict: z.string().catch(""),
});

export class RecordLabelRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  /** `body` is undefined when it was not JSON. */
  static parse(body: unknown): RecordLabelRequest {
    if (body === undefined) throw wrongShape("body must be JSON");
    // A body that is no plain object has none of the fields, an array too.
    const parsed = schema.safeParse({ ...(body as object) });
    // The first issue is the first missing field, in the schema's order.
    if (!parsed.success) {
      throw wrongShape(
        `${String(parsed.error.issues[0]?.path[0])} is required`,
      );
    }
    return new RecordLabelRequest(parsed.data);
  }

  toCommand(by: Caller): RecordLabelCommand {
    const { task_id, rubric, verdict } = this.data;
    return new RecordLabelCommand(task_id, rubric, verdict, by);
  }
}
