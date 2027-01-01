// What a command that throws prints, and the exit code it ends with.
import { InvalidReactionSettingsError } from "../../../features/feedback/domain/errors/invalid-reaction-settings.error.ts";
import { gateErrorResponse } from "./gate/gate-error.response.ts";
import { usage } from "./usage.ts";
import { UsageError } from "./usage-error.ts";

export function commandFailure(
  e: unknown,
  err: (line: string) => void,
): number {
  // A value `feedback reactions` refuses is a wrong argument like any other.
  const usageError =
    e instanceof UsageError || e instanceof InvalidReactionSettingsError;
  const help = usageError ? `\n\n${usage()}` : "";
  const { message } = gateErrorResponse(e) ?? (e as Error);
  err(`error: ${message}${help}`);
  return usageError ? 2 : 1;
}
