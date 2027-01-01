import type { GateResult } from "../../gate/domain/model/gate-result.ts";
import type { UseCase } from "../../shared/use-case.ts";
import type { DecideToolUseCommand } from "./decide-tool-use.command.ts";

export type ToolUseDecision = {
  result: GateResult;
  /** The reason the model sees. */
  text: string;
};

/** Decides a tool call that Claude Code, not us, will run. */
export interface DecideToolUsePort
  extends UseCase<DecideToolUseCommand, Promise<ToolUseDecision>> {}
