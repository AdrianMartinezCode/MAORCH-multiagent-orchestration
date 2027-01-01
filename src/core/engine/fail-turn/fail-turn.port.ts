import type { UseCase } from "../../shared/use-case.ts";
import type { TurnResult } from "../../turn/domain/model/turn.ts";
import type { FailTurnCommand } from "./fail-turn.command.ts";

/** Ends for good a turn that no retry can help, and says how it ended. */
export interface FailTurnPort extends UseCase<FailTurnCommand, TurnResult> {}
