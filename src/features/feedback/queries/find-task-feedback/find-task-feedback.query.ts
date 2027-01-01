import type { Caller } from "../../../../core/shared/caller.ts";

export class FindTaskFeedbackQuery {
  constructor(
    readonly taskId: string,
    readonly caller: Caller,
  ) {}
}
