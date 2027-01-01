import type { Schedule } from "../../domain/model/schedule.ts";

export class FireDueSchedulesCommand {
  constructor(
    readonly schedules: readonly Schedule[],
    /** The time the schedules are due against; the clock's, read once, when unset. */
    readonly now?: Date,
  ) {}
}
