import type { UseCase } from "../../../shared/use-case.ts";
import type { FireDueSchedulesCommand } from "../../commands/fire-due-schedules/fire-due-schedules.command.ts";
import type { FiredSchedules } from "../../domain/model/schedule.ts";

export interface FireDueSchedulesPort
  extends UseCase<FireDueSchedulesCommand, FiredSchedules> {}
