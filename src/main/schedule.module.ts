// The schedules' use cases (ADR 0206), built by hand over one store and event bus.

import type { Transactional } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { LineSkippedSchedulePublisher } from "../adapters/out/system/line-skipped-schedule.publisher.ts";
import type { CheckAgentExistsPort } from "../core/agent/ports/in/check-agent-exists.port.ts";
import type { SendMessagePort } from "../core/message/ports/in/send-message.port.ts";
import { FireDueScheduleUseCase } from "../core/schedule/commands/fire-due-schedule/fire-due-schedule.use-case.ts";
import { FireDueSchedulesUseCase } from "../core/schedule/commands/fire-due-schedules/fire-due-schedules.use-case.ts";
import type { FireDueSchedulesPort } from "../core/schedule/ports/in/fire-due-schedules.port.ts";
import type { ScheduleRepository } from "../core/schedule/ports/out/schedule.repository.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";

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
}): { fireDueSchedules: FireDueSchedulesPort } {
  const fireDueSchedule = new FireDueScheduleUseCase(
    store.schedules,
    checkAgentExists,
    ids,
    sendMessage,
    new SqliteUnitOfWork(store),
    events,
  );
  return {
    fireDueSchedules: new FireDueSchedulesUseCase(
      fireDueSchedule,
      clock,
      new LineSkippedSchedulePublisher(warn),
    ),
  };
}
