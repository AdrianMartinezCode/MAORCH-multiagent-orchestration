// The tree of tasks the sweep's holds read as one.

import type { Task } from "../../../task/domain/model/task.ts";

/** Every task of the tree a task is in. */
export type TaskTreeOf = (task: Task) => Task[];
