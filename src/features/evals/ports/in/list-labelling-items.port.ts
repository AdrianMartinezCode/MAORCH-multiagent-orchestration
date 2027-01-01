import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { LabellingView } from "../../domain/model/labelling-item.ts";
import type { ListLabellingItemsQuery } from "../../queries/list-labelling-items/list-labelling-items.query.ts";

/** The view of automatic labelling. The counts cover the rubric asked for, in every state. */
export interface ListLabellingItemsPort
  extends UseCase<ListLabellingItemsQuery, LabellingView> {}
