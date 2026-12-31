import type { UseCase } from "../../../shared/use-case.ts";
import type { SubagentRun } from "../../../turn/domain/model/subagent.ts";
import type { ListSubagentRunsQuery } from "../../queries/list-subagent-runs/list-subagent-runs.query.ts";

/** The runs of one subagent node in a thread's tree (ADR 0052). */
export interface ListSubagentRunsPort
  extends UseCase<ListSubagentRunsQuery, SubagentRun[]> {}
