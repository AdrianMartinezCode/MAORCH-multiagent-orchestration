import { ListPendingQuestionsQuery } from "../../../../core/question/queries/list-pending-questions/list-pending-questions.query.ts";
import type { CliCommand } from "../../../../features/adapter-types.ts";

/** Lists pending questions from agents, oldest first (ADR 0055). */
export const listPendingQuestionsCli: CliCommand = {
  name: "questions",
  usage:
    "questions                               list questions agents asked you",
  run(ctx) {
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
  },
};
