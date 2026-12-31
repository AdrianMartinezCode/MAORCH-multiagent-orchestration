import type { UseCase } from "../../../shared/use-case.ts";
import type { TaskEvent } from "../../domain/model/task-event.ts";
import type { ReadEventsSinceQuery } from "../../queries/read-events-since/read-events-since.query.ts";

/** Events of every task after a store-wide cursor, oldest first, each with its cursor. */
export interface ReadEventsSincePort
  extends UseCase<ReadEventsSinceQuery, (TaskEvent & { cursor: number })[]> {}
