import type { UseCase } from "../../../shared/use-case.ts";
import type { ListTasksWaitingOnHumanQuery } from "../../queries/list-tasks-waiting-on-human/list-tasks-waiting-on-human.query.ts";

/**
 * By task id, what it waits on the human for (`question <id>`,
 * `approval <id>`); a task that waits on neither has no entry.
 */
export interface ListTasksWaitingOnHumanPort
  extends UseCase<
    ListTasksWaitingOnHumanQuery,
    ReadonlyMap<string, readonly string[]>
  > {}
