import type { Hono } from "hono";
import { externalCaller } from "../../../../../adapters/in/http/auth.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ReadReactionsCommand } from "../../../commands/read-reactions/read-reactions.command.ts";
import { parseReactionsBody } from "./reactions.request.ts";

export function readReactionsRoute(app: Hono, deps: FeatureDeps): void {
  /**
   * `POST /external/reactions` `{ session, tasks, messages: [{ uuid, at, prevAt?,
   * text }] }`: the Stop hook hands over what the human wrote after a task
   * ended (ADR 0172). It answers 202 at once; the messages are read in the
   * background, and a failure is a line on stderr, never an answer.
   */
  app.post("/external/reactions", async (c) => {
    const external = externalCaller(c, deps.authenticateExternalCaller);
    if (!external) return c.json({ error: "missing or bad token" }, 401);
    const body = parseReactionsBody(await c.req.json().catch(() => null));
    if (typeof body === "string") return c.json({ error: body }, 400);
    const { readReactions } = deps.features.feedback;
    if (!readReactions) {
      process.stderr.write(
        "feedback: reaction_error: no reader on this server\n",
      );
    } else {
      void readReactions.execute(
        new ReadReactionsCommand(
          `external:${external.name}`,
          body.session,
          body.tasks,
          body.messages,
        ),
      );
    }
    return c.json({ accepted: body.messages.length }, 202);
  });
}
