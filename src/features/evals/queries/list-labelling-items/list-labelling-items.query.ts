import type { LabellingState } from "../../domain/model/labelling-item.ts";

export class ListLabellingItemsQuery {
  constructor(
    readonly filter: {
      state?: LabellingState;
      rubric?: string;
      /** `"all"` gives every item, as the dispatcher reads them. */
      limit?: number | "all";
      offset?: number;
    } = {},
  ) {}
}
