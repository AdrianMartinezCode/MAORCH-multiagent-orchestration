import type { TaskFacts } from "../../../gate/ports/out/action.policy.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { FindDelegationFactsQuery } from "../../queries/find-delegation-facts/find-delegation-facts.query.ts";

export interface FindDelegationFactsPort
  extends UseCase<FindDelegationFactsQuery, TaskFacts> {}
