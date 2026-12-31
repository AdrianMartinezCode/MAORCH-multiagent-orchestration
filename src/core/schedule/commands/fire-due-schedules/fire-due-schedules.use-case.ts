import type { Clock } from "../../../../ports/clock.ts";
import type { EventPublisher } from "../../../../ports/events.ts";
import type { Ids } from "../../../../ports/ids.ts";
import type { CheckAgentExistsPort } from "../../../agent/ports/in/check-agent-exists.port.ts";
import { CheckAgentExistsQuery } from "../../../agent/queries/check-agent-exists/check-agent-exists.query.ts";
import { SendMessageCommand } from "../../../message/commands/send-message/send-message.command.ts";
import { Thread } from "../../../message/domain/model/thread.ts";
import type { SendMessagePort } from "../../../message/ports/in/send-message.port.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { type FiredSchedules, Schedule } from "../../domain/model/schedule.ts";
import type { FireDueSchedulesPort } from "../../ports/in/fire-due-schedules.port.ts";
import type { ScheduleRepository } from "../../ports/out/schedule.repository.ts";
import type { FireDueSchedulesCommand } from "./fire-due-schedules.command.ts";

/**
 * Fires every due schedule once, as a `tell` from `schedule:<name>` in a new
 * thread. Its body is the human's own text, so it does not taint the thread
 * (ADR 0189). A schedule seen for the first time starts its clock now without
 * firing. One firing however many slots were missed: `last` becomes `now`.
 */
export class FireDueSchedulesUseCase implements FireDueSchedulesPort {
  constructor(
    private readonly schedules: ScheduleRepository,
    private readonly checkAgentExists: CheckAgentExistsPort,
    private readonly ids: Pick<Ids, "shortId">,
    private readonly sendMessage: SendMessagePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: Pick<EventPublisher, "emit">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(command: FireDueSchedulesCommand): FiredSchedules {
    const now = command.now ?? new Date(this.clock.now());
    const result: FiredSchedules = { fired: 0, skipped: [] };
    for (const schedule of command.schedules) {
      const last = this.schedules.lastFired(schedule.name);
      if (last === null) {
        this.schedules.setFired(schedule.name, now.toISOString());
        continue;
      }
      if (now < Schedule.nextDue(schedule, new Date(last))) continue;
      const known = new CheckAgentExistsQuery(schedule.to);
      if (!this.checkAgentExists.execute(known)) {
        result.skipped.push({ name: schedule.name, agent: schedule.to });
        this.schedules.setFired(schedule.name, now.toISOString());
        continue;
      }
      const message = this.unitOfWork.run(() => {
        this.schedules.setFired(schedule.name, now.toISOString());
        return this.sendMessage.execute(
          new SendMessageCommand({
            thread: Thread.idFrom(this.ids.shortId()),
            from: `schedule:${schedule.name}`,
            to: schedule.to,
            kind: "tell",
            body: schedule.body,
            hops: 0,
          }),
        );
      });
      this.events.emit({ type: "message_queued", message });
      result.fired++;
    }
    return result;
  }
}
