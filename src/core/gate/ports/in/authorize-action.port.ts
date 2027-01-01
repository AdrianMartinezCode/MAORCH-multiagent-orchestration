import type { UseCase } from "../../../shared/use-case.ts";
import type { AuthorizeActionCommand } from "../../commands/authorize-action/authorize-action.command.ts";

/** Decides and writes the audit row. Throws ActionDeniedError unless allowed. */
export interface AuthorizeActionPort
  extends UseCase<AuthorizeActionCommand, Promise<void>> {}
