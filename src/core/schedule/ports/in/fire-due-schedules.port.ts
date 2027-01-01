import type { UseCase } from "../../../shared/use-case.ts";
import type { FireDueSchedulesCommand } from "../../commands/fire-due-schedules/fire-due-schedules.command.ts";

/** Gives how many schedules fired. */
export interface FireDueSchedulesPort
  extends UseCase<FireDueSchedulesCommand, number> {}
