import type { RunValues } from "../../domain/model/run.ts";
import type { AskingMessage } from "../../domain/model/run-opening.ts";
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
    /** The repo the caller names: refused unless it is the task's own. */
    readonly workspace?: string,
  ) {}
}

/**
 * A start in a conversation that is no task: a task of the same agent is opened
 * for the run. The other fields are those of `StartRunCommand`.
 */
export class ConversationStartRunCommand {
  constructor(
    readonly by: Pick<RunRequester, "agent" | "project">,
    /** The message the turn answers. */
    readonly trigger: AskingMessage,
    /** Whether the conversation is tainted. */
    readonly tainted: boolean,
    readonly source: RunSource,
    readonly parameters: RunValues = {},
    readonly budgetUsd?: number,
    readonly agents: Readonly<Record<string, string>> = {},
    readonly approved = false,
    readonly dryRun = false,
    /** The repo of the task to open, as `create_task` takes it. */
    readonly workspace?: {
      readonly folder: string;
      /** The project of the repo: the one of the run's shapes. */
      projectOf(repo: string): string | null;
    },
  ) {}
}

/**
 * The server is the starter. Only the server's own code makes this, never from
 * what an agent or an outside caller sends.
 */
export class ServerStartRunCommand {
  constructor(
    /** The task that the server made, and the agent it made it for. */
    readonly owner: { readonly agent: string; readonly task: string },
    /** The name of a global shape marked `system`. */
    readonly shape: string,
    readonly parameters: RunValues,
  ) {}
}
