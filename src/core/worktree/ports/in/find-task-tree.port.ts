import type { UseCase } from "../../../shared/use-case.ts";
import type { TaskTreeOf } from "../../domain/model/task-tree.ts";
import type { FindTaskTreeQuery } from "../../queries/find-task-tree/find-task-tree.query.ts";

/** Every task of the tree a task is in. */
export interface FindTaskTreePort
  extends UseCase<FindTaskTreeQuery, TaskTreeOf> {}
