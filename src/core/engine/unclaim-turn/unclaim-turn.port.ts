import type { UseCase } from "../../shared/use-case.ts";
import type { UnclaimTurnCommand } from "./unclaim-turn.command.ts";

/** Puts a claimed message back in the queue, its attempt given back. */
export interface UnclaimTurnPort extends UseCase<UnclaimTurnCommand, void> {}
