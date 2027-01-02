import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { AgentWorkflowUse } from "../../domain/model/run-record.ts";
import type { CountWorkflowUseQuery } from "../../queries/count-workflow-use/count-workflow-use.query.ts";

export interface CountWorkflowUsePort
  extends UseCase<CountWorkflowUseQuery, readonly AgentWorkflowUse[]> {}
