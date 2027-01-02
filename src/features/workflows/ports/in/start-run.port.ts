import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { StartRunCommand } from "../../commands/start-run/start-run.command.ts";
import type { StartAnswer } from "../../domain/model/run-request.ts";

export interface StartRunPort
  extends UseCase<StartRunCommand, Promise<StartAnswer>> {}
