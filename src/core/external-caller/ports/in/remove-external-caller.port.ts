import type { UseCase } from "../../../shared/use-case.ts";
import type { RemoveExternalCallerCommand } from "../../commands/remove-external-caller/remove-external-caller.command.ts";

/** Whether a caller was removed; its token no longer works. */
export interface RemoveExternalCallerPort
  extends UseCase<RemoveExternalCallerCommand, boolean> {}
