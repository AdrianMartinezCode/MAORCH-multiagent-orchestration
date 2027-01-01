// What a failed read of a definition means. Only ENOENT says that nothing is
// there: what cannot be read is never taken as missing, so no rule is dropped
// with it.
import { statSync } from "node:fs";
import { AgentConfigError } from "../../../core/shared/agent-config.error.ts";

/** An error of the file system, whose message gives the reason. */
export const isFileError = (err: unknown): err is NodeJS.ErrnoException =>
  typeof (err as NodeJS.ErrnoException).errno === "number";

export const isNoEntry = (err: unknown): boolean =>
  (err as NodeJS.ErrnoException).code === "ENOENT";

/** A definition that cannot be read or does not load; anything else is a bug. */
export const isLoadError = (err: unknown): err is Error =>
  err instanceof AgentConfigError || isFileError(err);

export function absent(path: string): boolean {
  try {
    statSync(path);
    return false;
  } catch (err) {
    return isNoEntry(err);
  }
}
