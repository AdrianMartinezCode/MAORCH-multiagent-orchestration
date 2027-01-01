import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GiveFeedbackCommand } from "../../../commands/give-feedback/give-feedback.command.ts";

export function giveFeedbackRoute(app: Hono, deps: FeatureDeps): void {
  app.post("/api/tasks/:id/feedback", async (c) => {
    const b = await c.req.json().catch(() => null);
    if (typeof b !== "object" || b === null || Array.isArray(b)) {
      return c.json(
        {
          error:
            'expected JSON { "rating": "good"|"mixed"|"bad", "categories"?: string[], "comment"?: string, "expected"?: string }',
        },
        400,
      );
    }
    const body = b as Record<string, unknown>;
    const out = await deps.features.feedback.giveFeedback.execute(
      new GiveFeedbackCommand("human", c.req.param("id"), {
        rating: body.rating,
        categories: body.categories,
        comment: body.comment,
        expected: body.expected,
      }),
    );
    return c.json(out, 201);
  });
}
