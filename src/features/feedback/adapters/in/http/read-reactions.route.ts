import type { Hono } from "hono";
import { externalCaller } from "../../../../../adapters/in/http/auth.ts";
import { isSessionId } from "../../../../../core/subscription/domain/model/subscription.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ReadReactionsCommand } from "../../../commands/read-reactions/read-reactions.command.ts";
import type { ReactionMessage } from "../../../domain/model/reaction-candidates.ts";

/** Most messages one POST may carry, and the longest one. */
export const MAX_MESSAGES = 5;
export const MESSAGE_MAX = 1000;
/** Most task ids one POST may list. */
const MAX_TASKS = 50;

export type ReactionsBody = {
  /** The Claude Code session the messages come from. */
  session: string;
  /** Tasks the session created, as the hook found them, newest last. */
  tasks: string[];
  messages: ReactionMessage[];
};

const isTime = (v: unknown): v is string =>
  typeof v === "string" && Number.isFinite(Date.parse(v));

/** The body as typed values, or what is wrong with it in one sentence. */
export function parseReactionsBody(raw: unknown): ReactionsBody | string {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return "expected a JSON object { session, tasks, messages }";
  }
  const { session, tasks, messages } = raw as Record<string, unknown>;
  if (typeof session !== "string" || !isSessionId(session)) {
    return "'session' is not a session id";
  }
  if (
    !Array.isArray(tasks) ||
    tasks.length > MAX_TASKS ||
    !tasks.every((t) => typeof t === "string" && t !== "")
  ) {
    return `'tasks' must be a list of at most ${MAX_TASKS} task ids`;
  }
  if (
    !Array.isArray(messages) ||
    messages.length < 1 ||
    messages.length > MAX_MESSAGES
  ) {
    return `'messages' must hold 1 to ${MAX_MESSAGES} messages`;
  }
  const out: ReactionMessage[] = [];
  for (const m of messages) {
    const o = (typeof m === "object" && m !== null ? m : {}) as Record<
      string,
      unknown
    >;
    if (typeof o.uuid !== "string" || o.uuid === "" || o.uuid.length > 200) {
      return "each message needs a 'uuid'";
    }
    if (!isTime(o.at)) return "each message needs 'at' as a date";
    if (o.prevAt !== undefined && o.prevAt !== null && !isTime(o.prevAt)) {
      return "'prevAt' must be a date";
    }
    if (typeof o.text !== "string" || o.text.trim() === "") {
      return "each message needs its 'text'";
    }
    if (o.text.length > MESSAGE_MAX) {
      return `a message is longer than ${MESSAGE_MAX} characters`;
    }
    out.push({
      uuid: o.uuid,
      at: o.at,
      ...(typeof o.prevAt === "string" && { prevAt: o.prevAt }),
      text: o.text,
    });
  }
  return { session, tasks: tasks as string[], messages: out };
}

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
