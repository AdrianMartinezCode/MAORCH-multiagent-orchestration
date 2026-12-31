import type { Caller } from "../../../../core/domain/caller.ts";
import { DeliverNoticesCommand } from "../../../../core/subscription/commands/deliver-notices/deliver-notices.command.ts";
import type { FeatureSubscriptions } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";

export const readNoticesTool = {
  name: "read_notices",
  description:
    "Notices this session has not seen yet. Every agentbus result carries them too, under notices.",
  inputSchema: { type: "object", properties: {} },
  async call(
    deps: { subscriptions: Pick<FeatureSubscriptions, "deliverNotices"> },
    caller: Caller,
    _args: Record<string, unknown>,
    session: string,
  ) {
    return {
      notices: deps.subscriptions.deliverNotices.execute(
        new DeliverNoticesCommand({ caller, session }),
      ),
    };
  },
} satisfies ExternalTool;
