import { z } from "zod";
import type { Caller } from "../../../../core/shared/caller.ts";
import { UnsubscribeCommand } from "../../../../core/subscription/commands/unsubscribe/unsubscribe.command.ts";
import type { UnsubscribePort } from "../../../../core/subscription/ports/in/unsubscribe.port.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";
import { subscriberName } from "./subscriber-name.ts";
import { target } from "./subscription.args.ts";

const schema = z.object({ target });

export const unsubscribeTool = {
  name: "unsubscribe",
  description: "Stop following a target in this session.",
  inputSchema: toolSchema(schema),
  async call(
    deps: { subscriptions: { unsubscribe: UnsubscribePort } },
    caller: Caller,
    args: Record<string, unknown>,
    session: string,
  ) {
    const who = { caller, session };
    const unsubscribed = deps.subscriptions.unsubscribe.execute(
      new UnsubscribeCommand(who, parseArgs(schema, args).target),
    );
    return { subscriber: subscriberName(who), unsubscribed };
  },
};
