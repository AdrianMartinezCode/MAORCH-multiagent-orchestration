import type { Schedule } from "../../domain/model/schedule.ts";

export class FireDueScheduleCommand {
  constructor(
    readonly schedule: Schedule,
    /** The time the schedule is due against. */
    readonly now: Date,
  ) {}
}
