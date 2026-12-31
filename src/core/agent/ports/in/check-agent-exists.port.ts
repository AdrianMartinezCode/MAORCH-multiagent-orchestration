import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckAgentExistsQuery } from "../../queries/check-agent-exists/check-agent-exists.query.ts";

/** True also for an agent whose file is broken. */
export interface CheckAgentExistsPort
  extends UseCase<CheckAgentExistsQuery, boolean> {}
