import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { GetLabelItemQuery } from "../../queries/get-label-item/get-label-item.query.ts";

/** What `get_label_item` answers, as text. Throws why it cannot. */
export interface GetLabelItemPort extends UseCase<GetLabelItemQuery, string> {}
