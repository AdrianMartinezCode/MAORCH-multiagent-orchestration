import type { UseCase } from "../../../shared/use-case.ts";
import type { AgentActivity } from "../../domain/model/agent-activity.ts";
import type { GetAgentActivityQuery } from "../../queries/get-agent-activity/get-agent-activity.query.ts";

/** Sessions, pending messages and recent turns of one agent (ADR 0045). */
export interface GetAgentActivityPort
  extends UseCase<GetAgentActivityQuery, AgentActivity> {}
