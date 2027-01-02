import type {
  RunRequester,
  RunRevision,
} from "../../domain/model/run-request.ts";

export class ReviseRunCommand {
  constructor(
    /** The owner in its task, or the human. */
    readonly by: "human" | RunRequester,
    readonly runId: string,
    readonly change: RunRevision,
    /** The approval that an earlier call asked for was given. */
    readonly approved: boolean = false,
    /** Every check, and nothing stored, also of what has happened meanwhile. */
    readonly dryRun: boolean = false,
  ) {}
}
