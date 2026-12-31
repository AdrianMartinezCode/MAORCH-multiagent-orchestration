import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import { SubscribeCommand } from "../../../../core/subscription/commands/subscribe/subscribe.command.ts";
import type { SubscribePort } from "../../../../core/subscription/ports/in/subscribe.port.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";
import { subscriberName } from "./subscriber-name.ts";
import { target } from "./subscription.args.ts";

const schema = z.object({
  target,
  level: z
    .enum(["actionable", "all"], { error: "'level' must be actionable or all" })
    .optional()
    .describe(
      "actionable (default): only what needs you wakes the session; all: every milestone wakes it",
    ),
});

export const subscribeTool = {
  name: "subscribe",
  description:
    "Follow a task, an agent or a thread in this session: what needs you (a question, the end of a task, an approval) arrives as [agentbus] notices, waking the session if its Stop hook is installed. Tasks you create are followed already. Only tasks in your own task trees are ever told.",
  inputSchema: toolSchema(schema),
  async call(
    deps: { subscriptions: { subscribe: SubscribePort } },
    caller: Caller,
    args: Record<string, unknown>,
    session: string,
  ) {
    const who = { caller, session };
    // With both wrong, `level` answers first, as the contract golden records.
    parseArgs(schema.pick({ level: true }), args);
    const { target, level = "actionable" } = parseArgs(schema, args);
    const sub = deps.subscriptions.subscribe.execute(
      new SubscribeCommand(who, target, level),
    );
    return { subscriber: subscriberName(who), subscribed: sub };
  },
};
