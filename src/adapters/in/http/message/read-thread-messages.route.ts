// `GET /api/threads/:id/messages?a=&b=` (ADR 0043).
import type { Hono } from "hono";
import type { ReadConversationPort } from "../../../../core/message/ports/in/read-conversation.port.ts";
import type { ReadThreadMessagesPort } from "../../../../core/message/ports/in/read-thread-messages.port.ts";
import { ReadConversationQuery } from "../../../../core/message/queries/read-conversation/read-conversation.query.ts";
import { ReadThreadMessagesQuery } from "../../../../core/message/queries/read-thread-messages/read-thread-messages.query.ts";

export function readThreadMessagesRoute(
  app: Hono,
  deps: {
    readThreadMessages: ReadThreadMessagesPort;
    readConversation: ReadConversationPort;
  },
): void {
  app.get("/api/threads/:id/messages", (c) => {
    const id = c.req.param("id");
    const a = c.req.query("a");
    const b = c.req.query("b");
    if (a !== undefined && b !== undefined) {
      return c.json(
        deps.readConversation.execute(new ReadConversationQuery(id, a, b)),
      );
    }
    const messages = deps.readThreadMessages.execute(
      new ReadThreadMessagesQuery(id),
    );
    // After the read: an unknown thread is a 404 even with half a pair.
    if (a !== undefined || b !== undefined) {
      return c.json({ error: "give both a and b, or neither" }, 400);
    }
    return c.json(messages);
  });
}
