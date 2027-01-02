import type { Hono } from "hono";
import type { AuthenticateExternalCallerPort } from "../../../../core/external-caller/ports/in/authenticate-external-caller.port.ts";
import type { ClaimSubscriptionsPort } from "../../../../core/subscription/ports/in/claim-subscriptions.port.ts";
import { externalCaller } from "../auth.ts";
import { ClaimSubscriptionsRequest } from "./claim-subscriptions.request.ts";

/**
 * `POST /external/subscriptions` `{ session, subscribe: [{ target, level? }],
 * unsubscribe: [target] }`: the Stop hook hands over what the session's
 * transcript shows it created or followed through a bridge that sent no
 * session id (ADR 0124).
 */
export function claimSubscriptionsRoute(
  app: Hono,
  deps: {
    authenticateExternalCaller: AuthenticateExternalCallerPort;
    claim: ClaimSubscriptionsPort;
  },
): void {
  app.post("/external/subscriptions", async (c) => {
    const external = externalCaller(c, deps.authenticateExternalCaller);
    if (!external) return c.json({ error: "missing or bad token" }, 401);
    const body = await c.req.json().catch(() => null);
    const request = ClaimSubscriptionsRequest.parse(body);
    return c.json(
      deps.claim.execute(request.toCommand(`external:${external.name}`)),
    );
  });
}
