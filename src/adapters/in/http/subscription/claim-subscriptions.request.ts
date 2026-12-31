// The body of `POST /external/subscriptions`. Lenient: only a bad `session` is
// refused; entries of the wrong shape are dropped.
import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import { ClaimSubscriptionsCommand } from "../../../../core/subscription/commands/claim-subscriptions/claim-subscriptions.command.ts";
import { isSessionId } from "../../../../core/subscription/domain/model/subscription.ts";
import { wrongShape } from "../error.mapper.ts";

/** The entries of a list that `entry` accepts; none when it is not a list. */
const entriesOf = <T>(entry: z.ZodType<T>) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((list) =>
      list.flatMap((value) => {
        const parsed = entry.safeParse(value);
        return parsed.success ? [parsed.data] : [];
      }),
    );

const schema = z.object({
  session: z.string().refine(isSessionId),
  subscribe: entriesOf(
    z.object({
      target: z.string(),
      // An unknown or missing level means `actionable`.
      level: z.enum(["actionable", "all"]).catch("actionable"),
    }),
  ),
  unsubscribe: entriesOf(z.string()),
});

export class ClaimSubscriptionsRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): ClaimSubscriptionsRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw wrongShape("bad session");
    return new ClaimSubscriptionsRequest(parsed.data);
  }

  toCommand(caller: Caller): ClaimSubscriptionsCommand {
    const { session, subscribe, unsubscribe } = this.data;
    return new ClaimSubscriptionsCommand(
      { caller, session },
      { subscribe, unsubscribe },
    );
  }
}
