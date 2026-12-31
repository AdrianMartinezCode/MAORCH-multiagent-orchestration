import type { CheckAgentExistsPort } from "../../../agent/ports/in/check-agent-exists.port.ts";
import { CheckAgentExistsQuery } from "../../../agent/queries/check-agent-exists/check-agent-exists.query.ts";
import { SendMessageCommand } from "../../../message/commands/send-message/send-message.command.ts";
import { Thread } from "../../../message/domain/model/thread.ts";
import type { SendMessagePort } from "../../../message/ports/in/send-message.port.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { IdGenerator } from "../../../shared/id.generator.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { type Firing, Schedule } from "../../domain/model/schedule.ts";
import type { FireDueSchedulePort } from "../../ports/in/fire-due-schedule.port.ts";
import type { ScheduleRepository } from "../../ports/out/schedule.repository.ts";
import type { FireDueScheduleCommand } from "./fire-due-schedule.command.ts";

/**
 * Fires the schedule if it is due, as a `tell` from `schedule:<name>` in a new
 * thread. Its body is the human's own text, so it does not taint the thread
 * (ADR 0189). A schedule seen for the first time starts its clock now without
 * firing. One firing however many slots were missed: `last` becomes `now`. A
 * due one for an unknown agent is skipped, and its clock moves on.
 */
export class FireDueScheduleUseCase implements FireDueSchedulePort {
  constructor(
    private readonly schedules: ScheduleRepository,
    private readonly checkAgentExists: CheckAgentExistsPort,
    private readonly ids: Pick<IdGenerator, "shortId">,
    private readonly sendMessage: SendMessagePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: Pick<EventPublisher, "publish">,
  ) {}

  execute({ schedule, now }: FireDueScheduleCommand): Firing {
    const last = this.schedules.lastFired(schedule.name);
    if (last === null) {
      this.schedules.setFired(schedule.name, now.toISOString());
      return "not-due";
    }
    if (now < Schedule.nextDue(schedule, new Date(last))) return "not-due";
    const known = new CheckAgentExistsQuery(schedule.to);
    if (!this.checkAgentExists.execute(known)) {
      this.schedules.setFired(schedule.name, now.toISOString());
      return "skipped";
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
    this.events.publish({ type: "message_queued", message });
    return "fired";
  }
}
