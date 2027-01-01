// The body of `POST /api/tasks/:id/feedback`.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { Caller } from "../../../../../core/shared/caller.ts";
import { GiveFeedbackCommand } from "../../../commands/give-feedback/give-feedback.command.ts";

// The values are the use case's to check, after what it checks of the task.
const schema = z.object({
  rating: z.unknown().optional(),
  categories: z.unknown().optional(),
  comment: z.unknown().optional(),
  expected: z.unknown().optional(),
});

export class GiveFeedbackRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): GiveFeedbackRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape(
        'expected JSON { "rating": "good"|"mixed"|"bad", "categories"?: string[], "comment"?: string, "expected"?: string }',
      );
    }
    return new GiveFeedbackRequest(parsed.data);
  }

  toCommand(caller: Caller, taskId: string): GiveFeedbackCommand {
    const { rating, categories, comment, expected } = this.data;
    return new GiveFeedbackCommand(caller, taskId, {
      rating,
      categories,
      comment,
      expected,
    });
  }
}
