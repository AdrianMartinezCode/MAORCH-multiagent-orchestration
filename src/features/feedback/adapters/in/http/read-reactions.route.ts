import type { Hono } from "hono";
import { externalCaller } from "../../../../../adapters/in/http/auth.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ReactionsRequest } from "./reactions.request.ts";

export function readReactionsRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features" | "authenticateExternalCaller">,
): void {
  /**
   * `POST /external/reactions` `{ session, tasks, messages: [{ uuid, at, prevAt?,
   * text }] }`: the Stop hook hands over what the human wrote after a task
   * ended (ADR 0172). It answers 202 at once; the messages are read in the
   * background, and a failure is a line on stderr, never an answer.
   */
  app.post("/external/reactions", async (c) => {
    const external = externalCaller(c, deps.authenticateExternalCaller);
    if (!external) return c.json({ error: "missing or bad token" }, 401);
    const body = await c.req.json().catch(() => null);
    const command = ReactionsRequest.parse(body).toCommand(
      `external:${external.name}`,
    );
    const { readReactions } = deps.features.feedback;
    if (!readReactions) {
      process.stderr.write(
        "feedback: reaction_error: no reader on this server\n",
      );
    } else {
      void readReactions.execute(command);
    }
    return c.json({ accepted: command.messages.length }, 202);
  });
}
