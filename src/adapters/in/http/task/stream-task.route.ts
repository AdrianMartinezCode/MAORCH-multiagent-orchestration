// One task's events as they happen.
import type { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { ReadTaskEventsPort } from "../../../../core/task/ports/in/read-task-events.port.ts";
import { ReadTaskEventsQuery } from "../../../../core/task/queries/read-task-events/read-task-events.query.ts";
import { HEARTBEAT_MS, pause } from "../sse.ts";

/**
 * SSE of one task's events from `Last-Event-ID` (or `?after=`), each with
 * `id: <seq>` so the browser resumes where it stopped. Ends once the task
 * is final and every event is sent.
 */
export function streamTaskRoute(
  app: Hono,
  readTaskEvents: ReadTaskEventsPort,
  pollMs: number,
): void {
  app.get("/api/tasks/:id/stream", (c) => {
    const id = c.req.param("id");
    const from = Number(
      c.req.header("last-event-id") ?? c.req.query("after") ?? 0,
    );
    const start = Number.isFinite(from) ? from : 0;
    const read = (afterSeq: number) =>
      readTaskEvents.execute(new ReadTaskEventsQuery(id, afterSeq));
    // An unknown task is refused before the stream opens.
    read(start);
    return streamSSE(c, async (stream) => {
      const closed = new Promise<void>((resolve) => stream.onAbort(resolve));
      let left = false;
      void closed.then(() => {
        left = true;
      });
      let cursor = start;
      let quiet = 0;
      while (!left) {
        const { events, ended } = read(cursor);
        for (const e of events) {
          await stream.writeSSE({
            id: String(e.seq),
            event: "task_event",
            data: JSON.stringify(e),
          });
          cursor = e.seq;
        }
        if (events.length === 0 && ended) break;
        quiet = events.length > 0 ? 0 : quiet + pollMs;
        if (quiet >= HEARTBEAT_MS) {
          await stream.write(": ping\n\n");
          quiet = 0;
        }
        await pause(pollMs, closed);
      }
    });
  });
}
