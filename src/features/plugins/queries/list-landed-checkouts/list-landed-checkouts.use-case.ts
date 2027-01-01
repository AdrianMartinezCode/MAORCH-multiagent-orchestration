// The checkouts a task's own `land_plugin` landed, which `register_plugin` of the
// same task takes without a second ask (ADR 0161).
import { pluginMarks } from "../../../../core/task/domain/model/task-event.ts";
import type { ListTaskEventsOfTypePort } from "../../../../core/task/ports/in/list-task-events-of-type.port.ts";
import { ListTaskEventsOfTypeQuery } from "../../../../core/task/queries/list-task-events-of-type/list-task-events-of-type.query.ts";
import type { ListLandedCheckoutsPort } from "../../ports/in/list-landed-checkouts.port.ts";
import type { ListLandedCheckoutsQuery } from "./list-landed-checkouts.query.ts";

export class ListLandedCheckoutsUseCase implements ListLandedCheckoutsPort {
  constructor(private readonly eventsOfType: ListTaskEventsOfTypePort) {}

  execute({ taskId }: ListLandedCheckoutsQuery): string[] | undefined {
    return pluginMarks(
      this.eventsOfType.execute(
        new ListTaskEventsOfTypeQuery(taskId, "plugin.landed"),
      ),
      this.eventsOfType.execute(
        new ListTaskEventsOfTypeQuery(taskId, "plugin.registered"),
      ),
    ).landedCheckouts;
  }
}
