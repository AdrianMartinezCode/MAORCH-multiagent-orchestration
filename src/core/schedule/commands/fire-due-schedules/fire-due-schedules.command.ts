import type { Schedule } from "../../domain/model/schedule.ts";

export class FireDueSchedulesCommand {
  constructor(
    readonly schedules: readonly Schedule[],
    /** The time the schedules are due against; defaults to the clock's. */
    readonly now?: Date,
  ) {}
}
