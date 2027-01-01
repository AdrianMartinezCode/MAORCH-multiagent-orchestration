import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { TellRunEndCommand } from "../../commands/tell-run-end/tell-run-end.command.ts";

/** Tells nobody when the run's wait was taken already or never asked for. */
export interface TellRunEndPort extends UseCase<TellRunEndCommand, void> {}
