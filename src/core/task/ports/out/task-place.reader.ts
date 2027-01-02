import type {
  TaskPlace,
  ThreadOwnerTask,
} from "../../domain/model/task-place.ts";

export interface TaskPlaceReader {
  /** By task id; a task that is in no run has no entry. */
  placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
  /** By thread; a thread with no owner of a run has no entry. */
  ownersIn(threads: readonly string[]): ReadonlyMap<string, ThreadOwnerTask>;
}
