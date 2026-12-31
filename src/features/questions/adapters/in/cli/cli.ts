import {
  type CommandContext,
  UsageError,
} from "../../../../../adapters/in/cli/commands.ts";
import { AnswerQuestionCommand } from "../../../../../core/question/commands/answer-question/answer-question.command.ts";
import { ListPendingQuestionsQuery } from "../../../../../core/question/queries/list-pending-questions/list-pending-questions.query.ts";
import type { CliCommand } from "../../../../adapter-types.ts";

/** `pnpm cli questions` and `pnpm cli answer <id> "<text>"` (ADR 0055). */
export const QUESTIONS_CLI: CliCommand[] = [
  {
    name: "questions",
    usage:
      "questions                               list questions agents asked you",
    run: (ctx) => questions(ctx),
  },
  {
    name: "answer",
    usage:
      'answer <id> "<text>"                    answer one (an exact option, or free text)',
    run(ctx, rest) {
      const [id, text] = rest;
      if (!id || text === undefined || rest.length > 2) {
        throw new UsageError('answer needs <id> "<text>"');
      }
      answer(ctx, id, text);
    },
  },
];

/** Lists pending questions from agents, oldest first (ADR 0055). */
export function questions(ctx: CommandContext): void {
  const pending = ctx.tasks.listPendingQuestions.execute(
    new ListPendingQuestionsQuery(),
  );
  if (pending.length === 0) ctx.out("no pending questions");
  for (const q of pending) {
    const options = q.options.length
      ? `  [${q.options.join(" | ")}]${q.multiple ? " (several)" : ""}`
      : "";
    ctx.out(
      `${q.id}  ${q.agent}  ${q.question}${options}  (thread ${q.thread})`,
    );
  }
}

/** Answers one question: an exact option is chosen, other text is free text. */
export function answer(ctx: CommandContext, id: string, text: string): void {
  const { question } = ctx.tasks.answerQuestion.execute(
    new AnswerQuestionCommand(id, text),
  );
  ctx.out(
    `answered ${question.id}: ${question.agent} gets "${question.answer}"`,
  );
}
