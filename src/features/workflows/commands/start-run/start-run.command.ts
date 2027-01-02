import type { RunValues } from "../../domain/model/run.ts";
import type {
  RunRequester,
  RunSource,
} from "../../domain/model/run-request.ts";

export class StartRunCommand {
  constructor(
    readonly by: RunRequester,
    readonly source: RunSource,
    readonly parameters: RunValues = {},
    readonly budgetUsd?: number,
    /** The agent chosen for a node that lists several, by node id. */
    readonly agents: Readonly<Record<string, string>> = {},
    /** Whether the approval that the start needs was given. */
    readonly approved = false,
    /** Only checks: answers as it would, and stores nothing. */
    readonly dryRun = false,
  ) {}
}
