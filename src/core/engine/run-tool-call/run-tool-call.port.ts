import type { UseCase } from "../../shared/use-case.ts";
import type { RunToolCallCommand } from "./run-tool-call.command.ts";

/** One call of a turn on the tool-call chain; answers the text for the caller. */
export interface RunToolCallPort
  extends UseCase<RunToolCallCommand, Promise<string>> {}
