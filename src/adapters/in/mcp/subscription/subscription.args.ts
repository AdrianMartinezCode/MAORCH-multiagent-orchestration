// The argument `subscribe` and `unsubscribe` share, checked by hand.
import { RefusedError } from "../../../../core/shared/refused.error.ts";

export const target = {
  type: "string",
  description:
    "task:<id> (or the bare t_… id; the task and every task below it), agent:<id> (that agent's tasks) or thread:task:<id>",
};

export function targetOf(args: Record<string, unknown>): string {
  const raw = args.target;
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new RefusedError("'target' must be a non-empty string", "invalid");
  }
  return raw;
}
