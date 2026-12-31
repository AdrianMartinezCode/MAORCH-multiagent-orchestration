import type { Hono } from "hono";
import type { AuthenticateExternalCallerPort } from "../../../../core/external-caller/ports/in/authenticate-external-caller.port.ts";
import { WaitForNoticesCommand } from "../../../../core/subscription/commands/wait-for-notices/wait-for-notices.command.ts";
import { isSessionId } from "../../../../core/subscription/domain/model/subscription.ts";
import type { WaitForNoticesPort } from "../../../../core/subscription/ports/in/wait-for-notices.port.ts";
import { externalCaller } from "../auth.ts";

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
    const session = c.req.query("session") ?? "";
    if (session && !isSessionId(session)) {
      return c.json({ error: "bad session" }, 400);
    }
    const wait = Number(c.req.query("wait") ?? 0);
    if (!Number.isFinite(wait) || wait < 0) {
      return c.json({ error: "wait must be a number >= 0" }, 400);
    }
    const result = await deps.waitForNotices.execute(
      new WaitForNoticesCommand(
        { caller: `external:${external.name}`, session },
        wait,
        Math.max(deps.pollMs, 250),
        c.req.raw.signal,
      ),
    );
    return c.json(result);
  });
}
