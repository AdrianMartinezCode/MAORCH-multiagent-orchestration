import type { Hono } from "hono";
import { stream as textStream } from "hono/streaming";
import type { AuthenticateExternalCallerPort } from "../../../../core/external-caller/ports/in/authenticate-external-caller.port.ts";
import type { GetLatestCursorPort } from "../../../../core/task/ports/in/get-latest-cursor.port.ts";
import type { ReadTaskFeedPort } from "../../../../core/task/ports/in/read-task-feed.port.ts";
import { GetLatestCursorQuery } from "../../../../core/task/queries/get-latest-cursor/get-latest-cursor.query.ts";
import { ReadTaskFeedQuery } from "../../../../core/task/queries/read-task-feed/read-task-feed.query.ts";
import { externalCaller } from "../auth.ts";
import { pause } from "../sse.ts";

/**
 * `GET /external/stream`: an outside caller's milestones as plain text, one
 * line each, from now on (ADR 0070). A Claude Code plugin monitor runs
 * `curl -N` on it; each line reaches the session as a notification.
 */
export function streamMilestonesRoute(
  app: Hono,
  deps: {
    authenticateExternalCaller: AuthenticateExternalCallerPort;
    tasks: {
      readTaskFeed: ReadTaskFeedPort;
      getLatestCursor: GetLatestCursorPort;
    };
    pollMs: number;
  },
): void {
  app.get("/external/stream", (c) => {
    const external = externalCaller(c, deps.authenticateExternalCaller);
    if (!external) return c.json({ error: "missing or bad token" }, 401);
    const caller = `external:${external.name}` as const;
    c.header("content-type", "text/plain; charset=utf-8");
    c.header("cache-control", "no-cache");
    return textStream(c, async (stream) => {
      const closed = new Promise<void>((resolve) => stream.onAbort(resolve));
      let left = false;
      void closed.then(() => {
        left = true;
      });
      let cursor = deps.tasks.getLatestCursor.execute(
        new GetLatestCursorQuery(),
      );
      while (!left) {
        const feed = deps.tasks.readTaskFeed.execute(
          new ReadTaskFeedQuery(caller, cursor),
        );
        cursor = feed.cursor;
        for (const line of feed.lines) await stream.write(`${line}\n`);
        await pause(deps.pollMs, closed);
      }
    });
  });
}
