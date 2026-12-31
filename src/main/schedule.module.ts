// The schedules' use case (ADR 0206), built by hand over one store and event bus.

import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { CheckAgentExistsPort } from "../core/agent/ports/in/check-agent-exists.port.ts";
import type { SendMessagePort } from "../core/message/ports/in/send-message.port.ts";
import { FireDueSchedulesCommand } from "../core/schedule/commands/fire-due-schedules/fire-due-schedules.command.ts";
import { FireDueSchedulesUseCase } from "../core/schedule/commands/fire-due-schedules/fire-due-schedules.use-case.ts";
import type { Schedule } from "../core/schedule/domain/model/schedule.ts";
import type { Clock } from "../ports/clock.ts";
import type { EventPublisher } from "../ports/events.ts";
import type { Ids } from "../ports/ids.ts";
import type { Store } from "../ports/store/store.ts";

export type ScheduleModule = {
  /**
   * Fires the due schedules, prints a line per skipped one and returns how many
   * fired. One schedule per call of the use case, so a warning is already
   * printed when a later schedule throws.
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
  store: Pick<Store, "schedules" | "transaction">;
  events: EventPublisher;
  clock: Clock;
  ids: Ids;
  checkAgentExists: CheckAgentExistsPort;
  sendMessage: SendMessagePort;
  warn: (line: string) => void;
}): ScheduleModule {
  const fireDueSchedules = new FireDueSchedulesUseCase(
    store.schedules,
    checkAgentExists,
    ids,
    sendMessage,
    new SqliteUnitOfWork(store),
    events,
    clock,
  );
  return {
    fire: (schedules, now = new Date(clock.now())) => {
      let fired = 0;
      for (const schedule of schedules) {
        const result = fireDueSchedules.execute(
          new FireDueSchedulesCommand([schedule], now),
        );
        for (const { name, agent } of result.skipped) {
          warn(`schedule ${name}: unknown agent '${agent}', skipped`);
        }
        fired += result.fired;
      }
      return fired;
    },
  };
}
