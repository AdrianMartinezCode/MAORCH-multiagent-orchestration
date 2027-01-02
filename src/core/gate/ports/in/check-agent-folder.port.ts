import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckAgentFolderQuery } from "../../queries/check-agent-folder/check-agent-folder.query.ts";

/** Whether the gate lets a task of the agent name the folder. */
export interface CheckAgentFolderPort
  extends UseCase<CheckAgentFolderQuery, boolean> {}
