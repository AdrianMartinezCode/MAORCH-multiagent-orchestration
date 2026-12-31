// The body of `POST /api/tasks/:id/reply`.
import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import { ReplyTaskCommand } from "../../../../core/task/commands/reply-task/reply-task.command.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z.object({
  message: z.string().refine((m) => m.trim() !== ""),
  // Not `int()`: that refuses an integer beyond the safe range.
  asked: z.number().refine(Number.isInteger).optional(),
});

export class ReplyTaskRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): ReplyTaskRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      // A wrong message is told first, whatever `asked` is.
      throw wrongShape(
        parsed.error.issues.every((i) => i.path[0] === "asked")
          ? "asked must be an integer"
          : 'expected JSON { "message": string }',
      );
    }
    return new ReplyTaskRequest(parsed.data);
  }

  toCommand(caller: Caller, taskId: string): ReplyTaskCommand {
    const { message, asked } = this.data;
    return new ReplyTaskCommand(caller, taskId, message, "http", asked);
  }
}
