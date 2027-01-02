import type { Schedule } from "../../../core/schedule/domain/model/schedule.ts";
import type { SkippedSchedulePublisher } from "../../../core/schedule/ports/out/skipped-schedule.publisher.ts";

/** A warning line for each skipped schedule. */
export class LineSkippedSchedulePublisher implements SkippedSchedulePublisher {
  constructor(private readonly warn: (line: string) => void) {}

  publish({ name, to }: Schedule): void {
    this.warn(`schedule ${name}: unknown agent '${to}', skipped`);
  }
}
