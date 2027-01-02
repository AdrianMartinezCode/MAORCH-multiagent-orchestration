import { AgentConfigError } from "../../../core/shared/agent-config.error.ts";
import { isFileError } from "./file-errors.ts";

/**
 * What `read` gives. A file of `dir` that cannot be read is that folder's own
 * error, as a broken one is, so whoever skips broken folders skips it too; a
 * bug of ours stays what it is.
 */
export function configRead<T>(dir: string, read: () => T): T {
  try {
    return read();
  } catch (err) {
    if (!isFileError(err)) throw err;
    throw new AgentConfigError(err.path ?? dir, null, err.message);
  }
}
