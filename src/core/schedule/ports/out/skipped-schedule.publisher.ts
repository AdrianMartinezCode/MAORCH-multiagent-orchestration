import type { Schedule } from "../../domain/model/schedule.ts";

/** Tells that a due schedule was skipped because its agent is unknown. */
export interface SkippedSchedulePublisher {
  publish(schedule: Schedule): void;
}
