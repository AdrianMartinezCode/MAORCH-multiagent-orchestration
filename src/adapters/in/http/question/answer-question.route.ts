import type { Hono } from "hono";
import type { AnswerQuestionPort } from "../../../../core/question/ports/in/answer-question.port.ts";
import { AnswerQuestionRequest } from "./answer-question.request.ts";

export function answerQuestionRoute(
  app: Hono,
  answerQuestion: AnswerQuestionPort,
): void {
  app.post("/api/questions/:id", async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const command = AnswerQuestionRequest.parse(body).toCommand(
      c.req.param("id"),
    );
    return c.json(answerQuestion.execute(command).question);
  });
}
