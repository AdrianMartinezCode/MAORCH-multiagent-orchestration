// Feedback over HTTP (ADR 0126): the human rates a finished task from the
// page or a script, and reads all feedback with what was done about it.

import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { getFeedbackRoute } from "./get-feedback.route.ts";
import { giveFeedbackRoute } from "./give-feedback.route.ts";
import { listFeedbackRoute } from "./list-feedback.route.ts";
import { readReactionsRoute } from "./read-reactions.route.ts";

export function feedbackRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "features" | "authenticateExternalCaller">,
): void {
  listFeedbackRoute(app, deps);
  getFeedbackRoute(app, deps);
  readReactionsRoute(app, deps);
  giveFeedbackRoute(app, deps);
}
