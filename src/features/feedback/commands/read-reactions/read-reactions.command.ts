import type { Caller } from "../../../../core/shared/caller.ts";
import type { ReactionMessage } from "../../domain/model/reaction-candidates.ts";

export class ReadReactionsCommand {
  constructor(
    readonly caller: Caller,
    /** The Claude Code session the messages come from. */
    readonly session: string,
    /** Tasks the session created, newest last. */
    readonly tasks: string[],
    readonly messages: ReactionMessage[],
  ) {}
}
