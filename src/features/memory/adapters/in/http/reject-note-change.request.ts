// The body of `POST /api/memory/changes/:id/reject`.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import { RejectNoteChangeCommand } from "../../../commands/reject-note-change/reject-note-change.command.ts";

const schema = z.preprocess(
  // No body, one that is no JSON, or one that is no object has no reason.
  (body) =>
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? body
      : {},
  z.object({ reason: z.string().optional() }),
);

export class RejectNoteChangeRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): RejectNoteChangeRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape('expected JSON { "reason"?: string }');
    }
    return new RejectNoteChangeRequest(parsed.data);
  }

  toCommand(id: string): RejectNoteChangeCommand {
    return new RejectNoteChangeCommand(id, this.data.reason);
  }
}
