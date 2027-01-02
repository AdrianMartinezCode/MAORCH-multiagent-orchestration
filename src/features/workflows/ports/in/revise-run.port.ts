import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ReviseRunCommand } from "../../commands/revise-run/revise-run.command.ts";
import type { ReviseAnswer } from "../../domain/model/run-request.ts";

export interface ReviseRunPort
  extends UseCase<ReviseRunCommand, Promise<ReviseAnswer>> {}
