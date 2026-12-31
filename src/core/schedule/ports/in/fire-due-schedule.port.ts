import type { UseCase } from "../../../shared/use-case.ts";
import type { FireDueScheduleCommand } from "../../commands/fire-due-schedule/fire-due-schedule.command.ts";
import type { Firing } from "../../domain/model/schedule.ts";

export interface FireDueSchedulePort
  extends UseCase<FireDueScheduleCommand, Firing> {}
