import type { Caller } from "../../../../core/domain/caller.ts";
import { RefusedError } from "../../../../core/shared/refused.error.ts";
import { SubscribeCommand } from "../../../../core/subscription/commands/subscribe/subscribe.command.ts";
import {
  LEVELS,
  type SubscriptionLevel,
} from "../../../../core/subscription/domain/model/subscription.ts";
import type { FeatureSubscriptions } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { subscriberName } from "./subscriber-name.ts";
import { target, targetOf } from "./subscription.args.ts";

export const subscribeTool = {
  name: "subscribe",
  description:
    "Follow a task, an agent or a thread in this session: what needs you (a question, the end of a task, an approval) arrives as [agentbus] notices, waking the session if its Stop hook is installed. Tasks you create are followed already. Only tasks in your own task trees are ever told.",
  inputSchema: {
    type: "object",
    properties: {
      target,
      level: {
        type: "string",
        // Read on use: a feature module can load this file before LEVELS is set.
        get enum() {
          return [...LEVELS];
        },
        description:
          "actionable (default): only what needs you wakes the session; all: every milestone wakes it",
      },
    },
    required: ["target"],
  },
  async call(
    deps: { subscriptions: Pick<FeatureSubscriptions, "subscribe"> },
    caller: Caller,
    args: Record<string, unknown>,
    session: string,
  ) {
    const who = { caller, session };
    const level = args.level ?? "actionable";
    if (!LEVELS.includes(level as SubscriptionLevel)) {
      throw new RefusedError("'level' must be actionable or all", "invalid");
    }
    const sub = deps.subscriptions.subscribe.execute(
      new SubscribeCommand(who, targetOf(args), level as SubscriptionLevel),
    );
    return { subscriber: subscriberName(who), subscribed: sub };
  },
} satisfies ExternalTool;
