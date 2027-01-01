import type { UseCase } from "../../shared/use-case.ts";
import type { RefuseToolUseCommand } from "./refuse-tool-use.command.ts";

/** Audits the denial of a call the rules never see. */
export interface RefuseToolUsePort
  extends UseCase<RefuseToolUseCommand, void> {}
