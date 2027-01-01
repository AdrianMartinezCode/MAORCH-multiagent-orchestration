import type { UseCase } from "../../shared/use-case.ts";
import type { TurnResult } from "../../turn/domain/model/turn.ts";
import type { ReleaseTurnCommand } from "./release-turn.command.ts";

/** Ends a turn that did not commit, and says how it ended. */
export interface ReleaseTurnPort
  extends UseCase<ReleaseTurnCommand, TurnResult> {}
