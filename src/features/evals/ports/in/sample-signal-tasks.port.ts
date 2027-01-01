import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { TaskSampleView } from "../../domain/model/task-sample.ts";
import type { SampleSignalTasksQuery } from "../../queries/sample-signal-tasks/sample-signal-tasks.query.ts";

/** The tasks of a target to read for error analysis, or null for no such target. */
export interface SampleSignalTasksPort
  extends UseCase<SampleSignalTasksQuery, TaskSampleView | null> {}
