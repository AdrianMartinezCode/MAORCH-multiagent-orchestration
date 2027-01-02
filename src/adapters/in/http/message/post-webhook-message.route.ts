import type { Context, Hono } from "hono";
import { PostWebhookMessageCommand } from "../../../../core/message/commands/post-webhook-message/post-webhook-message.command.ts";
import type { PostWebhookMessagePort } from "../../../../core/message/ports/in/post-webhook-message.port.ts";
import type { Webhook } from "../../../../core/schedule/domain/model/event-sources.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import { bearer } from "../auth.ts";

/** Webhook bodies above this many bytes are refused. */
export const MAX_HOOK_BYTES = 64 * 1024;

/**
 * `POST /hooks/:name` (ADR 0038): a local webhook. `Authorization: Bearer
 * <secret>` must match the source's secret; the body becomes an `event`
 * message from `source:<name>` in a new thread. An unknown source and a wrong
 * secret get the same 401, so names cannot be probed.
 */
export function postWebhookMessageRoute(
  app: Hono,
  deps: {
    postWebhookMessage: PostWebhookMessagePort;
    ids: Pick<IdGenerator, "sameToken">;
    webhooks: Map<string, Webhook>;
  },
): void {
  app.post("/hooks/:name", async (c) => {
    const hook = deps.webhooks.get(c.req.param("name"));
    if (!hook || !deps.ids.sameToken(bearer(c), hook.secret)) {
      return c.json({ error: "unknown source or bad secret" }, 401);
    }
    const declared = Number(c.req.header("content-length") ?? 0);
    if (declared > MAX_HOOK_BYTES) return tooLarge(c);
    const bytes = await c.req.arrayBuffer();
    if (bytes.byteLength > MAX_HOOK_BYTES) return tooLarge(c);
    const message = deps.postWebhookMessage.execute(
      new PostWebhookMessageCommand(
        hook.name,
        hook.to,
        new TextDecoder().decode(bytes),
      ),
    );
    return c.json({ id: message.id, thread: message.thread }, 202);
  });
}

const tooLarge = (c: Context) =>
  c.json({ error: `body over ${MAX_HOOK_BYTES} bytes` }, 413);
