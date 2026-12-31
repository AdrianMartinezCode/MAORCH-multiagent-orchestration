// The body of `POST /api/questions/:id/confirm`.
import { z } from "zod";
import { ConfirmAnswerCommand } from "../../../../core/question/commands/confirm-answer/confirm-answer.command.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z.object({ proposedAt: z.string() });

export class ConfirmAnswerRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): ConfirmAnswerRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape('expected JSON { "proposedAt": string }');
    }
    return new ConfirmAnswerRequest(parsed.data);
  }

  toCommand(id: string): ConfirmAnswerCommand {
    return new ConfirmAnswerCommand(id, this.data.proposedAt);
  }
}
