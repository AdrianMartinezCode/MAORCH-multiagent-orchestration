import type { Hono } from "hono";
import type { ListPendingQuestionsPort } from "../../../../core/question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../../core/question/queries/list-pending-questions/list-pending-questions.query.ts";

export function listPendingQuestionsRoute(
  app: Hono,
  listPending: ListPendingQuestionsPort,
): void {
  app.get("/api/questions", (c) =>
    c.json(listPending.execute(new ListPendingQuestionsQuery())),
  );
}
