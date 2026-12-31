import type { Caller } from "../../../../core/domain/caller.ts";
import { ListSubscriptionsQuery } from "../../../../core/subscription/queries/list-subscriptions/list-subscriptions.query.ts";
import type { FeatureSubscriptions } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { subscriberName } from "./subscriber-name.ts";

export const listSubscriptionsTool = {
  name: "list_subscriptions",
  description:
    "This session's subscriber id, what it follows, and what in those waits on you now.",
  inputSchema: { type: "object", properties: {} },
  async call(
    deps: { subscriptions: Pick<FeatureSubscriptions, "list"> },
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
} satisfies ExternalTool;
