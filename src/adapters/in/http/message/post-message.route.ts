// The human sends an agent or a team a message from the page.
import type { Hono } from "hono";
import type { PostHumanMessagePort } from "../../../../core/message/ports/in/post-human-message.port.ts";
import { PostMessageRequest } from "./post-message.request.ts";

export function postMessageRoute(
  app: Hono,
  postHumanMessage: PostHumanMessagePort,
): void {
  app.post("/api/messages", async (c) => {
    // A body that is no JSON is one of the wrong shape.
    const body: unknown = await c.req.json().catch(() => null);
    const command = PostMessageRequest.parse(body).toCommand();
    const message = postHumanMessage.execute(command);
    return c.json({ id: message.id, thread: message.thread }, 201);
  });
}
