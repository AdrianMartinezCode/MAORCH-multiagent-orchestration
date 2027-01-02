import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ConversationStartRunCommand } from "../../commands/start-run/start-run.command.ts";
import type { StartAnswer } from "../../domain/model/run-request.ts";

/** A start in a conversation that is no task: it opens one for the run. */
export interface StartConversationRunPort
  extends UseCase<ConversationStartRunCommand, Promise<StartAnswer>> {}
