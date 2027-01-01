import type { Caller } from "../../../../core/shared/caller.ts";

export class ListFeedbackQuery {
  constructor(
    /** Who asks: the human sees all, anyone else what they gave. */
    readonly caller: Caller,
    readonly filter: {
      taskId?: string;
      agent?: string;
      status?: unknown;
      limit?: number;
    } = {},
  ) {}
}
