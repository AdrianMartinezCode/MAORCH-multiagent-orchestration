import type { UseCase } from "../../../shared/use-case.ts";
import type { Target } from "../../domain/model/team-address.ts";
import type { ResolveTaskTargetQuery } from "../../queries/resolve-task-target/resolve-task-target.query.ts";

/** Throws AgentNotFoundError. */
export interface ResolveTaskTargetPort
  extends UseCase<ResolveTaskTargetQuery, Target> {}
