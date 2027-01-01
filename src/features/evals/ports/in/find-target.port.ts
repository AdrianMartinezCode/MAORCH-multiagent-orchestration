import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { TargetOwner } from "../../domain/model/proposal.ts";
import type { FindTargetQuery } from "../../queries/find-target/find-target.query.ts";

/** An agent or team that loads and who leads it, or null. */
export interface FindTargetPort
  extends UseCase<FindTargetQuery, TargetOwner | null> {}
