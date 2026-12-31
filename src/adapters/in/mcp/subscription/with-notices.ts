import { DeliverNoticesCommand } from "../../../../core/subscription/commands/deliver-notices/deliver-notices.command.ts";
import type { Subscriber } from "../../../../core/subscription/domain/model/subscription.ts";
import type { DeliverNoticesPort } from "../../../../core/subscription/ports/in/deliver-notices.port.ts";

/** Adds the session's unseen notices to a tool result that is an object. */
export function withNotices(
  deliverNotices: DeliverNoticesPort,
  who: Subscriber,
  out: unknown,
) {
  if (typeof out !== "object" || out === null || Array.isArray(out)) return out;
  if ("notices" in out) return out;
  const notices = deliverNotices.execute(new DeliverNoticesCommand(who));
  return notices.length > 0 ? { ...out, notices } : out;
}
