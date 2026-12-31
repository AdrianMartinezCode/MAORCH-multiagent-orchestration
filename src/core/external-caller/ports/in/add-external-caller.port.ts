import type { UseCase } from "../../../shared/use-case.ts";
import type { AddExternalCallerCommand } from "../../commands/add-external-caller/add-external-caller.command.ts";
import type { ExternalCaller } from "../../domain/model/external-caller.ts";

/** Registers a caller. The token is returned here only: it is never shown again. */
export interface AddExternalCallerPort
  extends UseCase<
    AddExternalCallerCommand,
    { externalCaller: ExternalCaller; token: string }
  > {}
