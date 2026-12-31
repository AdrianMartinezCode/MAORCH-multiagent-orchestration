// The body of `POST /api/questions/:id`.
import { z } from "zod";
import { AnswerQuestionCommand } from "../../../../core/question/commands/answer-question/answer-question.command.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z.object({
  choices: z.array(z.string()).optional(),
  text: z.string().optional(),
});

export class AnswerQuestionRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): AnswerQuestionRequest {
    // A body that is not an object names neither field: the use case refuses
    // it, after looking the question up.
    const bare = body && (typeof body !== "object" || Array.isArray(body));
    const parsed = schema.safeParse(bare ? {} : body);
    if (!parsed.success) {
      throw wrongShape(
        'expected JSON { "choices"?: string[], "text"?: string }',
      );
    }
    return new AnswerQuestionRequest(parsed.data);
  }

  toCommand(id: string): AnswerQuestionCommand {
    const { choices, text } = this.data;
    return new AnswerQuestionCommand(id, {
      ...(choices !== undefined && { choices }),
      ...(text !== undefined && { text }),
    });
  }
}
