// How a command words the gate's errors whose message alone does not say
// enough; any other prints its message.
import { ActionInputError } from "../../../../core/gate/domain/errors/action-input.error.ts";

export type GateErrorResponse = { message: string };

/** The wording of one of those errors, or null for any other. */
export function gateErrorResponse(e: unknown): GateErrorResponse | null {
  if (!(e instanceof ActionInputError)) return null;
  const where = "column" in e.body ? ` at column ${e.body.column}` : "";
  return { message: `${e.body.error}${where}: ${e.body.message}` };
}
