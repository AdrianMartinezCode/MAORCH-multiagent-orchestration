import type { Caller } from "../../../../core/shared/caller.ts";
import type { ListSubscriptionsPort } from "../../../../core/subscription/ports/in/list-subscriptions.port.ts";
import { ListSubscriptionsQuery } from "../../../../core/subscription/queries/list-subscriptions/list-subscriptions.query.ts";
import { subscriberName } from "./subscriber-name.ts";

export const listSubscriptionsTool = {
  name: "list_subscriptions",
  description:
    "This session's subscriber id, what it follows, and what in those waits on you now.",
  inputSchema: { type: "object", properties: {} },
  async call(
    deps: { subscriptions: { list: ListSubscriptionsPort } },
    caller: Caller,
    _args: Record<string, unknown>,
    session: string,
  ) {
    const who = { caller, session };
    return {
      subscriber: subscriberName(who),
      ...deps.subscriptions.list.execute(new ListSubscriptionsQuery(who)),
    };
  },
};
