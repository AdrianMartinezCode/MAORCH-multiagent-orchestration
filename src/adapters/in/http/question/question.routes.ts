// Questions over HTTP (ADR 0055): the page lists and answers them as the human.
import type { Hono } from "hono";
import type { AnswerQuestionPort } from "../../../../core/question/ports/in/answer-question.port.ts";
import type { ConfirmAnswerPort } from "../../../../core/question/ports/in/confirm-answer.port.ts";
import type { ListPendingQuestionsPort } from "../../../../core/question/ports/in/list-pending-questions.port.ts";
import { answerQuestionRoute } from "./answer-question.route.ts";
import { confirmAnswerRoute } from "./confirm-answer.route.ts";
import { listPendingQuestionsRoute } from "./list-pending-questions.route.ts";

export function questionRoutes(
  app: Hono,
  deps: {
    tasks: {
      listPendingQuestions: ListPendingQuestionsPort;
      answerQuestion: AnswerQuestionPort;
      confirmAnswer: ConfirmAnswerPort;
    };
  },
): void {
  listPendingQuestionsRoute(app, deps.tasks.listPendingQuestions);
  answerQuestionRoute(app, deps.tasks.answerQuestion);
  confirmAnswerRoute(app, deps.tasks.confirmAnswer);
}
