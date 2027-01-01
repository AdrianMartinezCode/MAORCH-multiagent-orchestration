import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { TellRunStarterCommand } from "../../commands/tell-run-starter/tell-run-starter.command.ts";

/** Tells nobody when the run's wait was taken already or never asked for. */
export interface TellRunStarterPort
  extends UseCase<TellRunStarterCommand, void> {}
