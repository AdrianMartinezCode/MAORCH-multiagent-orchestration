import type { Clock } from "../../../shared/clock.ts";
import type { FireDueSchedulePort } from "../../ports/in/fire-due-schedule.port.ts";
import type { FireDueSchedulesPort } from "../../ports/in/fire-due-schedules.port.ts";
import type { SkippedSchedulePublisher } from "../../ports/out/skipped-schedule.publisher.ts";
import { FireDueScheduleCommand } from "../fire-due-schedule/fire-due-schedule.command.ts";
import type { FireDueSchedulesCommand } from "./fire-due-schedules.command.ts";

/**
 * Fires the due schedules, in order. A skipped one is told as it is met, so it
 * is told even when a later one throws.
 */
export class FireDueSchedulesUseCase implements FireDueSchedulesPort {
  constructor(
    private readonly fireDueSchedule: FireDueSchedulePort,
    private readonly clock: Pick<Clock, "now">,
    private readonly skipped: SkippedSchedulePublisher,
  ) {}

  execute({
    schedules,
    now = new Date(this.clock.now()),
  }: FireDueSchedulesCommand): number {
    let fired = 0;
    for (const schedule of schedules) {
      const firing = this.fireDueSchedule.execute(
        new FireDueScheduleCommand(schedule, now),
      );
      if (firing === "fired") fired++;
      if (firing === "skipped") this.skipped.publish(schedule);
    }
    return fired;
  }
}
