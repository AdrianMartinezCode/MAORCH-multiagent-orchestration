import type { UseCase } from "../../../shared/use-case.ts";
import type { ReadWorkflowQuery } from "../../queries/read-workflow/read-workflow.query.ts";

/** The router or file text, or `error: ...`. */
export interface ReadWorkflowPort
  extends UseCase<ReadWorkflowQuery, string> {}
