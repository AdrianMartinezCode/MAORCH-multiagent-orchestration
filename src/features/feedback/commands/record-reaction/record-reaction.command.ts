import type { Caller } from "../../../../core/shared/caller.ts";
import type { Rating } from "../../domain/model/feedback-values.ts";

export class RecordReactionCommand {
  constructor(
    readonly caller: Caller,
    readonly reaction: {
      taskId: string;
      rating: Rating;
      /** What the human wants next time, in the reader's words. */
      lesson?: string;
      /** The human's own words the rating was read from. */
      quote?: string;
    },
  ) {}
}
