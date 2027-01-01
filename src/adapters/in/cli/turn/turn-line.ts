import type { TurnOutcome } from "../../../../core/turn/domain/model/turn.ts";
import { clock } from "../line-text.ts";

/** The line `run` prints after each turn. */
export function formatOutcome(o: TurnOutcome): string {
  const what = `${o.message.to} ← ${o.message.from}`;
  const tail = o.error ? `: ${o.error}` : "";
  return `${clock(new Date().toISOString())}  ${what}  ${o.status}${tail}`;
}
