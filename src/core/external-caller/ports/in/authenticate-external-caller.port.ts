import type { UseCase } from "../../../shared/use-case.ts";
import type { AuthenticateExternalCallerCommand } from "../../commands/authenticate-external-caller/authenticate-external-caller.command.ts";
import type { ExternalCaller } from "../../domain/model/external-caller.ts";

/** The caller a token belongs to, marked as seen; null for a missing or unknown one. */
export interface AuthenticateExternalCallerPort
  extends UseCase<AuthenticateExternalCallerCommand, ExternalCaller | null> {}
