import type { Hono } from "hono";
import type { AuthenticateExternalCallerPort } from "../../../../core/external-caller/ports/in/authenticate-external-caller.port.ts";
import type { WaitForNoticesPort } from "../../../../core/subscription/ports/in/wait-for-notices.port.ts";
import { externalCaller } from "../auth.ts";
import { WaitForNoticesRequest } from "./wait-for-notices.request.ts";

/**
 * `GET /external/notices?session=<id>&wait=<s>`: waits for a notice that
 * wakes the session, then hands over and marks told every pending one
 * (ADR 0118). `pnpm cli wait-notices` calls it from a Stop hook.
 */
export function waitForNoticesRoute(
  app: Hono,
  deps: {
    authenticateExternalCaller: AuthenticateExternalCallerPort;
    waitForNotices: WaitForNoticesPort;
    pollMs: number;
  },
): void {
  app.get("/external/notices", async (c) => {
    const external = externalCaller(c, deps.authenticateExternalCaller);
    if (!external) return c.json({ error: "missing or bad token" }, 401);
    const request = WaitForNoticesRequest.parse(
      c.req.query("session"),
      c.req.query("wait"),
    );
    const result = await deps.waitForNotices.execute(
      request.toCommand(
        `external:${external.name}`,
        Math.max(deps.pollMs, 250),
        c.req.raw.signal,
      ),
    );
    return c.json(result);
  });
}
