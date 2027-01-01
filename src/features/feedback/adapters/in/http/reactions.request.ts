// The body of `POST /external/reactions` (ADR 0172).
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { Caller } from "../../../../../core/shared/caller.ts";
import { isSessionId } from "../../../../../core/subscription/domain/model/subscription.ts";
import { ReadReactionsCommand } from "../../../commands/read-reactions/read-reactions.command.ts";

/** Most messages one POST may carry, and the longest one. */
const MAX_MESSAGES = 5;
const MESSAGE_MAX = 1000;
/** Most task ids one POST may list. */
const MAX_TASKS = 50;

// Each check carries its own text, and the first issue found is the one named:
// the order of the fields is the order of the checks.
const BODY = { error: "expected a JSON object { session, tasks, messages }" };
const SESSION = { error: "'session' is not a session id" };
const TASKS = {
  error: `'tasks' must be a list of at most ${MAX_TASKS} task ids`,
};
const MESSAGES = {
  error: `'messages' must hold 1 to ${MAX_MESSAGES} messages`,
};
const UUID = { error: "each message needs a 'uuid'" };
const TEXT = { error: "each message needs its 'text'" };

const time = (error: string) =>
  z.string({ error }).refine((v) => Number.isFinite(Date.parse(v)), { error });

const message = z.object(
  {
    uuid: z.string(UUID).min(1, UUID).max(200, UUID),
    at: time("each message needs 'at' as a date"),
    prevAt: time("'prevAt' must be a date").nullish(),
    text: z
      .string(TEXT)
      .refine((v) => v.trim() !== "", { ...TEXT, abort: true })
      .max(MESSAGE_MAX, {
        error: `a message is longer than ${MESSAGE_MAX} characters`,
      }),
  },
  UUID,
);

const schema = z.object(
  {
    session: z.string(SESSION).refine(isSessionId, SESSION),
    tasks: z.array(z.string(TASKS).min(1, TASKS), TASKS).max(MAX_TASKS, TASKS),
    // The count is checked before any message is.
    messages: z
      .array(z.unknown(), MESSAGES)
      .min(1, MESSAGES)
      .max(MAX_MESSAGES, MESSAGES)
      .pipe(z.array(message)),
  },
  BODY,
);

export class ReactionsRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): ReactionsRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape(parsed.error.issues.map((i) => i.message)[0] ?? "");
    }
    return new ReactionsRequest(parsed.data);
  }

  toCommand(caller: Caller): ReadReactionsCommand {
    const { session, tasks, messages } = this.data;
    return new ReadReactionsCommand(
      caller,
      session,
      tasks,
      messages.map(({ uuid, at, prevAt, text }) => ({
        uuid,
        at,
        ...(typeof prevAt === "string" && { prevAt }),
        text,
      })),
    );
  }
}
