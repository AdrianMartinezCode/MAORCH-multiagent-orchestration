import type { Caller } from "../../../../core/domain/caller.ts";
import { UnsubscribeCommand } from "../../../../core/subscription/commands/unsubscribe/unsubscribe.command.ts";
import type { FeatureSubscriptions } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { subscriberName } from "./subscriber-name.ts";
import { target, targetOf } from "./subscription.args.ts";

export const unsubscribeTool = {
  name: "unsubscribe",
  description: "Stop following a target in this session.",
  inputSchema: {
    type: "object",
    properties: { target },
    required: ["target"],
  },
  async call(
    deps: { subscriptions: Pick<FeatureSubscriptions, "unsubscribe"> },
    caller: Caller,
    args: Record<string, unknown>,
    session: string,
  ) {
    const who = { caller, session };
    const unsubscribed = deps.subscriptions.unsubscribe.execute(
      new UnsubscribeCommand(who, targetOf(args)),
    );
    return { subscriber: subscriberName(who), unsubscribed };
  },
} satisfies ExternalTool;
