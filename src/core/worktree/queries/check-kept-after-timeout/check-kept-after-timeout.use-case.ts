import type { FindThreadTaskPort } from "../../../task/ports/in/find-thread-task.port.ts";
import type { ListTaskEventsOfTypePort } from "../../../task/ports/in/list-task-events-of-type.port.ts";
import { FindThreadTaskQuery } from "../../../task/queries/find-thread-task/find-thread-task.query.ts";
import { ListTaskEventsOfTypeQuery } from "../../../task/queries/list-task-events-of-type/list-task-events-of-type.query.ts";
import type { CheckKeptAfterTimeoutPort } from "../../ports/in/check-kept-after-timeout.port.ts";
import type { CheckKeptAfterTimeoutQuery } from "./check-kept-after-timeout.query.ts";

export class CheckKeptAfterTimeoutUseCase implements CheckKeptAfterTimeoutPort {
  constructor(
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly listTaskEventsOfType: ListTaskEventsOfTypePort,
  ) {}

  execute({ thread }: CheckKeptAfterTimeoutQuery): boolean {
    const task = this.findThreadTask.execute(new FindThreadTaskQuery(thread));
    const has = (id: string, type: "run.timeout" | "run.stalled") =>
      this.listTaskEventsOfType.execute(new ListTaskEventsOfTypeQuery(id, type))
        .length > 0;
    return (
      task?.state === "failed" &&
      (has(task.id, "run.timeout") || has(task.id, "run.stalled"))
    );
  }
}
