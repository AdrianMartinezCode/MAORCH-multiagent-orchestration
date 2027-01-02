import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ServerStartRunCommand } from "../../commands/start-run/start-run.command.ts";
import type { StartAnswer } from "../../domain/model/run-request.ts";

/**
 * The server's own start, in the caller's transaction, so that the task and its
 * run are made together or not at all. It never asks for an approval.
 */
export interface StartServerRunPort
  extends UseCase<ServerStartRunCommand, StartAnswer> {}
