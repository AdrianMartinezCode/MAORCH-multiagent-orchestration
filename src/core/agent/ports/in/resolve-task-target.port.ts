import type { AgentId, TeamId } from "../../../domain/types.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { ResolveTaskTargetQuery } from "../../queries/resolve-task-target/resolve-task-target.query.ts";

/** Throws AgentNotFoundError. */
export interface ResolveTaskTargetPort
  extends UseCase<ResolveTaskTargetQuery, { agent: AgentId; team?: TeamId }> {}
