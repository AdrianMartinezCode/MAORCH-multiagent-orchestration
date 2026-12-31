// An outside caller's session plumbing over HTTP (ADR 0070, 0118, 0124): its
// milestone stream, its notices and the subscriptions its Stop hook claims.
// The /api/tasks routes are the tasks feature's (ADR 0138).
import type { Hono } from "hono";
import type { AuthenticateExternalCallerPort } from "../../../../core/external-caller/ports/in/authenticate-external-caller.port.ts";
import type { ClaimSubscriptionsPort } from "../../../../core/subscription/ports/in/claim-subscriptions.port.ts";
import type { WaitForNoticesPort } from "../../../../core/subscription/ports/in/wait-for-notices.port.ts";
import type { GetLatestCursorPort } from "../../../../core/task/ports/in/get-latest-cursor.port.ts";
import type { ReadTaskFeedPort } from "../../../../core/task/ports/in/read-task-feed.port.ts";
import { TASK_POLL_MS } from "../sse.ts";
import { claimSubscriptionsRoute } from "./claim-subscriptions.route.ts";
import { streamMilestonesRoute } from "./stream-milestones.route.ts";
import { waitForNoticesRoute } from "./wait-for-notices.route.ts";

/** What these routes ask of what a session follows. */
export type SubscriptionRoutePorts = {
  waitForNotices: WaitForNoticesPort;
  claim: ClaimSubscriptionsPort;
};

export function subscriptionRoutes(
  app: Hono,
  deps: {
    authenticateExternalCaller: AuthenticateExternalCallerPort;
    subscriptions: SubscriptionRoutePorts;
    tasks: {
      readTaskFeed: ReadTaskFeedPort;
      getLatestCursor: GetLatestCursorPort;
    };
    pollMs?: number;
  },
): void {
  const { authenticateExternalCaller, subscriptions, tasks } = deps;
  const pollMs = deps.pollMs ?? TASK_POLL_MS;
  streamMilestonesRoute(app, { authenticateExternalCaller, tasks, pollMs });
  waitForNoticesRoute(app, {
    authenticateExternalCaller,
    waitForNotices: subscriptions.waitForNotices,
    pollMs,
  });
  claimSubscriptionsRoute(app, {
    authenticateExternalCaller,
    claim: subscriptions.claim,
  });
}
