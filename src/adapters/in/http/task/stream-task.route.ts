// One task's events as they happen.
import type { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { Repositories } from "../../../../ports/store/store.ts";
import { HEARTBEAT_MS, pause } from "../sse.ts";

/**
 * SSE of one task's events from `Last-Event-ID` (or `?after=`), each with
 * `id: <seq>` so the browser resumes where it stopped. Ends once the task
 * is final and every event is sent.
 */
export function streamTaskRoute(
  app: Hono,
  tasks: Pick<Repositories["tasks"], "get" | "events">,
  pollMs: number,
): void {
  app.get("/api/tasks/:id/stream", (c) => {
    const id = c.req.param("id");
    if (!tasks.get(id)) return c.json({ error: `no task ${id}` }, 404);
    const from = Number(
      c.req.header("last-event-id") ?? c.req.query("after") ?? 0,
    );
    return streamSSE(c, async (stream) => {
      const closed = new Promise<void>((resolve) => stream.onAbort(resolve));
      let left = false;
      void closed.then(() => {
        left = true;
      });
      let cursor = Number.isFinite(from) ? from : 0;
      let quiet = 0;
      while (!left) {
        const events = tasks.events(id, cursor);
        for (const e of events) {
          await stream.writeSSE({
            id: String(e.seq),
            event: "task_event",
            data: JSON.stringify(e),
          });
          cursor = e.seq;
        }
        if (
          events.length === 0 &&
          Task.isFinal(tasks.get(id)?.state ?? "failed")
        ) {
          break;
        }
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
