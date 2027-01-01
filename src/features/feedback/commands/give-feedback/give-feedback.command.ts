import type { Caller } from "../../../../core/shared/caller.ts";

export class GiveFeedbackCommand {
  constructor(
    readonly caller: Caller,
    readonly taskId: string,
    readonly given: {
      rating: unknown;
      categories?: unknown;
      comment?: unknown;
      expected?: unknown;
      source?: unknown;
      /** The human's words a reaction rating was read from (ADR 0172). */
      quote?: string | undefined;
      /** Store it as noted and start no triage, whatever it says. */
      noTriage?: boolean;
    },
  ) {}
}
