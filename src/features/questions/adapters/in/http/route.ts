import type { Hono } from "hono";
import { AnswerQuestionCommand } from "../../../../../core/question/commands/answer-question/answer-question.command.ts";
import { ConfirmAnswerCommand } from "../../../../../core/question/commands/confirm-answer/confirm-answer.command.ts";
import type { AnswerQuestionPort } from "../../../../../core/question/ports/in/answer-question.port.ts";
import type { ConfirmAnswerPort } from "../../../../../core/question/ports/in/confirm-answer.port.ts";
import type { ListPendingQuestionsPort } from "../../../../../core/question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../../../core/question/queries/list-pending-questions/list-pending-questions.query.ts";

const strings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === "string");

/**
 * `GET /api/questions` lists pending questions; `POST /api/questions/:id`
 * with `{ choices?, text? }` answers one (ADR 0055). A refusal is answered by
 * the app's error mapper.
 */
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
  app.get("/api/questions", (c) =>
    c.json(
      deps.tasks.listPendingQuestions.execute(new ListPendingQuestionsQuery()),
    ),
  );

  app.post("/api/questions/:id", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const { choices, text } = body ?? {};
    if (
      !body ||
      (choices !== undefined && !strings(choices)) ||
      (text !== undefined && typeof text !== "string")
    ) {
      return c.json(
        { error: 'expected JSON { "choices"?: string[], "text"?: string }' },
        400,
      );
    }
    const { question } = deps.tasks.answerQuestion.execute(
      new AnswerQuestionCommand(c.req.param("id"), {
        ...(choices !== undefined && { choices }),
        ...(text !== undefined && { text }),
      }),
    );
    return c.json(question);
  });

  // The human's click on a relayed answer (ADR 0144). Page token only, like
  // every /api route: an outside session's token is refused before this runs.
  app.post("/api/questions/:id/confirm", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      proposedAt?: unknown;
    } | null;
    if (typeof body?.proposedAt !== "string") {
      return c.json({ error: 'expected JSON { "proposedAt": string }' }, 400);
    }
    const { question } = deps.tasks.confirmAnswer.execute(
      new ConfirmAnswerCommand(c.req.param("id"), body.proposedAt),
    );
    return c.json(question);
  });
}
