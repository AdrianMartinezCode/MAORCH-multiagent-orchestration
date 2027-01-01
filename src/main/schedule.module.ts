// The schedules' use case (ADR 0206), built by hand over one store and event bus.

import type { Transactional } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { CheckAgentExistsPort } from "../core/agent/ports/in/check-agent-exists.port.ts";
import type { SendMessagePort } from "../core/message/ports/in/send-message.port.ts";
import { FireDueScheduleCommand } from "../core/schedule/commands/fire-due-schedule/fire-due-schedule.command.ts";
import { FireDueScheduleUseCase } from "../core/schedule/commands/fire-due-schedule/fire-due-schedule.use-case.ts";
import type { Schedule } from "../core/schedule/domain/model/schedule.ts";
import type { ScheduleRepository } from "../core/schedule/ports/out/schedule.repository.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";

export type ScheduleModule = {
  /**
   * Fires the due schedules, prints a line per skipped one and returns how many
   * fired. A warning is already printed when a later schedule throws.
   */
  fire: (schedules: readonly Schedule[], now?: Date) => number;
};

export function scheduleModule({
  store,
  events,
  clock,
  ids,
  checkAgentExists,
  sendMessage,
  warn,
}: {
  store: { schedules: ScheduleRepository } & Transactional;
  events: EventPublisher;
  clock: Clock;
  ids: IdGenerator;
  checkAgentExists: CheckAgentExistsPort;
  sendMessage: SendMessagePort;
  warn: (line: string) => void;
}): ScheduleModule {
  const fireDueSchedule = new FireDueScheduleUseCase(
    store.schedules,
    checkAgentExists,
    ids,
    sendMessage,
    new SqliteUnitOfWork(store),
    events,
  );
  return {
    // The one loop over the schedules. A process in `core/engine` takes it in E7.
    fire: (schedules, now = new Date(clock.now())) => {
      let fired = 0;
      for (const schedule of schedules) {
        const firing = fireDueSchedule.execute(
          new FireDueScheduleCommand(schedule, now),
        );
        if (firing === "fired") fired++;
        if (firing === "skipped") {
          const { name, to } = schedule;
          warn(`schedule ${name}: unknown agent '${to}', skipped`);
        }
      }
      return fired;
    },
  };
}
