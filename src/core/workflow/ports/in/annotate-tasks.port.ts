import type { UseCase } from "../../../shared/use-case.ts";
import type { RunLabel } from "../../domain/model/workflow-run.ts";
import type { AnnotateTasksQuery } from "../../queries/annotate-tasks/annotate-tasks.query.ts";

/** The label of each task that is about a workflow, by task id. */
export interface AnnotateTasksPort
  extends UseCase<AnnotateTasksQuery, ReadonlyMap<string, RunLabel>> {}
