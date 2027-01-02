import { AnswerQuestionCommand } from "../../../../core/question/commands/answer-question/answer-question.command.ts";
import type { CliCommand } from "../../../../features/adapter-types.ts";
import { UsageError } from "../usage-error.ts";

/** Answers one question: an exact option is chosen, other text is free text. */
export const answerQuestionCli: CliCommand = {
  name: "answer",
  usage:
    'answer <id> "<text>"                    answer one (an exact option, or free text)',
  run(ctx, rest) {
    const [id, text] = rest;
    if (!id || text === undefined || rest.length > 2) {
      throw new UsageError('answer needs <id> "<text>"');
    }
    const { question } = ctx.tasks.answerQuestion.execute(
      new AnswerQuestionCommand(id, text),
    );
    ctx.out(
      question.quiet
        ? `answered ${question.id}: "${question.answer}" (no message to ${question.agent})`
        : `answered ${question.id}: ${question.agent} gets "${question.answer}"`,
    );
  },
};
