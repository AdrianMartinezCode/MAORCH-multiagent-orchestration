// `POST /api/threads/:id/cancel`: stop a thread's flow, so queued messages never
// run and running turns stop (ADR 0058).
import type { Hono } from "hono";
import { CancelThreadCommand } from "../../../../core/engine/cancel-thread/cancel-thread.command.ts";
import type { CancelThreadPort } from "../../../../core/engine/cancel-thread/cancel-thread.port.ts";
import type { ReadThreadMessagesPort } from "../../../../core/message/ports/in/read-thread-messages.port.ts";
import { ReadThreadMessagesQuery } from "../../../../core/message/queries/read-thread-messages/read-thread-messages.query.ts";

export function cancelThreadRoute(
  app: Hono,
  deps: {
    readThreadMessages: ReadThreadMessagesPort;
    cancelThread: CancelThreadPort;
  },
): void {
  app.post("/api/threads/:id/cancel", (c) => {
    const id = c.req.param("id");
    // A thread with no messages is a 404: the read refuses it.
    deps.readThreadMessages.execute(new ReadThreadMessagesQuery(id));
    return c.json(deps.cancelThread.execute(new CancelThreadCommand(id)));
  });
}
