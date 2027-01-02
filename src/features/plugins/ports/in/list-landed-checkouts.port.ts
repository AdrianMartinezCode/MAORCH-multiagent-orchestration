import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ListLandedCheckoutsQuery } from "../../queries/list-landed-checkouts/list-landed-checkouts.query.ts";

/** Undefined when the task has no landed checkout to register. */
export interface ListLandedCheckoutsPort
  extends UseCase<ListLandedCheckoutsQuery, string[] | undefined> {}
